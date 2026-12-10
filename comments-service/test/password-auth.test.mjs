import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { getOwnerSession, handlePasswordAuth, ownerReturnPath } from "../worker/password-auth.js";

const base = "https://studio.example.test";
function fixture(t) {
    const sql = new DatabaseSync(":memory:");
    t.after(() => sql.close());
    sql.exec("PRAGMA foreign_keys=ON");
    sql.exec(readFileSync(new URL("../drizzle/0003_owner_password.sql",import.meta.url),"utf8"));
    class Statement {
        constructor(text) { this.text = text; this.args = []; }
        bind(...args) { this.args = args; return this; }
        runSync(method) {
            const args = /\?\d/.test(this.text)
                ? [Object.fromEntries(this.args.map((value,i)=>[String(i+1),value]))] : this.args;
            return sql.prepare(this.text)[method](...args);
        }
        async first() { return this.runSync("get") ?? null; }
        async run() { return this.runSync("run"); }
    }
    const env = {
        OWNER_BOOTSTRAP_TOKEN:randomBytes(32).toString("base64url"),
        DB: {
            prepare:text=>new Statement(text),
            async batch(statements) {
                sql.exec("BEGIN");
                try {
                    const results = statements.map(q=>({results:q.runSync("all")}));
                    sql.exec("COMMIT");
                    return results;
                } catch (error) { sql.exec("ROLLBACK"); throw error; }
            },
        },
    };
    const username = "Jimmy";
    const password = randomBytes(30).toString("base64url");
    const setup = {username,password,password_confirmation:password,bootstrap_token:env.OWNER_BOOTSTRAP_TOKEN};
    const login = {username,password};
    function call(path, fields, headers={}, options={clientAddress:"192.0.2.1"}) {
        const request = new Request(base+path, fields === undefined ? {headers} : {
            method:"POST", headers:{Origin:base,"Content-Type":"application/x-www-form-urlencoded",...headers},
            body:new URLSearchParams(fields),
        });
        return handlePasswordAuth(request,env,options);
    }
    function session(cookie) { return getOwnerSession(new Request(base+"/studio",{headers:{Cookie:cookie}}),env); }
    return {sql,env,call,session,setup,login};
}

function cookie(response) {
    assert.equal(response.status,303);
    const full=response.headers.get("Set-Cookie");
    assert.match(full,/^__Host-jimmy-owner=[0-9a-f]{64};/);
    for (const attr of ["HttpOnly","SameSite=Lax","Secure","Path=/","Max-Age=604800"]) assert.ok(full.includes(attr));
    return full.split(";")[0];
}

test("setup is limited to the operator or an explicitly verified existing owner",async t=>{
    const {sql,env,call,session,setup}=fixture(t);
    const spoof={"oai-authenticated-user-id":"111","oai-authenticated-user-email":"owner@example.test"};
    assert.equal((await call("/auth/setup",{...setup,bootstrap_token:""},spoof)).status,403);
    assert.equal((await call("/auth/setup",{...setup,bootstrap_token:randomBytes(32).toString("base64url")})).status,403);
    const confirmation=await call("/auth/setup",{...setup,password_confirmation:"bad"});
    assert.equal(confirmation.status,400);
    assert.ok(!(await confirmation.text()).includes(setup.password));
    assert.equal((await call("/auth/setup",setup,{Origin:"https://other.example.test"})).status,403);
    delete env.OWNER_BOOTSTRAP_TOKEN;
    assert.equal((await call("/auth/setup",setup,spoof)).status,403);
    assert.equal((await call("/auth/setup",undefined,spoof,{trustedOwnerForSetup:"true"})).status,403);
    const established=await call("/auth/setup",{...setup,bootstrap_token:""}, {}, {trustedOwnerForSetup:true});
    assert.equal((await session(cookie(established))).username,setup.username);
    assert.equal((await call("/auth/setup",setup,{}, {trustedOwnerForSetup:true})).status,409);
    const stored=sql.prepare("SELECT * FROM owner_credentials").get();
    assert.equal(stored.iterations,600000);
    assert.match(stored.salt,/^[a-f0-9]{32}$/);
    assert.match(stored.verifier,/^[a-f0-9]{64}$/);
    assert.ok(!JSON.stringify(stored).includes(setup.password));
});

test("concurrent setup creates one owner and one session, and the losing credentials cannot sign in",async t=>{
    const {env,sql,call,setup,session}=fixture(t);
    const another={...setup,username:"Second",password:randomBytes(32).toString("base64url")};
    another.password_confirmation=another.password;
    const responses=await Promise.all([call("/auth/setup",setup),call("/auth/setup",another)]);
    assert.deepEqual(responses.map(r=>r.status).sort(),[303,409]);
    const winner=responses.findIndex(r=>r.status===303);
    assert.equal((await session(cookie(responses[winner]))).username,[setup,another][winner].username);
    assert.equal(sql.prepare("SELECT count(*) AS n FROM owner_sessions").get().n,1);
    delete env.OWNER_BOOTSTRAP_TOKEN;
    const loser=[another,setup][winner];
    assert.equal((await call("/auth/login",loser)).status,401);
});

test("password login rotates hashed sessions; signout revokes only the current session",async t=>{
    const {sql,env,call,session,setup,login}=fixture(t);
    const original=cookie(await call("/auth/setup",setup));
    delete env.OWNER_BOOTSTRAP_TOKEN;
    const wrong=await call("/auth/login",{...login,password:login.password+"x"});
    assert.equal(wrong.status,401);
    assert.equal((await call("/auth/login",{...login,username:"other"})).status,401);
    assert.equal((await call("/auth/login",login,{Origin:"null"})).status,403);
    const r=await call("/auth/login",{...login,return_to:"/studio#comments"},{Cookie:original});
    assert.equal(r.headers.get("Location"),"/studio#comments");
    const rotated=cookie(r);
    assert.notEqual(original,rotated);
    assert.equal(await session(original),null);
    assert.equal((await session(rotated)).username,login.username);
    assert.equal(await session(rotated+"; "+rotated),null);
    const token=rotated.split("=")[1];
    const row=sql.prepare("SELECT token_hash FROM owner_sessions").get();
    assert.equal(row.token_hash,createHash("sha256").update(token).digest("hex"));
    const other=cookie(await call("/auth/login",login));
    assert.equal((await call("/auth/logout",undefined,{Cookie:rotated})).status,405);
    assert.equal((await call("/auth/logout",{},{Origin:"https://other.example.test",Cookie:rotated})).status,403);
    assert.ok(await session(rotated));
    const out=await call("/auth/logout",{},{Cookie:rotated});
    assert.equal(out.status,303);
    assert.match(out.headers.get("Set-Cookie"),/Max-Age=0/);
    assert.equal(await session(rotated),null);
    assert.ok(await session(other));
    sql.exec("UPDATE owner_sessions SET expires_at=0");
    assert.equal(await session(other),null);
});

test("return destinations stay on the studio and article-author routes",()=>{
    assert.equal(ownerReturnPath("/studio#comments"),"/studio#comments");
    assert.equal(ownerReturnPath("/studio?layout=manage&article=welcome"),"/studio?layout=manage&article=welcome");
    assert.equal(ownerReturnPath("/studio?layout=write#comments"),"/studio?layout=write#comments");
    assert.equal(ownerReturnPath("/studio?layout=https://example.net&article=../oops"),"/studio");
    const valid="/author?"+new URLSearchParams({path:"/p/"+encodeURIComponent("随笔")+"/"});
    assert.equal(ownerReturnPath(valid),valid);
    for(const value of ["//evil.example","https://evil.example","/admin","/studio?next=//evil.example","/author?path=//evil.example",
        "/author?path=/p/../","/author?path=/p/a%252fb/","/author?path=/p/ok/&other=1","/author?path=/p/ok/#unsafe"]) {
        assert.equal(ownerReturnPath(value),"/studio");
    }
});

test("the rate budget is atomic across concurrent requests and does not store raw IPs or key values",async t=>{
    const {sql,call,setup}=fixture(t);
    await call("/auth/setup",setup);
    const fields={username:"",password:"x"};
    const results=await Promise.all(Array.from({length:14},()=>call("/auth/login",fields)));
    assert.equal(results.filter(r=>r.status===401).length,8);
    assert.equal(results.filter(r=>r.status===429).length,6);
    assert.equal(results.find(r=>r.status===429).headers.get("Retry-After"),"900");
    assert.equal((await call("/auth/login",fields,{"X-Forwarded-For":"192.0.2.88"})).status,429);
    assert.equal((await call("/auth/login",fields,{}, {clientAddress:"192.0.2.2"})).status,401);
    const rows=sql.prepare("SELECT * FROM owner_login_attempts").all();
    assert.ok(!JSON.stringify(rows).includes("192.0.2."));
    assert.ok(!JSON.stringify(rows).includes(setup.bootstrap_token));
    sql.exec("UPDATE owner_login_attempts SET attempted_at=0");
    assert.equal((await call("/auth/login",fields)).status,401);
});
