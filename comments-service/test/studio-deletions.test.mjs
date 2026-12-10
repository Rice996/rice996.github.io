import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../worker/index.js";

const origin = "https://studio.example.test";
const owner = { Origin: origin, "oai-authenticated-user-id": "1", "oai-authenticated-user-email": "owner@example.test" };
const blog = { Origin: "https://rice996.github.io" };
const api = "/api/studio";
const posts = api + "/articles";

function fixture(t) {
    const sql = new DatabaseSync(":memory:");
    t.after(() => sql.close());
    sql.exec("PRAGMA foreign_keys=ON");
    const migrations = new URL("../drizzle/", import.meta.url);
    for (const file of readdirSync(migrations).filter(name => name.endsWith(".sql")).sort()) {
        sql.exec(readFileSync(new URL(file, migrations), "utf8"));
    }
    class Statement {
        constructor(text) { this.text = text; this.args = []; }
        bind(...args) { this.args = args; return this; }
        execute(method) {
            const args = /\?\d/.test(this.text)
                ? [Object.fromEntries(this.args.map((v,i) => [String(i+1),v]))] : this.args;
            return sql.prepare(this.text)[method](...args);
        }
        async first() { return this.execute("get") ?? null; }
        async all() { return {results: this.execute("all")}; }
        async run() { return this.execute("run"); }
    }
    const objects = new Map();
    const env = {
        ADMIN_EMAIL: owner["oai-authenticated-user-email"],
        DB: {
            prepare: text => new Statement(text),
            async batch(statements) {
                sql.exec("BEGIN");
                try {
                    const results = statements.map(q => ({results: q.execute("all")}));
                    sql.exec("COMMIT");
                    return results;
                } catch (error) { sql.exec("ROLLBACK"); throw error; }
            },
        },
        MEDIA: {
            failDelete: false,
            async get(key) { return objects.has(key) ? {body: objects.get(key)} : null; },
            async put(key, bytes) { objects.set(key, bytes); },
            async delete(keys) {
                if (this.failDelete) throw new Error("temporary R2 outage");
                for (const key of keys) objects.delete(key);
            },
        },
    };
    async function request(path, method="GET", body, headers=owner) {
        const options = {method, headers:{...headers}};
        if (body instanceof Uint8Array) options.body = body;
        else if (body !== undefined) {
            options.headers["Content-Type"] = "application/json";
            options.body = JSON.stringify(body);
        }
        const r = await worker.fetch(new Request(origin+path,options),env);
        return {status:r.status, data:r.headers.get("Content-Type")?.includes("json") ? await r.json() : null};
    }
    async function ok(...args) {
        const r = await request(...args);
        assert.ok(r.status >= 200 && r.status < 300, args[0] + " → " + JSON.stringify(r));
        return r.data;
    }
    const save = async (article, changes) => (await ok(posts+"/"+article.id,"PUT",{...article,...changes})).article;
    const publish = async a => (await ok(posts+"/"+a.id+"/publish","POST",{revision:a.revision})).article;
    const create = async id => (await ok(posts,"POST",{id})).article;
    const feed = async () => (await ok("/api/publications")).articles;
    return {request,ok,save,publish,create,feed,env,objects,sql};
}

test("removing a term updates clean and dirty snapshots separately and preserves unrelated fields", async t => {
    const {ok,request,save,publish,create,feed,sql} = fixture(t);
    const before = (await feed())[0].markdown;
    const w = (await ok(posts+"/welcome")).article;
    await save(w,{body:"private body",categories:[],tags:["随笔"]}); // public-only term
    const body = 'metadata illustration\n\ncategories: ["随笔","另一个"]\n\n正文。';
    const a = await publish(await save(await create("one"),{title:"一",date:"2025-01-01",body,categories:["随笔","另一个"],tags:["随笔"]}));
    const b = await save(await create("two"),{body:"private only",tags:["随笔"]});
    // Exercise rows published by an older version of the service.
    sql.exec("UPDATE studio_publications SET taxonomy=NULL");
    const terms = await ok(api+"/terms","DELETE",{kind:"categories",name:"随笔"});
    assert.deepEqual(terms.categories,["另一个"]);
    assert.deepEqual(terms.tags,["随笔"]);
    const snapshots = await feed();
    const wr = snapshots.find(post => post.id==="welcome");
    assert.equal(wr.markdown,before.replace("categories:\n  - 随笔","categories: []"));
    assert.equal(wr.revision,2);
    const wd = (await ok(posts+"/welcome")).article;
    assert.equal(wd.body,"private body");
    assert.equal(wd.revision,3);
    assert.equal(wd.publishedRevision,2);
    const ar = snapshots.find(post => post.id==="one");
    assert.ok(ar.markdown.includes('categories: ["另一个"]\n'));
    assert.ok(ar.markdown.endsWith(body+"\n"));
    const ad = (await ok(posts+"/one")).article;
    assert.equal(ad.revision,a.revision+1);
    assert.equal(ad.revision,ad.publishedRevision);
    assert.deepEqual(ad.tags,["随笔"]);
    assert.deepEqual(ad.categories,["另一个"]);
    // Even a completely unrelated tab, on an unchanged revision, cannot revive a deleted term.
    assert.equal((await request(posts+"/two","PUT",{...b,categories:["随笔"]})).status,409);
    assert.equal((await request(posts+"/one","PUT",a)).status,409);
    await ok(api+"/terms","DELETE",{kind:"categories",name:"随笔"});
    assert.deepEqual(await feed(),snapshots);
    await ok(api+"/terms","POST",{kind:"categories",name:"随笔"});
    assert.deepEqual((await save(b,{categories:["随笔"]})).categories,["随笔"]);
    await ok(api+"/terms","DELETE",{kind:"tags",name:"随笔"});
    const refreshed = (await ok(posts+"/two")).article;
    assert.deepEqual(refreshed.tags,[]);
    assert.deepEqual(refreshed.categories,["随笔"]);
});

test("article deletion reserves slugs, redacts bodies, emits only public tombstones and keeps comments", async t => {
    const {request,ok,feed,create,save,publish,sql} = fixture(t);
    const welcome = (await ok(posts+"/welcome")).article;
    const snapshot = (await feed())[0];
    const never = await create("private-draft");
    const endpoint = posts+"/welcome";
    assert.equal((await request(endpoint,"DELETE",{revision:1},{})).status,401);
    assert.equal((await request(endpoint,"DELETE",{revision:1},{...owner,Origin:"https://other.example.test"})).status,403);
    assert.equal((await request(api+"/terms","DELETE",{kind:"categories",name:"随笔"},{})).status,401);
    const comment = (await ok("/api/comments","POST",{path:"/p/welcome/",nickname:"读者",body:"已公开的留言"},blog)).comment;
    await ok(api+"/terms","DELETE",{kind:"categories",name:"随笔"});
    assert.equal((await request(endpoint,"DELETE",{revision:welcome.revision})).status,409);
    const saved = (await ok(endpoint)).article;
    assert.equal((await request(endpoint,"DELETE",{revision:saved.revision,publishedRevision:0})).status,409);
    const expected = {revision:saved.revision,publishedRevision:saved.publishedRevision};
    const receipt = await ok(endpoint,"DELETE",expected);
    assert.deepEqual(receipt,{ok:true,id:"welcome",deleted:true,revision:saved.revision+1,wasPublished:true,
        sync:{status:"fallback",revision:saved.revision+1}});
    assert.deepEqual(await ok(endpoint,"DELETE",expected),receipt);
    assert.equal((await request(endpoint)).status,404);
    assert.equal((await request(posts,"POST",{id:"welcome"})).status,409);
    assert.equal((await request(endpoint,"PUT",saved)).status,404);
    assert.equal((await request(endpoint+"/publish","POST",expected)).status,404);
    await ok(posts+"/private-draft","DELETE",{revision:never.revision});
    const lib=await ok(api);
    assert.deepEqual(lib.articles,[]);
    assert.deepEqual(lib.categories,[]);
    assert.deepEqual(await feed(),[{id:"welcome",revision:receipt.revision,deleted:true,baseSha256:snapshot.baseSha256}]);
    assert.equal(sql.prepare("SELECT doc FROM studio_drafts WHERE id='welcome'").get().doc,"{}");
    assert.equal(sql.prepare("SELECT markdown FROM studio_publications WHERE id='welcome'").get().markdown,"");
    const history = await ok("/api/admin");
    assert.ok(history.comments.some(c => c.id===comment.id));
    assert.deepEqual((await ok("/api/comments?path=%2Fp%2Fwelcome%2F")).comments,[]);
    assert.equal((await request("/api/comments","POST",{path:"/p/welcome/",nickname:"a",body:"new"},blog)).status,410);
    const other=await publish(await save(await create("kept"),{body:"still live",title:"keep",date:"2025-01-01"}));
    assert.ok((await feed()).find(a=>a.id===other.id && !a.deleted));
});

test("image access ends at deletion, even if object cleanup must retry", async t => {
    const {ok,request,create,save,publish,env,objects}=fixture(t);
    const a=await create("images"), b=await create("kept");
    const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9fZEIAAAAASUVORK5CYII=","base64");
    const upload=async id=>(await ok(posts+"/"+id+"/images","POST",png,{...owner,"Content-Type":"image/png"})).filename;
    const file=await upload(a.id), untouched=await upload(b.id);
    const live=await publish(await save(a,{body:"图片",title:"图片",date:"2025-01-01",cover:file}));
    const priv=posts+"/images/images/"+file, pub="/api/publications/images/images/"+file;
    assert.equal((await request(pub)).status,200);
    env.MEDIA.failDelete=true;
    await ok(posts+"/images","DELETE",{revision:live.revision});
    assert.equal((await request(priv)).status,404);
    assert.equal((await request(pub)).status,404);
    assert.ok(objects.has("images/"+file));
    env.MEDIA.failDelete=false;
    await ok(api);
    assert.equal(objects.has("images/"+file),false);
    assert.ok(objects.has("kept/"+untouched));
});

test("in-flight publish and upload cannot revive a deleted draft or leave a reachable image", async t => {
    const {ok,request,create,save,feed,env,objects}=fixture(t);
    const d=await save(await create("racing"),{title:"race",date:"2025-01-01",body:"private"});
    const blockUpload=Promise.withResolvers(), uploadStarted=Promise.withResolvers();
    const put=env.MEDIA.put.bind(env.MEDIA);
    env.MEDIA.put=async (...args) => {
        await put(...args);
        uploadStarted.resolve();
        await blockUpload.promise;
    };
    const blockPublish=Promise.withResolvers(), publishStarted=Promise.withResolvers();
    const prepare=env.DB.prepare.bind(env.DB);
    env.DB.prepare=text => {
        const query=prepare(text);
        if (text.includes("SELECT filename,size,sha256 FROM studio_images")) {
            const read=query.all.bind(query);
            query.all=async () => {
                const result=await read();
                publishStarted.resolve();
                await blockPublish.promise;
                return result;
            };
        }
        return query;
    };
    const endpoint=posts+"/racing";
    const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9fZEIAAAAASUVORK5CYII=","base64");
    const upload=request(endpoint+"/images","POST",png,{...owner,"Content-Type":"image/png"});
    const publishing=request(endpoint+"/publish","POST",{revision:d.revision});
    await Promise.all([uploadStarted.promise,publishStarted.promise]);
    const deleted=await ok(endpoint,"DELETE",{revision:d.revision,publishedRevision:0});
    assert.equal(deleted.wasPublished,false);
    blockPublish.resolve(); blockUpload.resolve();
    assert.equal((await publishing).status,409);
    assert.equal((await upload).status,404);
    assert.equal(objects.size,0);
    assert.ok(!(await feed()).some(post=>post.id===d.id));
});
