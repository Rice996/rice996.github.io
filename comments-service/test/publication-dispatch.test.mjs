import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { openDatabase } from "../server/storage.mjs";
import { handleStudio, handlePublications } from "../worker/editor-api.js";
import worker from "../worker/index.js";

function fixture(t) {
    const directory = mkdtempSync(join(tmpdir(),"studio-publication-dispatch-"));
    const db = openDatabase(directory);
    t.after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
    const env = {DB:db,ADMIN_EMAIL:"owner@example.test"};
    const origin = "https://studio.example.test";
    const state = {enabled:true, fail:false, sends:0, active:0, peak:0, block:null};
    const transport = {
        configured:async binding=>{assert.equal(binding,env);return state.enabled;},
        async dispatch(...args) {
            assert.equal(args.length,1);
            assert.equal(args[0],env);
            state.sends++; state.active++; state.peak=Math.max(state.peak,state.active);
            try {
                if(state.block) await state.block();
                if(state.fail) throw Error("sensitive upstream detail");
            } finally { state.active--; }
        },
    };
    async function call(resource,method="GET",fields) {
        const url = new URL("/api/studio"+resource,origin);
        const request = new Request(url,{method,headers:{Origin:origin,"Content-Type":"application/json"},
            body:fields===undefined?undefined:JSON.stringify(fields)});
        const response = await handleStudio(request,env,url,transport);
        assert.ok(response.ok);
        return response.json();
    }
    async function draft(id, categories=[]) {
        const {article}=await call("/articles","POST",{id});
        return (await call("/articles/"+id,"PUT",{...article,title:id,body:"Test fixture",date:"2025-01-01",categories})).article;
    }
    const publish=(a, fields={})=>call("/articles/"+a.id+"/publish","POST",{revision:a.revision,...fields});
    const drop=(a)=>call("/articles/"+a.id,"DELETE",{revision:a.revision});
    const feed=async()=> (await handlePublications(env,new URL(origin+"/api/publications"))).json();
    const outbox=()=>db.prepare("SELECT * FROM studio_publication_dispatch WHERE id=1").first();
    return {db,env,origin,state,call,draft,publish,drop,feed,outbox};
}

test("only a persisted public change queues work; explicit retry works after enabling the integration",async t=>{
    const {state,call,draft,publish,feed,outbox}=fixture(t);
    state.enabled=false;
    assert.deepEqual((await call("")).sync,{configured:false});
    const seed=(await call("/articles/welcome")).article;
    const a=await draft("first");
    await feed(); await call("/terms","POST",{kind:"tags",name:"unused"});
    assert.equal(outbox(),null);
    assert.equal((await publish(seed)).sync.status,"unchanged"); // imported public article
    const fallback=await publish(a);
    assert.deepEqual(fallback.sync,{status:"fallback",revision:a.revision});
    const snapshot=(await feed()).articles.find(row=>row.id===a.id);
    assert.equal(snapshot.revision,a.revision);
    assert.ok(!Object.hasOwn(snapshot,"sync_generation"));
    assert.equal(outbox().wanted,1); assert.equal(outbox().accepted,0); assert.equal(state.sends,0);
    state.enabled=true;
    assert.equal((await call("")).sync.configured,true); await feed();
    assert.equal((await publish(seed)).sync.status,"unchanged"); assert.equal(state.sends,0);
    assert.equal((await publish(a,{repo:"ignored",workflow:"ignored",ref:"ignored"})).sync.status,"requested");
    assert.equal((await publish(a)).sync.status,"unchanged");
    assert.equal(state.sends,1); assert.equal(outbox().accepted,1); assert.equal(outbox().wanted,1);
});

test("an in-flight dispatch holds one lease; later publications coalesce into a single follow-up",async t=>{
    const {state,draft,publish,outbox}=fixture(t);
    const a=await draft("one"), b=await draft("two"), c=await draft("three");
    const started=Promise.withResolvers(), resume=Promise.withResolvers();
    state.block=async()=>{if(state.sends===1){started.resolve();await resume.promise;}};
    const first=publish(a); await started.promise;
    assert.equal((await publish(a)).sync.status,"queued");
    const concurrent=await Promise.all([publish(b),publish(c)]);
    assert.ok(concurrent.every(result=>result.sync.status==="queued"));
    assert.equal(state.sends,1); assert.equal(outbox().wanted,3); assert.equal(outbox().accepted,0);
    resume.resolve(); assert.equal((await first).sync.status,"requested");
    assert.equal(state.sends,2); assert.equal(state.peak,1); assert.equal(outbox().accepted,3);
    assert.equal((await publish(b)).sync.status,"unchanged");
});

test("parallel publish clicks for the same revision record one intent and one GitHub request",async t=>{
    const {state,draft,publish,outbox}=fixture(t);
    const article=await draft("same-revision");
    const results=await Promise.all(Array.from({length:12},()=>publish(article)));
    assert.ok(results.every(result=>result.article.publishedRevision===article.revision));
    assert.equal(outbox().wanted,1); assert.equal(outbox().accepted,1);
    assert.equal(state.sends,1); assert.equal(state.peak,1);
});

test("failures retain snapshots and impose a persistent retry cooldown; expired leases recover",async t=>{
    const {db,state,draft,publish,feed,outbox}=fixture(t);
    const a=await draft("test-failure");
    state.fail=true;
    const failure=await publish(a);
    assert.equal(failure.sync.status,"fallback"); assert.ok(!JSON.stringify(failure).includes("sensitive"));
    assert.equal((await feed()).articles.find(row=>row.id===a.id).revision,a.revision);
    assert.equal(outbox().accepted,0); assert.equal(state.sends,1);
    const b=await draft("next");
    assert.equal((await publish(b)).sync.status,"fallback");
    assert.equal((await publish(a)).sync.status,"fallback"); assert.equal(state.sends,1);
    db.prepare("UPDATE studio_publication_dispatch SET retry_after=0,lease='orphan',lease_until=unixepoch()+90").run();
    assert.equal((await publish(a)).sync.status,"queued"); assert.equal(state.sends,1);
    db.prepare("UPDATE studio_publication_dispatch SET lease_until=unixepoch()-1").run();
    state.fail=false;
    assert.equal((await publish(a)).sync.status,"requested");
    assert.equal(outbox().accepted,2); assert.equal(state.sends,2);
});

test("a real public category removal or article withdrawal sends once; private edits and retries do not",async t=>{
    const {state,draft,call,publish,drop,feed,outbox}=fixture(t);
    const a=await draft("alpha",["共享"]), b=await draft("beta",["共享"]), unpublished=await draft("unpublished",["仅草稿"]);
    const privateTerms=await call("/terms","DELETE",{kind:"categories",name:"仅草稿"});
    assert.ok(!privateTerms.sync);
    const privateDrop=await drop((await call("/articles/"+unpublished.id)).article);
    assert.ok(!privateDrop.sync); assert.equal(state.sends,0);
    await publish(a); await publish(b); assert.equal(state.sends,2);
    const shared=await call("/terms","DELETE",{kind:"categories",name:"共享"});
    assert.equal(shared.sync.status,"requested"); assert.equal(state.sends,3);
    assert.ok(!(await call("/terms","DELETE",{kind:"categories",name:"共享"})).sync);
    assert.equal(state.sends,3);
    const live=(await call("/articles/alpha")).article;
    const removed=await drop(live);
    assert.deepEqual(removed.sync,{status:"requested",revision:removed.revision}); assert.equal(state.sends,4);
    assert.equal((await drop(live)).sync.status,"unchanged");assert.equal(state.sends,4);
    assert.ok((await feed()).articles.find(row=>row.id===a.id).deleted);
    assert.equal(outbox().wanted,4);assert.equal(outbox().accepted,4);
});

test("anonymous, wrong-origin and stale/noncommitted actions cannot create a dispatch intent",async t=>{
    const {origin,env,db,draft,publish,feed,outbox,state}=fixture(t);
    const a=await draft("protected"), uri=origin+"/api/studio/articles/"+a.id+"/publish";
    for(const headers of [{Origin:origin},{Origin:"https://other.example.test","oai-authenticated-user-id":"1","oai-authenticated-user-email":env.ADMIN_EMAIL}]) {
        const result=await worker.fetch(new Request(uri,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify({revision:a.revision})}),env);
        assert.ok([401,403].includes(result.status));
    }
    const comment=await worker.fetch(new Request(origin+"/api/comments",{method:"POST",
        headers:{Origin:"https://rice996.github.io","Content-Type":"application/json"},
        body:JSON.stringify({path:"/p/welcome/",nickname:"fixture",body:"local-only comment",workflow:"ignored"})
    }),env);
    assert.equal(comment.status,201);
    assert.equal(outbox(),null);
    await assert.rejects(()=>publish(a,{revision:a.revision+1}),e=>e.status===409);
    db.prepare("CREATE TRIGGER reject_test_insert BEFORE INSERT ON studio_publications BEGIN SELECT RAISE(ABORT,'test rollback'); END").run();
    await assert.rejects(()=>publish(a),/test rollback/);
    assert.equal(outbox(),null);
    assert.ok(!(await feed()).articles.find(row=>row.id===a.id));
    assert.equal(state.sends,0);
});
