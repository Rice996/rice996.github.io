import { imageFilename, referencedImages } from "./editor-markdown.js";
import { readBytes, readFields, RequestError } from "./http.js";

const ARTICLE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DOC_BYTES = 512 * 1024;
const IMAGE_BYTES = 8 * 1024 * 1024;
const articleColumns = `d.id,d.doc,d.revision,COALESCE(p.revision,0) AS publishedRevision`;
const articleJoin = "FROM studio_drafts d LEFT JOIN studio_publications p ON d.id=p.id";
const welcome = {
    title: "开站说明", description: "这个博客用来记录日常的想法和心得。", date: "2026-12-10",
    categories: ["随笔"], tags: [], cover: "",
    body: "有些想法刚冒出来的时候只有一两句话，过几天再回头看，才发现还有后半截值得写。开这个博客，就是想给它们留个地方。\n\n这里会放些随笔，也会记下学会一件事的经过。文章会按时间收在归档里，方便以后翻回来读。\n",
};
// Exact original Git blob, including the original timestamp and terminal newline.
const welcomeMarkdown = `---
title: "开站说明"
description: "这个博客用来记录日常的想法和心得。"
date: 2026-12-10T00:00:00+08:00
slug: welcome
categories:
  - 随笔
---

${welcome.body}`;
const welcomeHash = "5a3ea3e2154735d5cc4743398ed4e0da0a3fdb6b4d935b71d4f666aa2d08b539";

function requireId(id) {
    if (typeof id !== "string" || id.length > 80 || !ARTICLE_ID.test(id) ||
        /^(?:con|prn|aux|nul|(?:com|lpt)[0-9])$/.test(id)) {
        throw new RequestError(400, "文章地址仅支持小写英文字母、数字和连字符，最多 80 个字符。");
    }
    return id;
}

function today() {
    return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
}

function text(value, maximum, label) {
    if (typeof value !== "string" || value.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) {
        throw new RequestError(400, label + "格式无效或内容过长。");
    }
    return value;
}

function term(value) {
    const name = text(value, 80, "分类或标签").trim();
    if (!name || /[\r\n\t]/.test(name)) throw new RequestError(400, "请输入有效的分类或标签名称。");
    return name;
}

function termList(values) {
    if (!Array.isArray(values) || values.length > 32) throw new RequestError(400, "每篇文章最多可选 32 个分类和 32 个标签。");
    return [...new Set(values.map(term))];
}

function revision(value) {
    if (!Number.isSafeInteger(value) || value < 1) throw new RequestError(400, "缺少有效版本号，请重新打开文章。");
    return value;
}

function conflict() {
    return new RequestError(409, "文章已在别处更新。请保留当前文字并重新打开文章。");
}

function documentFields(fields) {
    const date = fields.date;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
        throw new RequestError(400, "日期应为有效的年-月-日。");
    }
    const cover = fields.cover ?? "";
    if (typeof cover !== "string" || (cover && !imageFilename.test(cover))) throw new RequestError(400, "封面文件名无效。");
    return {
        title: text(fields.title, 200, "标题").trim(), description: text(fields.description, 1000, "简介").trim(),
        date, categories: termList(fields.categories), tags: termList(fields.tags), cover,
        body: text(fields.body, 256 * 1024, "正文"),
    };
}

async function ensureWelcome(db) {
    if (await db.prepare("SELECT id FROM studio_drafts WHERE id='welcome'").first()) return;
    await db.batch([
        db.prepare("INSERT OR IGNORE INTO studio_drafts(id,revision,doc) VALUES ('welcome',1,?)").bind(JSON.stringify(welcome)),
        db.prepare("INSERT OR IGNORE INTO studio_publications(id,revision,markdown,assets,base_sha256) VALUES ('welcome',1,?,'[]',?)")
            .bind(welcomeMarkdown, welcomeHash),
        db.prepare("INSERT OR IGNORE INTO studio_terms(kind,name) VALUES ('categories','随笔')"),
    ]);
}

function decodeArticle(row) {
    return { ...JSON.parse(row.doc), id: row.id, revision: row.revision, publishedRevision: row.publishedRevision };
}

async function loadDraft(db, id) {
    const row = await db.prepare(`SELECT ${articleColumns} ${articleJoin} WHERE d.id=?`).bind(id).first();
    if (!row) throw new RequestError(404, "没有找到这篇文章。");
    return decodeArticle(row);
}

async function allTerms(db) {
    const rows = await db.prepare("SELECT kind,name FROM studio_terms ORDER BY name").all();
    const terms = { categories: [], tags: [] };
    for (const row of rows.results) terms[row.kind].push(row.name);
    return terms;
}

async function saveDraft(db, id, fields) {
    const expected = revision(fields.revision);
    const doc = documentFields(fields);
    const encoded = JSON.stringify(doc);
    if (new TextEncoder().encode(encoded).length > DOC_BYTES) throw new RequestError(413, "单篇文章内容超过 512 KiB。");
    const update = db.prepare(`
        UPDATE studio_drafts SET revision=revision+(doc<>?1),doc=?1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id=?2 AND revision=?3 RETURNING id
    `).bind(encoded, id, expected);
    const remember = db.prepare(`
        INSERT OR IGNORE INTO studio_terms(kind,name)
        SELECT t.key,v.value FROM studio_drafts d,json_each(d.doc) t,json_each(d.doc,'$.'||t.key) v
        WHERE d.id=? AND t.key IN ('categories','tags')
    `).bind(id);
    const read = db.prepare(`SELECT ${articleColumns} ${articleJoin} WHERE d.id=?`).bind(id);
    const [changed, , result] = await db.batch([update, remember, read]);
    if (!result.results.length) throw new RequestError(404, "没有找到这篇文章。");
    if (!changed.results.length) throw conflict();
    return decodeArticle(result.results[0]);
}

function serializeMarkdown(article) {
    const metadata = {
        title: article.title, description: article.description, date: article.date, slug: article.id,
        categories: article.categories, tags: article.tags,
    };
    if (article.cover) metadata.image = article.cover;
    const lines = Object.entries(metadata).map(([key, value]) => key + ": " + JSON.stringify(value));
    return "---\n" + lines.join("\n") + "\n---\n\n" + article.body + (article.body.endsWith("\n") ? "" : "\n");
}

async function publishDraft(db, id, expected) {
    const article = await loadDraft(db, id);
    if (article.revision !== expected) throw conflict();
    if (article.publishedRevision === expected) return article;
    if (!article.title || !article.body.trim()) throw new RequestError(400, "请填写标题和正文后再发布。");
    if (article.date > today()) throw new RequestError(400, "发布日期晚于北京时间今天，请调整日期后再发布。");
    let names;
    try { names = new Set(referencedImages(article.body)); }
    catch (error) { throw new RequestError(400, error.message); }
    if (article.cover) names.add(article.cover);
    if (names.size > 32) throw new RequestError(400, "每篇文章最多可发布 32 张图片。");
    const images = await db.prepare(`
        SELECT filename,size,sha256 FROM studio_images
        WHERE article_id=? AND filename IN (SELECT value FROM json_each(?)) ORDER BY filename
    `).bind(id, JSON.stringify([...names])).all();
    if (images.results.length !== names.size) throw new RequestError(400, "正文或封面引用了未上传到本篇文章的图片。");
    // Compare again inside the write so an autosave during Markdown parsing cannot publish a stale draft.
    const changed = await db.prepare(`
        INSERT INTO studio_publications(id,revision,markdown,assets)
        SELECT id,revision,?,? FROM studio_drafts WHERE id=? AND revision=?
        ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,markdown=excluded.markdown,assets=excluded.assets
        RETURNING revision
    `).bind(serializeMarkdown(article), JSON.stringify(images.results), id, expected).first();
    if (!changed) throw conflict();
    return { ...article, publishedRevision: expected };
}

function sniffImage(b) {
    const first = (...signature) => signature.every((v, i) => b[i] === v);
    const header = (start, size) => String.fromCharCode(...b.subarray(start, start + size));
    if (b.length >= 8 && first(0xff, 0xd8, 0xff)) return ["image/jpeg", "jpg"];
    if (b.length >= 24 && first(137,80,78,71,13,10,26,10) && header(12, 4) === "IHDR") return ["image/png", "png"];
    if (b.length >= 13 && ["GIF87a", "GIF89a"].includes(header(0, 6))) return ["image/gif", "gif"];
    if (b.length >= 20 && header(0, 4) === "RIFF" && header(8, 4) === "WEBP" &&
        ["VP8 ", "VP8L", "VP8X"].includes(header(12, 4))) return ["image/webp", "webp"];
    throw new RequestError(415, "请选择 JPEG、PNG、GIF 或 WebP 图片。");
}

async function uploadImage(request, env, id) {
    if (!await env.DB.prepare("SELECT id FROM studio_drafts WHERE id=?").bind(id).first()) throw new RequestError(404, "没有找到这篇文章。");
    const bytes = await readBytes(request, IMAGE_BYTES);
    const [mime, extension] = sniffImage(bytes);
    if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== mime) throw new RequestError(415, "图片声明的格式与其内容不符。");
    const filename = "img-" + crypto.randomUUID().replaceAll("-", "") + "." + extension;
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    const digest = Array.from(new Uint8Array(hash), v => v.toString(16).padStart(2, "0")).join("");
    const key = id + "/" + filename;
    await env.MEDIA.put(key, bytes, { httpMetadata: { contentType: mime } });
    // Persist metadata only after the immutable bytes exist; downloads also require this D1 entry.
    await env.DB.prepare("INSERT INTO studio_images(article_id,filename,size,sha256,mime) VALUES (?,?,?,?,?)")
        .bind(id, filename, bytes.length, digest, mime).run();
    return Response.json({ filename, url: "/api/studio/articles/" + id + "/images/" + filename }, { status: 201 });
}

async function serveImage(env, id, filename, isPublic) {
    if (!imageFilename.test(filename)) throw new RequestError(404, "图片不存在。");
    let query = "SELECT i.mime,i.size FROM studio_images i WHERE i.article_id=?1 AND i.filename=?2";
    if (isPublic) {
        query += ` AND EXISTS (SELECT 1 FROM studio_publications p,json_each(p.assets) asset
            WHERE p.id=i.article_id AND json_extract(asset.value,'$.filename')=i.filename)`;
    }
    const meta = await env.DB.prepare(query).bind(id, filename).first();
    if (!meta) throw new RequestError(404, "图片不存在。");
    const object = await env.MEDIA.get(id + "/" + filename);
    if (!object) throw new RequestError(503, "暂时无法读取图片。");
    return new Response(object.body, { headers: { "Content-Type": meta.mime, "Content-Length": String(meta.size) } });
}

export async function handlePublications(env, url) {
    if (url.pathname === "/api/publications") {
        const after = url.searchParams.get("after") || "";
        if (after) requireId(after);
        // The importer is initialized by the owner's first studio request. Readers still see the existing article beforehand.
        const { results } = await env.DB.prepare(`
            SELECT id,revision,markdown,assets,base_sha256 AS baseSha256 FROM studio_publications WHERE id>?1
            UNION ALL SELECT 'welcome',1,?2,'[]',?3
              WHERE 'welcome'>?1 AND NOT EXISTS(SELECT 1 FROM studio_publications WHERE id='welcome')
            ORDER BY id LIMIT 9
        `).bind(after, welcomeMarkdown, welcomeHash).all();
        const articles = results.slice(0,8).map(row => ({ ...row, assets: JSON.parse(row.assets) }));
        return Response.json({ version: 1, articles, next: results.length > 8 ? articles.at(-1).id : null });
    }
    const image = /^\/api\/publications\/([^/]+)\/images\/([^/]+)$/.exec(url.pathname);
    if (image) return serveImage(env, requireId(image[1]), image[2], true);
    throw new RequestError(404, "发布地址不存在。");
}

export async function handleStudio(request, env, url) {
    const db = env.DB;
    const route = url.pathname.slice("/api/studio".length);
    const method = request.method;
    await ensureWelcome(db);
    if (route === "" && method === "GET") {
        const { results } = await db.prepare(`SELECT d.id,json_extract(d.doc,'$.title') AS title,
            json_extract(d.doc,'$.date') AS date,d.revision,COALESCE(p.revision,0) AS publishedRevision
            ${articleJoin} ORDER BY d.updated_at DESC,d.id`).all();
        return Response.json({ articles: results, ...await allTerms(db) });
    }
    if (route === "/articles" && method === "POST") {
        const fields = await readFields(request);
        const id = fields.id === undefined ? "article-" + crypto.randomUUID() : requireId(fields.id);
        const doc = {title:"",description:"",date:today(),categories:[],tags:[],cover:"",body:""};
        const added = await db.prepare("INSERT OR IGNORE INTO studio_drafts(id,revision,doc) VALUES (?,1,?) RETURNING id")
            .bind(id, JSON.stringify(doc)).first();
        if (!added) throw new RequestError(409, "此文章地址已在使用。");
        return Response.json({ article: { ...doc,id,revision:1,publishedRevision:0 } }, {status:201});
    }
    if (route === "/terms" && method === "POST") {
        const fields = await readFields(request);
        if (!["categories","tags"].includes(fields.kind)) throw new RequestError(400, "请选择分类或标签。");
        await db.prepare("INSERT OR IGNORE INTO studio_terms(kind,name) VALUES (?,?)").bind(fields.kind, term(fields.name)).run();
        return Response.json(await allTerms(db));
    }
    const match = /^\/articles\/([^/]+)(?:\/(publish|images)(?:\/([^/]+))?)?$/.exec(route);
    if (!match) throw new RequestError(404, "写作接口不存在。");
    const [, rawId, action, filename] = match;
    const id = requireId(rawId);
    if (!action && method === "GET") return Response.json({ article: await loadDraft(db, id) });
    if (!action && method === "PUT") return Response.json({ article: await saveDraft(db, id, await readFields(request, DOC_BYTES + 8192)) });
    if (action === "publish" && !filename && method === "POST") {
        return Response.json({ article: await publishDraft(db, id, revision((await readFields(request)).revision)) });
    }
    if (action === "images" && !filename && method === "POST") return uploadImage(request, env, id);
    if (action === "images" && filename && method === "GET") return serveImage(env, id, filename, false);
    throw new RequestError(405, "此接口不支持这种请求方式。");
}
