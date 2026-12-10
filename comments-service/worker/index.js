import { adminHTML } from "./admin.js";

const BLOG_ORIGIN = "https://rice996.github.io";
const MAX_JSON_BYTES = 24576;
const columns = "id, parent_id, nickname, body, created_at, is_owner";

class RequestError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function json(data, status = 200) {
    return Response.json(data, { status });
}

function html(document) {
    return new Response(document, {
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        },
    });
}

function onlyMethod(request, method) {
    if (request.method !== method) throw new RequestError(405, "此接口不支持这种请求方式。");
}

async function readFields(request) {
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        throw new RequestError(415, "请用 JSON 提交。");
    }
    if (Number(request.headers.get("content-length")) > MAX_JSON_BYTES) {
        throw new RequestError(413, "提交内容过长。");
    }
    const reader = request.body?.getReader();
    if (!reader) throw new RequestError(400, "提交内容为空。");
    const decoder = new TextDecoder();
    let size = 0;
    let text = "";
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > MAX_JSON_BYTES) {
                await reader.cancel();
                throw new RequestError(413, "提交内容过长。");
            }
            text += decoder.decode(value, { stream: true });
        }
        const fields = JSON.parse(text + decoder.decode());
        if (fields && typeof fields === "object" && !Array.isArray(fields)) return fields;
    } catch (error) {
        if (error instanceof RequestError) throw error;
    } finally {
        reader.releaseLock();
    }
    throw new RequestError(400, "提交内容格式不正确。");
}

function articlePath(value) {
    if (value === "/guestbook/" || value === "/guestbook") return "/guestbook/";
    if (typeof value === "string" && value.length <= 1024 && !/%2f/i.test(value)) {
        try {
            const decoded = decodeURIComponent(value);
            const match = /^\/p\/([^/?#\\\x00-\x1f\x7f]+)\/?$/u.exec(decoded);
            if (match && match[1] !== "." && match[1] !== "..") {
                return "/p/" + encodeURIComponent(match[1]) + "/";
            }
        } catch {
            // Malformed URL encoding is handled by the same validation response.
        }
    }
    throw new RequestError(400, "文章地址无效。");
}

function content(value, maxLength, label) {
    const text = typeof value === "string" ? value.trim() : "";
    if (!text || text.length > maxLength) throw new RequestError(400, label + "长度应为 1 到 " + maxLength + " 个字符。");
    return text;
}

function commentID(value) {
    if (!Number.isSafeInteger(value) || value < 1) throw new RequestError(400, "评论编号无效。");
    return value;
}

async function guestRateKey(db, request, nickname) {
    // A fresh server-side salt each UTC day prevents linking addresses across days.
    const day = new Date().toISOString().slice(0, 10);
    const queries = [
        db.prepare("DELETE FROM rate_salts WHERE day < ?").bind(day),
        db.prepare("INSERT OR IGNORE INTO rate_salts (day,salt) VALUES (?,hex(randomblob(32)))").bind(day),
        db.prepare("SELECT salt FROM rate_salts WHERE day = ?").bind(day),
    ];
    const [, , selected] = await db.batch(queries);
    const ip = request.headers.get("CF-Connecting-IP");
    const identity = ip ? "ip:" + ip : "name:" + nickname.toLowerCase();
    const data = new TextEncoder().encode(selected.results[0].salt + ":" + identity);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function guestSubmission(request, db) {
    const fields = await readFields(request);
    const accepted = () => json({ ok: true, status: "pending" }, 201);
    if (fields.website) return accepted();
    const path = articlePath(fields.path);
    const nickname = content(fields.nickname, 40, "昵称");
    const body = content(fields.body, 2000, "留言");
    const parent = fields.parent_id == null ? null : commentID(fields.parent_id);
    const key = await guestRateKey(db, request, nickname);

    // One SQLite write performs all checks so concurrent submissions cannot bypass them.
    const inserted = await db.prepare(`
        INSERT INTO comments (path, parent_id, nickname, body, status, rate_key)
        SELECT ?1, ?2, ?3, ?4, 'pending', ?5
        WHERE (?2 IS NULL OR EXISTS (SELECT 1 FROM comments WHERE id=?2 AND path=?1 AND status='approved'))
          AND (SELECT count(*) FROM comments WHERE rate_key=?5 AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes')) < 5
          AND NOT EXISTS (SELECT 1 FROM comments WHERE rate_key=?5 AND path=?1 AND body=?4 AND parent_id IS ?2
                          AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes'))
          AND (SELECT count(*) FROM comments WHERE is_owner=0 AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minute')) < 40
        RETURNING id
    `).bind(path, parent, nickname, body, key).first();
    if (inserted) return accepted();
    if (parent !== null) {
        const exists = await db.prepare("SELECT id FROM comments WHERE id=? AND path=? AND status='approved'").bind(parent, path).first();
        if (!exists) throw new RequestError(409, "要回复的留言已不可用。");
    }
    throw new RequestError(429, "请稍后再提交，内容相同的留言只需发送一次。");
}

async function moderate(request, db) {
    const fields = await readFields(request);
    const id = commentID(fields.id);
    let changed;
    switch (fields.action) {
        case "approve":
            changed = await db.prepare("UPDATE comments SET status='approved' WHERE id=? RETURNING id").bind(id).first();
            break;
        case "delete":
            changed = await db.prepare("DELETE FROM comments WHERE id=? RETURNING id").bind(id).first();
            break;
        case "reply": {
            const body = content(fields.body, 2000, "回复");
            const row = await db.prepare(`
                INSERT INTO comments (path,parent_id,nickname,body,status,is_owner)
                SELECT path,id,'Jimmy',?,'approved',1 FROM comments WHERE id=? AND status='approved'
                RETURNING id
            `).bind(body, id).first();
            if (!row) throw new RequestError(409, "请先通过要回复的留言。");
            return json({ ok: true, id: row.id }, 201);
        }
        default: throw new RequestError(400, "未知的管理操作。");
    }
    if (!changed) throw new RequestError(404, "未找到这条留言。");
    return json({ ok: true });
}

async function handle(request, env, url) {
    const origin = request.headers.get("Origin");
    if (url.pathname === "/api/comments") {
        if (request.method === "GET") {
            const path = articlePath(url.searchParams.get("path"));
            const records = await env.DB.prepare("SELECT " + columns + " FROM comments WHERE path=? AND status='approved' ORDER BY id")
                .bind(path).all();
            return json({ comments: records.results });
        }
        if (origin !== BLOG_ORIGIN && origin !== url.origin) throw new RequestError(403, "请从博客文章页提交留言。");
        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: {
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type",
                "Access-Control-Max-Age": "600",
            } });
        }
        onlyMethod(request, "POST");
        return guestSubmission(request, env.DB);
    }
    if (["/admin", "/api/admin", "/api/moderate"].includes(url.pathname)) {
        const who = request.headers.get("oai-authenticated-user-id")?.trim();
        const email = request.headers.get("oai-authenticated-user-email")?.trim().toLowerCase();
        if (!who || !email) {
            if (url.pathname === "/admin" && request.method === "GET") {
                return new Response(null, { status: 302, headers: { Location: "/signin-with-chatgpt?return_to=/admin" } });
            }
            throw new RequestError(401, "请先登录管理后台。");
        }
        const owner = env.ADMIN_EMAIL?.trim().toLowerCase();
        if (!owner || owner !== email) throw new RequestError(403, "此页面仅对博主开放。");
        if (url.pathname === "/api/moderate") {
            onlyMethod(request, "POST");
            if (origin !== url.origin) throw new RequestError(403, "请从管理后台操作。");
            return moderate(request, env.DB);
        }
        onlyMethod(request, "GET");
        if (url.pathname === "/admin") return html(adminHTML);
        const records = await env.DB.prepare("SELECT " + columns + ", path, status FROM comments ORDER BY (status='pending') DESC, id DESC").all();
        return json({ comments: records.results });
    }
    if (url.pathname === "/") {
        onlyMethod(request, "GET");
        return html('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Jimmy 的博客留言</title><main><h1>博客留言</h1><p>可以在 <a href="https://rice996.github.io/">Jimmy 的博客</a> 文章末尾留言。</p><p><a href="/admin" target="_top">博主管理</a></p></main></html>');
    }
    throw new RequestError(404, "此地址不存在。");
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        let response;
        try {
            response = await handle(request, env, url);
        } catch (error) {
            if (error instanceof RequestError) response = json({ error: error.message }, error.status);
            else {
                console.error("Comment service request failed", url.pathname, error.name);
                response = json({ error: "暂时无法处理，请稍后再试。" }, 500);
            }
        }
        response.headers.set("Cache-Control", "no-store");
        response.headers.set("X-Content-Type-Options", "nosniff");
        if (url.pathname === "/api/comments") {
            response.headers.set("Vary", "Origin");
            if (request.headers.get("Origin") === BLOG_ORIGIN) response.headers.set("Access-Control-Allow-Origin", BLOG_ORIGIN);
        }
        if (response.status === 429) response.headers.set("Retry-After", "600");
        return response;
    },
};
