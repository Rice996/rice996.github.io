import { renderStudio } from "./studio.js";
import { getOwnerSession, handlePasswordAuth, ownerReturnPath } from "./password-auth.js";
import { handleGitHubSetup } from "./github-publish-app.js";
import { handlePublications, handleStudio } from "./editor-api.js";
import { readFields, RequestError } from "./http.js";

const BLOG_ORIGIN = "https://rice996.github.io";
const AUTHOR_TTL = 3600;
const columns = "id, parent_id, nickname, body, created_at, is_owner";

function json(data, status = 200) {
    return Response.json(data, { status });
}

function html(document, studio = false) {
    return new Response(document, {
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; " +
                (studio ? "connect-src 'self' https://rice996.github.io; img-src 'self' blob:; " : "connect-src 'self'; ") +
                "frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
            "Referrer-Policy": "no-referrer",
        },
    });
}

function onlyMethod(request, method) {
    if (request.method !== method) throw new RequestError(405, "此接口不支持这种请求方式。");
}

function articlePath(value) {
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

function readingPath(value) {
    if (value === "/guestbook/" || value === "/guestbook") return "/guestbook/";
    return articlePath(value);
}

function hex(bytes) {
    return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

function authorKey(secret, usage) {
    if (typeof secret !== "string" || secret.trim().length < 32) {
        throw new RequestError(503, "博主身份验证暂时不可用。");
    }
    return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [usage]);
}

function authorMessage(path, expires, nonce) {
    return new TextEncoder().encode(JSON.stringify(["jimmy-inline-author-v1", path, expires, nonce]));
}

async function issueToken(secret, path) {
    const expires = Math.floor(Date.now() / 1000) + AUTHOR_TTL;
    const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
    const signature = await crypto.subtle.sign("HMAC", await authorKey(secret, "sign"), authorMessage(path, expires, nonce));
    return [expires, nonce, hex(signature)].join(".");
}

async function verifyAuthor(request, secret, path) {
    const invalid = () => new RequestError(401, "博主身份已失效，请重新验证。");
    const auth = request.headers.get("Authorization");
    if (auth === null) return false;
    if (request.headers.get("Origin") !== BLOG_ORIGIN) throw invalid();
    const parts = /^Bearer (\d{10})\.([a-f0-9]{32})\.([a-f0-9]{64})$/i.exec(auth);
    if (!parts) throw invalid();
    const expires = Number(parts[1]);
    const now = Math.floor(Date.now() / 1000);
    if (expires <= now || expires > now + AUTHOR_TTL) throw invalid();
    const signature = Uint8Array.from(parts[3].match(/../g), pair => parseInt(pair, 16));
    const key = await authorKey(secret, "verify");
    if (!await crypto.subtle.verify("HMAC", key, signature, authorMessage(path, expires, parts[2]))) throw invalid();
    return true;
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
    return hex(digest);
}

async function publishComment(request, env) {
    const db = env.DB;
    const fields = await readFields(request);
    const path = articlePath(fields.path);
    const owner = await verifyAuthor(request, env.AUTHOR_SIGNING_KEY, path);
    if (fields.website) return json({ ok: true, status: "published" }, 201);
    const nickname = owner ? "Jimmy" : content(fields.nickname, 40, "昵称");
    const body = content(fields.body, 2000, "留言");
    const parent = fields.parent_id == null ? null : commentID(fields.parent_id);
    const key = owner ? "site-owner" : await guestRateKey(db, request, nickname);
    const articleId = path.slice("/p/".length, -1);

    // One SQLite write performs all checks so concurrent submissions cannot bypass them.
    const inserted = await db.prepare(`
        INSERT INTO comments (path, parent_id, nickname, body, status, rate_key, is_owner)
        SELECT ?1, ?2, ?3, ?4, 'approved', ?5, ?6
        WHERE (?2 IS NULL OR EXISTS (SELECT 1 FROM comments WHERE id=?2 AND path=?1 AND status='approved'))
          AND NOT EXISTS (SELECT 1 FROM studio_drafts WHERE id=?7 AND deleted=1)
          AND (?6=1 OR (SELECT count(*) FROM comments WHERE rate_key=?5 AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes')) < 5)
          AND NOT EXISTS (SELECT 1 FROM comments WHERE rate_key=?5 AND path=?1 AND body=?4 AND parent_id IS ?2
                          AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes'))
          AND (?6=1 OR (SELECT count(*) FROM comments WHERE is_owner=0 AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minute')) < 40)
        RETURNING ${columns}
    `).bind(path, parent, nickname, body, key, Number(owner), articleId).first();
    if (inserted) return json({ ok: true, status: "published", comment: inserted }, 201);
    if (await db.prepare("SELECT 1 FROM studio_drafts WHERE id=? AND deleted=1").bind(articleId).first()) {
        throw new RequestError(410, "这篇文章已删除，评论已关闭。");
    }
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
    const passwordMode = env.AUTH_MODE === "password";
    if (url.pathname.startsWith("/auth/") && passwordMode) {
        return handlePasswordAuth(request, env, { clientAddress: env.CLIENT_ADDRESS });
    }
    if (url.pathname === "/api/publications" || url.pathname.startsWith("/api/publications/")) {
        onlyMethod(request, "GET");
        return handlePublications(env, url);
    }
    if (url.pathname === "/api/comments") {
        if (request.method === "GET") {
            const path = readingPath(url.searchParams.get("path"));
            const articleId = path.startsWith("/p/") ? path.slice("/p/".length, -1) : null;
            const records = await env.DB.prepare(`
                SELECT ${columns} FROM comments WHERE path=?1 AND status='approved'
                AND NOT EXISTS (SELECT 1 FROM studio_drafts WHERE id=?2 AND deleted=1)
                ORDER BY id
            `).bind(path, articleId).all();
            return json({ comments: records.results });
        }
        if (origin !== BLOG_ORIGIN && origin !== url.origin) throw new RequestError(403, "请从博客文章页提交留言。");
        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: {
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                "Access-Control-Allow-Headers": origin === BLOG_ORIGIN ? "Content-Type, Authorization" : "Content-Type",
                "Access-Control-Max-Age": "600",
            } });
        }
        onlyMethod(request, "POST");
        return publishComment(request, env);
    }
    const studioAPI = url.pathname === "/api/studio" || url.pathname.startsWith("/api/studio/");
    const githubSetup = url.pathname === "/studio/github" || url.pathname.startsWith("/studio/github/");
    if (studioAPI || githubSetup || ["/studio", "/author", "/admin", "/api/admin", "/api/moderate"].includes(url.pathname)) {
        const isAuthorRoute = url.pathname === "/author";
        let path;
        if (isAuthorRoute) {
            onlyMethod(request, "GET");
            const destination = request.headers.get("Sec-Fetch-Dest");
            if (destination && destination !== "document") throw new RequestError(403, "请在文章页打开博主登录。");
            path = articlePath(url.searchParams.get("path"));
        }
        let authenticated;
        if (passwordMode) {
            authenticated = Boolean(await getOwnerSession(request, env));
        } else {
            const who = request.headers.get("oai-authenticated-user-id")?.trim();
            const email = request.headers.get("oai-authenticated-user-email")?.trim().toLowerCase();
            authenticated = Boolean(who && email);
            if (authenticated && email !== env.ADMIN_EMAIL?.trim().toLowerCase()) {
                throw new RequestError(403, "此页面仅对博主开放。");
            }
        }
        if (!authenticated) {
            if (request.method === "GET" && (isAuthorRoute || ["/studio", "/admin", "/studio/github"].includes(url.pathname))) {
                let returnTo = url.pathname;
                if (isAuthorRoute) returnTo = "/author?" + new URLSearchParams({ path });
                if (url.pathname === "/studio") returnTo = ownerReturnPath(url.pathname + url.search);
                if (url.pathname === "/admin" && passwordMode) returnTo = "/studio#comments";
                const login = passwordMode ? "/auth/login" : "/signin-with-chatgpt";
                return new Response(null, { status: 302, headers: { Location: login + "?" + new URLSearchParams({ return_to: returnTo }) } });
            }
            throw new RequestError(401, "请先登录管理后台。");
        }
        if (githubSetup) {
            if (request.method !== "GET" && origin !== url.origin) throw new RequestError(403, "请从博主后台配置发布授权。");
            return handleGitHubSetup(request, env, url);
        }
        if (studioAPI) {
            if (request.method !== "GET" && origin !== url.origin) throw new RequestError(403, "请从写作后台操作。");
            return handleStudio(request, env, url);
        }
        if (url.pathname === "/studio") {
            onlyMethod(request, "GET");
            const layout = url.searchParams.get("layout") === "manage" ? "manage" : "write";
            return html(renderStudio({ logout: passwordMode, layout }), true);
        }
        if (isAuthorRoute) {
            const token = await issueToken(env.AUTHOR_SIGNING_KEY, path);
            return new Response(null, { status: 302, headers: { Location: BLOG_ORIGIN + path + "#author_token=" + token } });
        }
        if (url.pathname === "/api/moderate") {
            onlyMethod(request, "POST");
            if (origin !== url.origin) throw new RequestError(403, "请从管理后台操作。");
            return moderate(request, env.DB);
        }
        onlyMethod(request, "GET");
        if (url.pathname === "/admin") return new Response(null, {status: 302, headers: {Location: "/studio#comments"}});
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
        if (url.pathname === "/author" || url.pathname.startsWith("/studio/github")) {
            response.headers.set("Referrer-Policy", "no-referrer");
        }
        if (url.pathname === "/api/comments") {
            response.headers.set("Vary", "Origin");
            if (request.headers.get("Origin") === BLOG_ORIGIN) response.headers.set("Access-Control-Allow-Origin", BLOG_ORIGIN);
        }
        if (response.status === 429) response.headers.set("Retry-After", "600");
        return response;
    },
};
