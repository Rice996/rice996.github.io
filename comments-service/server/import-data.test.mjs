import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { importBundle } from "./import-data.mjs";
import { openDatabase, openMedia } from "./storage.mjs";

const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z0mMAAAAASUVORK5CYII=", "base64");
const filename = "img-" + "3".repeat(32) + ".png";
const at = "2026-12-09T12:13:14.000Z";
const doc = {title:"公开标题",description:"",date:"2026-12-09",categories:["生活"],tags:[],cover:"",body:"测试"};
const asset = {filename, sha256:sha(png),size:png.length};
const path = "/p/first/";
const comment = {id:1,path,parent_id:null,nickname:"读者",body:"一条评论",created_at:at,status:"approved",is_owner:0};
function fixture(t) {
    const tmp = realpathSync(tmpdir());
    const root = mkdtempSync(join(tmp,"offline-studio-test-"));
    t.after(() => {
        assert.equal(dirname(realpathSync(root)),tmp);
        rmSync(root,{recursive:true});
    });
    const bundle = join(root,"bundle");
    const dataDir = join(root,"new-data");
    const image = join(bundle,"media","first",filename);
    mkdirSync(dirname(image),{recursive:true});
    writeFileSync(image,png);
    const markdown = '---\ntitle: "公开标题"\nslug: "first"\nimage: "' + filename + '"\n---\n\n公开正文';
    const tables = {
        comments: [{...comment,id:3,parent_id:1,nickname:"Jimmy",is_owner:1},comment,
            {...comment,id:4,path:"/guestbook/",status:"pending"}],
        studio_drafts: [
            {id:"first",revision:8,doc:JSON.stringify({...doc,title:"未公开的修改",body:"![图]("+filename+")"}),updated_at:at,deleted:0},
            {id:"private-only",revision:1,doc:JSON.stringify(doc),updated_at:at,deleted:0},
            {id:"deleted",revision:4,doc:"{}",updated_at:at,deleted:1},
        ],
        studio_publications: [
            {id:"first",revision:7,markdown,assets:JSON.stringify([asset]),base_sha256:"0".repeat(64),taxonomy:null},
            {id:"deleted",revision:4,markdown:"",assets:"[]",base_sha256:null,taxonomy:null},
        ],
        studio_images: [{article_id:"first",...asset,mime:"image/png"}],
        studio_terms: [{kind:"categories",name:"生活",deleted:0},{kind:"tags",name:"生活",deleted:1}],
    };
    const manifest = {format:"jimmy-blog-offline",version:1,commentSequence:15,tables};
    function args() {
        manifest.counts = Object.fromEntries(Object.entries(tables).map(([table,rows]) => [table,rows.length]));
        const bytes = Buffer.from(JSON.stringify(manifest));
        writeFileSync(join(bundle,"manifest.json"),bytes);
        return {bundle,dataDir,sha256:sha(bytes)};
    }
    return {root,bundle,dataDir,manifest,tables,image,args};
}

test("imports all content, exact public/source revisions, relationships, media and deleted rows", async t => {
    const f=fixture(t);
    const result=await importBundle(f.args());
    assert.deepEqual(result.counts,f.manifest.counts);
    const db=openDatabase(f.dataDir);
    try {
        const select=(table,keys) => db.prepare("SELECT "+keys.join(",")+" FROM "+table+" ORDER BY rowid").all().results;
        for (const [table,rows] of Object.entries(f.tables)) {
            const actual=select(table,Object.keys(rows[0])).map(row=>({...row}));
            assert.deepEqual(actual,table==="comments" ? [...rows].sort((a,b)=>a.id-b.id) : rows);
        }
        assert.equal(db.prepare("SELECT COUNT(*) c FROM comments WHERE rate_key IS NOT NULL").first("c"),0);
        for (const name of ["rate_salts","owner_credentials","owner_sessions","owner_login_attempts"]) {
            assert.equal(db.prepare("SELECT count(*) c FROM "+name).first("c"),0);
        }
        assert.equal(db.prepare("SELECT seq FROM sqlite_sequence WHERE name='comments'").first("seq"),15);
        const media=await openMedia(f.dataDir).get("first/"+filename);
        assert.deepEqual(Buffer.from(await new Response(media.body).arrayBuffer()),png);
    } finally { db.close(); }
    await assert.rejects(importBundle(f.args()),/Destination already exists/);
    assert.deepEqual(readdirSync(f.dataDir).sort(),["blog.sqlite","media"]);
});

test("hash/size checks reject a changed image; corrected re-run succeeds",async t=>{
    const f=fixture(t);
    writeFileSync(f.image,Buffer.alloc(png.length,11));
    await assert.rejects(importBundle(f.args()),/checksum mismatch/);
    assert.ok(!existsSync(f.dataDir));
    assert.deepEqual(readdirSync(f.root),["bundle"]);
    writeFileSync(f.image,png);
    await importBundle(f.args());
});

test("rejects unverified input and rate or identity metadata",async t=>{
    const f=fixture(t);
    await assert.rejects(importBundle({...f.args(),sha256:"7".repeat(64)}),/Manifest checksum/);
    f.tables.comments[0].rate_key="do-not-import";
    await assert.rejects(importBundle(f.args()),/Unexpected or missing fields/);
    delete f.tables.comments[0].rate_key;
    f.tables.owner_sessions=[];
    await assert.rejects(importBundle(f.args()),/Unexpected or missing fields/);
    assert.ok(!existsSync(f.dataDir));
});

test("rejects missing images, broken snapshots and invalid reply associations",async t=>{
    const f=fixture(t);
    const metadata = f.tables.studio_images.pop();
    await assert.rejects(importBundle(f.args()),/Missing draft image metadata/);
    f.tables.studio_images.push(metadata);
    f.tables.studio_publications[0].assets="[]";
    await assert.rejects(importBundle(f.args()),/Missing published cover asset/);
    f.tables.studio_publications[0].assets=JSON.stringify([asset]);
    f.tables.comments[0].path="/p/other/";
    await assert.rejects(importBundle(f.args()),/comment parent/);
    f.tables.comments[0].path=path;
    rmSync(f.image);
    await assert.rejects(importBundle(f.args()),/missing one or more image files/);
    assert.ok(!existsSync(f.dataDir));
});

test("a database constraint failure does not expose partial content",async t=>{
    const f=fixture(t);
    f.tables.studio_terms.push({...f.tables.studio_terms[0]});
    await assert.rejects(importBundle(f.args()),/UNIQUE constraint/);
    assert.ok(!existsSync(f.dataDir));
    assert.deepEqual(readdirSync(f.root),["bundle"]);
});

test("never changes populated destination or writes private files into a checkout",async t=>{
    const f=fixture(t);
    mkdirSync(f.dataDir);
    const path=join(f.dataDir,"blog.sqlite");
    writeFileSync(path,"a pre-existing database");
    await assert.rejects(importBundle(f.args()),/Destination already exists/);
    assert.equal(readFileSync(path,"utf8"),"a pre-existing database");
    mkdirSync(join(f.root,"repo",".git"),{recursive:true});
    await assert.rejects(importBundle({...f.args(),dataDir:join(f.root,"repo","private")}),/outside a Git checkout/);
});
