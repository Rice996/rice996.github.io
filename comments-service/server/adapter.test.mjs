import assert from "node:assert/strict";
import test, {after} from "node:test";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {request as httpRequest} from "node:http";
import {randomBytes} from "node:crypto";
import { openDatabase, openMedia, signingKey, createBootstrapToken, bootstrapToken, dataDirectory } from "./storage.mjs";
import { configuration, requestForWorker, startServer } from "./start.mjs";

const temporary = [];
after(() => temporary.forEach(dir => rmSync(dir, {recursive:true, force:true})));

function temp() {
    const dir = mkdtempSync(join(tmpdir(), "blog-adapter-"));
    temporary.push(dir);
    return dir;
}

test("migrations persist, transactions roll back, and numbered parameters can repeat", async t => {
    const dir = temp(t);
    let db = openDatabase(dir);
    const q = db.prepare("SELECT ?2 AS second, ?1 AS first, ?2 AS repeated").bind("one", "two");
    assert.equal(q.first("repeated"), "two");
    assert.equal(q.first("first"), "one");
    const add = db.prepare("INSERT INTO studio_terms(kind,name) VALUES (?,?)");
    assert.throws(() => db.batch([add.bind("tags", "a"), add.bind("bad kind", "b")]));
    assert.deepEqual(db.prepare("SELECT name FROM studio_terms").all().results, []);
    db.batch([add.bind("tags", "a"), add.bind("categories", "b")]);
    db.close();
    db = openDatabase(dir);
    t.after(() => db.close());
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM studio_terms").first("n"), 2);
    const other = openDatabase(temp(t));
    t.after(() => other.close());
    assert.throws(() => db.batch([other.prepare("DELETE FROM studio_terms")]));
});

test("migration failure is atomic and changing applied SQL stops startup", t => {
    const dir = temp(t);
    const migrations = join(dir, "test-migrations");
    mkdirSync(migrations);
    const a = join(migrations, "0000_one.sql");
    const b = join(migrations, "0001_two.sql");
    writeFileSync(a, "CREATE TABLE items (id INTEGER PRIMARY KEY);");
    writeFileSync(b, "INVALID SQL;");
    assert.throws(() => openDatabase(dir, migrations));
    writeFileSync(b, "INSERT INTO items VALUES (1);");
    openDatabase(dir, migrations).close();
    writeFileSync(a, "CREATE TABLE different (id INTEGER PRIMARY KEY);");
    assert.throws(() => openDatabase(dir, migrations));
});

test("private object store streams immutable names in isolated article folders", async t => {
    const dir = temp(t);
    const media = openMedia(dir);
    const name = "img-" + "af".repeat(16) + ".png";
    const a = "article/" + name;
    const b = "second/" + name;
    await media.put(a, Uint8Array.of(1, 2, 3));
    await media.put(b, Uint8Array.of(4));
    for (const key of ["../" + a, "/article/" + name, "article/private.txt", a + "/extra", "a\\b/" + name]) {
        await assert.rejects(media.get(key));
    }
    await assert.rejects(media.delete([a, "../bad"]));
    assert.deepEqual([...new Uint8Array(await new Response((await openMedia(dir).get(a)).body).arrayBuffer())], [1, 2, 3]);
    await media.delete([a, a]);
    assert.equal(await media.get(a), null);
    assert.equal(await new Response((await media.get(b)).body).arrayBuffer().then(bytes => bytes.byteLength), 1);
});

test("secrets survive restart and bootstrap is provisioned outside HTTP", t => {
    const dir = temp(t);
    const key = signingKey(dir);
    assert.ok(key.length >= 32);
    assert.equal(key, signingKey(dir));
    createBootstrapToken(dir);
    const original = readFileSync(join(dir, "owner-bootstrap.token"), "utf8");
    assert.ok(original.trim().length >= 32);
    assert.equal(bootstrapToken(dir), original.trim());
    assert.throws(() => bootstrapToken(dir, "x".repeat(32)));
    assert.throws(() => createBootstrapToken(dir));
    assert.equal(readFileSync(join(dir, "owner-bootstrap.token"), "utf8"), original);
    assert.throws(() => dataDirectory(import.meta.dirname));
    assert.throws(() => dataDirectory(join(import.meta.dirname, "..", "..", "..")));
});

test("trusted ingress excludes spoofed identities, IPs, unrelated Hosts and plain HTTP", () => {
    const config = configuration({ DATA_DIR: tmpdir(), PUBLIC_ORIGIN: "https://example.alwaysdata.net",
        INGRESS: "alwaysdata", IP: "::1", PORT: "8100" });
    const incoming = { method: "GET", url: "/studio", headers: { host: "example.alwaysdata.net",
        "x-real-ip": "192.0.2.10", "x-forwarded-proto": "https", "cf-connecting-ip": "192.0.2.99",
        "oai-authenticated-user-id": "test", "oai-authenticated-user-email": "test@example.org" },
        socket: { remoteAddress: "::1" } };
    const result = requestForWorker(incoming, config);
    assert.equal(result.address, "192.0.2.10");
    assert.equal(result.request.headers.get("CF-Connecting-IP"), "192.0.2.10");
    assert.equal(result.request.headers.get("oai-authenticated-user-id"), null);
    assert.equal(result.request.headers.get("oai-authenticated-user-email"), null);
    assert.equal(result.request.url, "https://example.alwaysdata.net/studio");
    assert.equal(requestForWorker({...incoming, headers:{...incoming.headers, host:"example.alwaysdata.net:443"}}, config)
        .request.url, "https://example.alwaysdata.net/studio");
    assert.throws(() => requestForWorker({ ...incoming, url: "//other.example/studio" }, config));
    for (const override of [{host:"other.example"}, {"x-forwarded-proto":"http"}, {"x-real-ip":"bad"}]) {
        assert.throws(() => requestForWorker({...incoming, headers:{...incoming.headers, ...override}}, config));
    }
    assert.throws(() => configuration({ ...config, INGRESS: "alwaysdata", PUBLIC_ORIGIN: "http://example.org" }));
    assert.throws(() => configuration({ DATA_DIR: tmpdir(), PUBLIC_ORIGIN: "http://example.org", INGRESS: "loopback" }));
});

test("real Worker entry point reads public data and rejects anonymous private API", async t => {
    const dir = temp();
    createBootstrapToken(dir);
    const config = configuration({ DATA_DIR: dir, PUBLIC_ORIGIN: "http://127.0.0.1", INGRESS: "loopback" });
    const server = startServer(config);
    t.after(() => new Promise(resolve => server.close(resolve)));
    await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    const headers = {host: "127.0.0.1", "oai-authenticated-user-email": "spoofed", "cf-connecting-ip":"192.0.2.1"};
    function call(path, method="GET", data, extra={}) {
        return new Promise((resolve, reject) => {
            const req = httpRequest({host:"127.0.0.1",port,path,method,headers:{...headers,...extra}}, res => {
                const chunks = [];
                res.on("data", chunk => chunks.push(chunk));
                res.on("end", () => {
                    const bytes = Buffer.concat(chunks);
                    const data = res.headers["content-type"]?.includes("application/json") ? JSON.parse(bytes) : bytes;
                    resolve({status:res.statusCode, headers:res.headers, data});
                });
                res.on("error", reject);
            });
            req.on("error", reject);
            req.end(data === undefined || typeof data === "string" || Buffer.isBuffer(data) ? data : JSON.stringify(data));
        });
    }
    const result = await call("/api/publications");
    assert.equal(result.status, 200);
    assert.equal(result.data.articles[0].id, "welcome");
    const admin = await call("/api/admin");
    assert.equal(admin.status, 401);
    const comment = await call("/api/comments", "POST", {path:"/p/welcome/",nickname:"Guest",body:"local fixture"},
        {origin:"https://rice996.github.io","content-type":"application/json"});
    assert.equal(comment.status, 201);
    assert.equal(comment.data.comment.is_owner, 0);
    assert.equal((await call("/api/comments?path=%2Fp%2Fwelcome%2F")).data.comments[0].body, "local fixture");

    const password = randomBytes(32).toString("base64url");
    const setup = new URLSearchParams({username:"test-author",password,password_confirmation:password,
        bootstrap_token:bootstrapToken(dir)});
    const origin = config.publicOrigin;
    const auth = await call("/auth/setup", "POST", setup.toString(),
        {origin, "content-type":"application/x-www-form-urlencoded"});
    assert.equal(auth.status, 303);
    const cookie = auth.headers["set-cookie"][0].split(";")[0];
    assert.equal((await call("/api/studio", "GET", undefined, {cookie})).status, 200);
    const image = Buffer.from("47494638396101000100800000", "hex");
    const upload = await call("/api/studio/articles/welcome/images", "POST", image, {origin,cookie,"content-type":"image/gif"});
    assert.equal(upload.status, 201);
    assert.deepEqual((await call(upload.data.url, "GET", undefined, {cookie})).data, image);
    assert.equal((await call("/api/publications/welcome/images/" + upload.data.filename)).status, 404);
    assert.equal((await call("/auth/logout", "POST", "", {origin,cookie})).status, 303);
    assert.equal((await call("/api/studio", "GET", undefined, {cookie})).status, 401);
});
