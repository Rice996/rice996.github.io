import test, {after} from "node:test";
import assert from "node:assert/strict";
import {createVerify, generateKeyPairSync, randomBytes} from "node:crypto";
import {mkdtempSync, rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {openDatabase} from "../server/storage.mjs";
import {handleGitHubSetup, publicationDispatchConfigured, dispatchPublicationSync} from "../worker/github-publish-app.js";
import {privateKeyDER, sealKey, unsealKey} from "../worker/github-app-crypto.js";

const origin = "https://studio.example.test";
const route = "/studio/github";
const name = "Rice996/rice996.github.io";
const {privateKey,publicKey} = generateKeyPairSync("rsa",{modulusLength:2048});
const pem = privateKey.export({format:"pem",type:"pkcs1"});
const oldFetch = globalThis.fetch;
after(() => {globalThis.fetch = oldFetch;});

function fixture(t) {
    const path = mkdtempSync(join(tmpdir(),"publisher-gh-"));
    const db = openDatabase(path);
    t.after(()=>{db.close();rmSync(path,{recursive:true,force:true});globalThis.fetch=oldFetch;});
    const env = {DB:db,GITHUB_APP_WRAP_KEY:randomBytes(32).toString("base64url")};
    const perms = {actions:"write",metadata:"read"};
    const app = {id:7001,slug:"jimmy-demo",owner:{login:"Rice996",type:"User"},permissions:perms,events:[],public:false};
    const installation = {id:9901,app_id:app.id,account:app.owner,repository_selection:"selected",permissions:perms,events:[],suspended_at:null};
    const repo = {id:4321,full_name:name};
    const settings = {repoCount:1,dispatchStatus:204};
    const calls = [];
    globalThis.fetch = async (url, options) => {
        const target = new URL(url);
        assert.equal(target.origin,"https://api.github.com");
        assert.equal(options.redirect,"error");
        assert.ok(options.signal instanceof AbortSignal);
        const path = target.pathname;
        const auth = new Headers(options.headers).get("Authorization");
        const body = options.body ? JSON.parse(options.body) : null;
        const method = options.method || "GET";
        calls.push({path,body,method});
        if (path.startsWith("/app-manifests/")) {
            assert.equal(auth,null);assert.equal(method,"POST");
            return Response.json({...app,pem,client_secret:"sensitive-client",webhook_secret:"sensitive-webhook"},{status:201});
        }
        if (path === "/app" || path.endsWith("/installation") || path.endsWith("/access_tokens")) {
            const jwt = auth.slice("Bearer ".length).split(".");
            const verifier = createVerify("RSA-SHA256").update(jwt.slice(0,2).join("."));
            assert.ok(verifier.verify(publicKey,Buffer.from(jwt[2],"base64url")));
            const claims=JSON.parse(Buffer.from(jwt[1],"base64url"));
            assert.equal(claims.iss,String(app.id));assert.ok(claims.exp-claims.iat<=600);
            if(path==="/app")return Response.json(app);
            if(path.endsWith("/installation"))return Response.json(installation);
            assert.equal(method,"POST");
            if(body.permissions.actions){
                assert.deepEqual(body.repository_ids,[repo.id]);assert.deepEqual(body.permissions,perms);
                return Response.json({token:"write-temporary",permissions:perms,repositories:[repo]},{status:201});
            }
            assert.deepEqual(body,{permissions:{metadata:"read"}});
            return Response.json({token:"metadata-temporary",permissions:{metadata:"read"}},{status:201});
        }
        if(path==="/installation/repositories"){
            assert.equal(auth,"Bearer metadata-temporary");
            return Response.json({total_count:settings.repoCount,repositories:[repo]});
        }
        if(path==="/installation/token")return new Response(null,{status:204});
        assert.equal(path,"/repos/"+name+"/actions/workflows/sync-publications.yml/dispatches");
        assert.equal(method,"POST");assert.equal(auth,"Bearer write-temporary");assert.deepEqual(body,{ref:"master"});
        return settings.dispatchStatus===204 ? new Response(null,{status:204}) : Response.json({message:"private API detail"},{status:settings.dispatchStatus});
    };
    async function call(path="",method="GET",extra={}) {
        const url = new URL(route+path,origin);
        return handleGitHubSetup(new Request(url,{method,headers:{...(method==="POST"?{Origin:origin}:{}),...extra}}),env,url);
    }
    async function start() {
        const r=await call("/start","POST");assert.equal(r.status,200);
        const html=await r.text();
        const state=/settings\/apps\/new\?state=([a-zA-Z0-9_-]+)/.exec(html)[1];
        const cookie=r.headers.get("set-cookie").split(";")[0];
        assert.match(r.headers.get("set-cookie"),/HttpOnly/);
        return {state,cookie,html};
    }
    const callback = ({state,cookie})=>call("/callback?code=abc123def456&state="+state,"GET",{Cookie:cookie});
    const count=()=>calls.filter(c=>c.path.endsWith("/dispatches")).length;
    return {env,app,installation,settings,calls,start,callback,call,count};
}

test("one-time browser-bound manifest, encrypted storage and owner-verified dispatch", async t=>{
    const f=fixture(t);
    assert.equal(await publicationDispatchConfigured(f.env),false);
    const s=await f.start();
    const manifest=JSON.parse(/name="manifest" value="([^"]+)"/.exec(s.html)[1].replaceAll("&quot;",'"').replaceAll("&amp;","&"));
    assert.equal(manifest.public,false);assert.equal(manifest.request_oauth_on_install,false);
    assert.equal(manifest.hook_attributes.active,false);assert.deepEqual(manifest.default_events,[]);
    assert.deepEqual(manifest.default_permissions,{actions:"write",metadata:"read"});
    assert.equal(manifest.redirect_url,origin+route+"/callback");
    assert.equal((await (await f.call("?result=ready")).text()).includes("已验证连接。"),false);
    const wrong=await f.callback({...s,cookie:""});
    assert.equal(f.calls.length,0);assert.ok([303,400,403].includes(wrong.status));
    assert.equal((await f.callback(s)).status,303);
    const old=f.calls.filter(c=>c.path.startsWith("/app-manifests/")).length;
    await f.callback(s);assert.equal(f.calls.filter(c=>c.path.startsWith("/app-manifests/")).length,old);
    const record=f.env.DB.prepare("SELECT * FROM github_publish_app").first();
    assert.equal(record.app_id,7001);
    assert.ok(!/BEGIN|sensitive-|temporary/.test(JSON.stringify(record)));
    assert.equal(await publicationDispatchConfigured(f.env),false);
    assert.equal((await f.call("/verify","POST")).status,303);
    assert.equal(await publicationDispatchConfigured(f.env),true);assert.equal(f.count(),1);
    await f.call("/verify","POST");assert.equal(f.count(),1);
    await dispatchPublicationSync(f.env);assert.equal(f.count(),2);
    f.settings.repoCount=2;
    await assert.rejects(dispatchPublicationSync(f.env));assert.equal(f.count(),2);
    assert.equal(await publicationDispatchConfigured(f.env),false);
});

test("rejects foreign origins, extra GitHub permissions, stale state and untrusted installations",async t=>{
    const f=fixture(t);
    assert.equal((await f.call("/start","POST",{Origin:"https://other.test"})).status,403);
    const expired=await f.start();
    f.env.DB.prepare("UPDATE github_publish_registration SET expires_at=0").run();
    await f.callback(expired);assert.equal(f.calls.length,0);
    f.app.permissions.contents="read";await f.callback(await f.start());
    assert.equal(f.env.DB.prepare("SELECT * FROM github_publish_app").first(),null);
    delete f.app.permissions.contents;await f.callback(await f.start());
    f.installation.repository_selection="all";await f.call("/verify","POST");
    assert.equal(await publicationDispatchConfigured(f.env),false);assert.equal(f.count(),0);
    f.installation.repository_selection="selected";f.installation.account={login:"someone-else",type:"User"};
    await f.call("/verify","POST");assert.equal(f.count(),0);
    const html=await (await f.call()).text();
    assert.ok(!/BEGIN|sensitive-client|sensitive-webhook|write-temporary|private API detail/.test(html));
});

test("both DER formats, authenticated encryption and no private key reuse across app IDs",async t=>{
    const f=fixture(t);
    const der=privateKeyDER(pem);
    assert.deepEqual(der,privateKeyDER(privateKey.export({format:"pem",type:"pkcs8"})));
    const enc=await sealKey(f.env,3,"test",der);
    const record={app_id:3,slug:"test",sealed_key:enc};
    assert.deepEqual(new Uint8Array(await unsealKey(f.env,record)),der);
    await assert.rejects(unsealKey(f.env,{...record,app_id:4}));
    await assert.rejects(unsealKey({...f.env,GITHUB_APP_WRAP_KEY:randomBytes(32).toString("hex")},record));
    assert.throws(()=>privateKeyDER("invalid"));
});

test("concurrent explicit verification dispatches once and transient GitHub errors expose no secrets",async t=>{
    const f=fixture(t);
    await f.callback(await f.start());
    const verified=await Promise.all([f.call("/verify","POST"),f.call("/verify","POST")]);
    assert.deepEqual(verified.map(r=>r.headers.get("location")).sort(),[route+"?result=busy",route+"?result=ready"]);
    assert.equal(f.count(),1);assert.equal(await publicationDispatchConfigured(f.env),true);
    f.settings.dispatchStatus=503;
    await assert.rejects(dispatchPublicationSync(f.env),{message:"GitHub publication dispatch unavailable"});
    assert.equal(await publicationDispatchConfigured(f.env),true);
    f.env.GITHUB_APP_WRAP_KEY=randomBytes(32).toString("base64url");
    await assert.rejects(dispatchPublicationSync(f.env),{message:"GitHub publication dispatch unavailable"});
    assert.equal(await publicationDispatchConfigured(f.env),false);
});

test("unexpected owners, public apps and subscribed events never persist a key",async t=>{
    const f=fixture(t);
    f.app.owner.login="not-the-blog-owner";
    await f.callback(await f.start());
    assert.equal(f.env.DB.prepare("SELECT * FROM github_publish_app").first(),null);
    f.app.owner.login="Rice996";f.app.public=true;
    await f.callback(await f.start());
    assert.equal(f.env.DB.prepare("SELECT * FROM github_publish_app").first(),null);
    f.app.public=false;f.app.events=["issues"];
    await f.callback(await f.start());
    assert.equal(f.env.DB.prepare("SELECT * FROM github_publish_app").first(),null);
});
