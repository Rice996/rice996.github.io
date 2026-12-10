import { createHash } from "node:crypto";
import { lstatSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { marked } from "marked";
import { imageFilename } from "../worker/editor-markdown.js";
import { openDatabase, openMedia } from "./storage.mjs";

// Fixed column names are both a schema contract and a privacy allowlist.
const tables = {
    comments: ["id", "path", "parent_id", "nickname", "body", "created_at", "status", "is_owner"],
    studio_drafts: ["id", "revision", "doc", "updated_at", "deleted"],
    studio_publications: ["id", "revision", "markdown", "assets", "base_sha256", "taxonomy"],
    studio_images: ["article_id", "filename", "size", "sha256", "mime"],
    studio_terms: ["kind", "name", "deleted"],
};
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const sha = /^[a-f0-9]{64}$/;
const validId = value => typeof value === "string" && value.length <= 80 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && !/^(?:con|prn|aux|nul|(?:com|lpt)[0-9])$/.test(value);
const integer = (value, minimum = 0) => Number.isSafeInteger(value) && value >= minimum;
const flag = value => value === 0 || value === 1;
const timestamp = value => typeof value === "string" && Number.isFinite(Date.parse(value));
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const termList = value => Array.isArray(value) && value.every(name => typeof name === "string" && name.length);
const within = (parent, child) => {
    const delta = relative(parent, child);
    return delta !== ".." && !delta.startsWith(".." + sep) && !isAbsolute(delta);
};
function expect(ok, message) {
    if (!ok) throw new Error(message);
}
function fields(value, keys, label) {
    expect(record(value) && Object.keys(value).length === keys.length &&
        keys.every(key => Object.hasOwn(value, key)), "Unexpected or missing fields: " + label);
}
function exactDirectory(path) {
    const st = lstatSync(path);
    expect(st.isDirectory() && !st.isSymbolicLink(), "Expected a regular directory: " + basename(path));
    return realpathSync(path);
}
function outsideGit(path) {
    for (let dir = path; ; dir = dirname(dir)) {
        expect(!lstatSync(join(dir, ".git"), {throwIfNoEntry:false}), "Private bundles and DATA_DIR must be outside a Git checkout");
        if (dirname(dir) === dir) return;
    }
}
function sourceFile(path) {
    const st = lstatSync(path);
    expect(st.isFile() && !st.isSymbolicLink(), "Expected a regular bundle file");
    return st;
}
function jsonText(value, label) {
    expect(typeof value === "string", "Expected JSON text: " + label);
    try { return JSON.parse(value); }
    catch { throw new Error("Invalid stored JSON: " + label); }
}
function checkManifest(manifest) {
    fields(manifest, ["format","version","counts","commentSequence","tables"], "manifest");
    expect(manifest.format === "jimmy-blog-offline" && manifest.version === 1, "Unsupported bundle format or version");
    const names = Object.keys(tables);
    fields(manifest.tables, names, "tables");
    fields(manifest.counts, names, "counts");
    for (const name of names) {
        const rows = manifest.tables[name];
        expect(Array.isArray(rows) && rows.length === manifest.counts[name], "Missing rows or count mismatch: " + name);
        for (const row of rows) fields(row, tables[name], name);
    }

    const comments = new Map();
    let highId = 0;
    for (const c of manifest.tables.comments) {
        const path = c.path;
        expect(integer(c.id,1) && !comments.has(c.id) && typeof path === "string" &&
            (path === "/guestbook/" || /^\/p\/[^/?#\\\u0000-\u001f\u007f]+\/$/u.test(path)) &&
            (c.parent_id === null || integer(c.parent_id,1)) &&
            typeof c.nickname === "string" && typeof c.body === "string" && timestamp(c.created_at) &&
            ["approved","pending"].includes(c.status) && flag(c.is_owner), "Invalid or duplicate comment row");
        comments.set(c.id, c);
        highId = Math.max(highId, c.id);
    }
    expect(integer(manifest.commentSequence) && manifest.commentSequence >= highId, "Invalid comment ID high-water mark");
    for (const c of comments.values()) {
        if (c.parent_id !== null) {
            expect(c.parent_id < c.id && comments.get(c.parent_id)?.path === c.path,
                "A comment parent is missing, out of order, or belongs to a different thread");
        }
    }

    const drafts = new Map();
    for (const d of manifest.tables.studio_drafts) {
        expect(validId(d.id) && !drafts.has(d.id) && integer(d.revision,1) && timestamp(d.updated_at) && flag(d.deleted),
            "Invalid or duplicate draft");
        const doc = jsonText(d.doc, "draft");
        if (d.deleted) fields(doc, [], "deleted draft");
        else {
            fields(doc, ["title","description","date","categories","tags","cover","body"], "draft document");
            expect(["title","description","date","cover","body"].every(k=>typeof doc[k] === "string") &&
                termList(doc.categories) && termList(doc.tags), "Invalid draft document");
        }
        drafts.set(d.id, {row:d,doc});
    }

    const images = new Map();
    const mimeTypes = {jpg:"image/jpeg",png:"image/png",gif:"image/gif",webp:"image/webp"};
    for (const i of manifest.tables.studio_images) {
        expect(drafts.has(i.article_id) && typeof i.filename === "string" && imageFilename.test(i.filename) &&
            integer(i.size,1) && i.size <= 8*1024*1024 && sha.test(i.sha256) &&
            i.mime === mimeTypes[i.filename.split(".").pop()], "Invalid image metadata");
        const key = i.article_id + "/" + i.filename;
        expect(!images.has(key), "Duplicate image metadata");
        images.set(key, i);
    }
    for (const [id, {doc,row}] of drafts) {
        if (row.deleted) continue;
        if (doc.cover) expect(images.has(id + "/" + doc.cover), "Missing draft cover metadata");
        // Drafts may include unfinished Markdown. Only stored image names create media dependencies.
        marked.walkTokens(marked.lexer(doc.body), token => {
            if (token.type === "image" && imageFilename.test(token.href)) {
                expect(images.has(id + "/" + token.href), "Missing draft image metadata");
            }
        });
    }
    for (const p of manifest.tables.studio_publications) {
        const draft = drafts.get(p.id)?.row;
        expect(draft && integer(p.revision,1) && p.revision <= draft.revision &&
            typeof p.markdown === "string" && (p.base_sha256 === null || sha.test(p.base_sha256)),
            "Invalid publication or missing draft");
        if (p.taxonomy !== null) expect(record(jsonText(p.taxonomy, "taxonomy")), "Invalid published taxonomy");
        const assets = jsonText(p.assets, "publication assets");
        expect(Array.isArray(assets), "Expected publication assets array");
        if (draft.deleted) expect(p.markdown === "" && assets.length === 0 && p.revision === draft.revision,
            "Invalid deletion tombstone");
        const listed = new Set();
        for (const a of assets) {
            fields(a,["filename","size","sha256"], "publication asset");
            const i = images.get(p.id + "/" + a.filename);
            expect(i && a.sha256 === i.sha256 && a.size === i.size, "Missing or inconsistent published image metadata");
            expect(!listed.has(a.filename), "Duplicate published asset");
            listed.add(a.filename);
        }
        if (!draft.deleted) {
            const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(p.markdown);
            expect(header, "Published Markdown is missing its front matter");
            const cover = /^image:\s*["']?(img-[\da-f]{32}\.(?:jpg|png|gif|webp))["']?\s*$/m.exec(header[1]);
            if (cover) expect(listed.has(cover[1]), "Missing published cover asset");
            marked.walkTokens(marked.lexer(p.markdown.slice(header[0].length)), token => {
                if (token.type === "image" && imageFilename.test(token.href)) {
                    expect(listed.has(token.href), "Missing published body asset");
                }
            });
        }
    }
    const activeTerms = {categories:new Set(), tags:new Set()};
    for (const t of manifest.tables.studio_terms) {
        expect(["tags","categories"].includes(t.kind) && typeof t.name === "string" && t.name.length && flag(t.deleted),
            "Invalid taxonomy row");
        if (!t.deleted) activeTerms[t.kind].add(t.name);
    }
    for (const {row,doc} of drafts.values()) {
        if (row.deleted) continue;
        for (const kind of ["categories","tags"]) {
            expect(doc[kind].every(name => activeTerms[kind].has(name)), "Missing active draft taxonomy");
        }
    }
    return images;
}
async function importImages(sourceDir, images, media) {
    const found = new Set();
    for (const article of readdirSync(sourceDir, {withFileTypes:true})) {
        expect(article.isDirectory() && validId(article.name), "Unexpected media directory entry");
        const folder = exactDirectory(join(sourceDir,article.name));
        for (const file of readdirSync(folder, {withFileTypes:true})) {
            const key = article.name + "/" + file.name;
            const expected = images.get(key);
            expect(expected && file.isFile(), "Bundle contains an unlisted image or non-file");
            const path = join(folder,file.name);
            expect(sourceFile(path).size === expected.size, "Image size mismatch");
            const bytes = readFileSync(path);
            expect(bytes.length === expected.size && hash(bytes) === expected.sha256, "Image checksum mismatch");
            await media.put(key, bytes);
            const stored = await media.get(key);
            expect(stored && hash(Buffer.from(await new Response(stored.body).arrayBuffer())) === expected.sha256,
                "Stored image checksum mismatch");
            found.add(key);
        }
    }
    expect(found.size === images.size, "Bundle is missing one or more image files");
}
function importRows(db, manifest) {
    const inserts = [db.prepare("PRAGMA defer_foreign_keys=ON")];
    for (const [name, columns] of Object.entries(tables)) {
        const statement = db.prepare("INSERT INTO " + name + " (" + columns.join(",") +
            ") VALUES (" + columns.map(()=>"?").join(",") + ")");
        for (const row of manifest.tables[name]) inserts.push(statement.bind(...columns.map(k=>row[k])));
    }
    inserts.push(db.prepare("DELETE FROM sqlite_sequence WHERE name='comments'"));
    inserts.push(db.prepare("INSERT INTO sqlite_sequence(name,seq) VALUES('comments',?)").bind(manifest.commentSequence));
    db.batch(inserts);
    for (const name of Object.keys(tables)) {
        expect(db.prepare("SELECT count(*) AS n FROM " + name).first("n") === manifest.counts[name], "Stored row count mismatch");
    }
    expect(db.prepare("PRAGMA foreign_key_check").all().results.length === 0, "Foreign-key check failed");
    expect(db.prepare("PRAGMA integrity_check").first("integrity_check") === "ok", "SQLite integrity check failed");
}

export async function importBundle({bundle, dataDir, sha256}) {
    expect(typeof bundle === "string" && isAbsolute(bundle) && typeof dataDir === "string" && isAbsolute(dataDir),
        "Use absolute paths for --bundle and --data-dir");
    expect(typeof sha256 === "string" && sha.test(sha256), "Expected the trusted lowercase SHA-256 of manifest.json");
    const source = exactDirectory(bundle);
    const parent = exactDirectory(dirname(resolve(dataDir)));
    const target = join(parent,basename(resolve(dataDir)));
    outsideGit(source);
    outsideGit(parent);
    expect(!within(source, target) && !within(target, source), "Separate the bundle and DATA_DIR directories");
    expect(!lstatSync(target,{throwIfNoEntry:false}), "Destination already exists; choose a new DATA_DIR");
    const manifestFile = join(source, "manifest.json");
    sourceFile(manifestFile);
    const bytes = readFileSync(manifestFile);
    expect(hash(bytes) === sha256, "Manifest checksum mismatch");
    let manifest;
    try { manifest = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(bytes)); }
    catch { throw new Error("Invalid UTF-8 JSON manifest"); }
    const images = checkManifest(manifest);
    const mediaDir = exactDirectory(join(source,"media"));
    const stage = mkdtempSync(join(parent,".blog-import-"));
    let db;
    let promoted = false;
    try {
        db = openDatabase(stage);
        await importImages(mediaDir, images, openMedia(stage));
        importRows(db, manifest);
        db.close();
        db = undefined;
        expect(!lstatSync(target,{throwIfNoEntry:false}), "Destination was created during import");
        renameSync(stage, target);
        promoted = true;
    } finally {
        db?.close();
        // Only a private sibling we generated can be removed on failure.
        if (!promoted && lstatSync(stage,{throwIfNoEntry:false}) && dirname(realpathSync(stage)) === parent &&
            basename(stage).startsWith(".blog-import-")) {
            rmSync(stage, {recursive:true,force:true});
        }
    }
    return { counts:manifest.counts, commentSequence:manifest.commentSequence, sha256 };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    try {
        const {values} = parseArgs({ options:{bundle:{type:"string"},"data-dir":{type:"string"},sha256:{type:"string"},help:{type:"boolean"}} });
        if (values.help) console.log("node server/import-data.mjs --bundle /offline/bundle --data-dir /volume/blog --sha256 <trusted-manifest-sha256>");
        else console.log(JSON.stringify(await importBundle({bundle:values.bundle,dataDir:values["data-dir"],sha256:values.sha256})));
    } catch (error) {
        console.error("Import stopped:",error.message);
        process.exitCode = 1;
    }
}
