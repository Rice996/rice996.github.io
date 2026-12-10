import { readBytes, RequestError } from "./http.js";
import { passwordPage } from "./password-page.js";

const encoder = new TextEncoder();
const COOKIE = "__Host-jimmy-owner";
const ITERATIONS = 600_000;
const SESSION_SECONDS = 7 * 24 * 3600;
const ATTEMPT_WINDOW = 15 * 60;
const passwordPurpose = encoder.encode("jimmy-owner-password-verifier-v1");
const bootstrapPurpose = encoder.encode("jimmy-owner-setup-v1");
const now = () => Math.floor(Date.now() / 1000);
const hex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2,"0")).join("");
const unhex = value => Uint8Array.from(value.match(/../g), pair => parseInt(pair,16));
const random = length => hex(crypto.getRandomValues(new Uint8Array(length)));

async function digest(value) {
    return hex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

function authResponse(body, status, headers = {}) {
    return new Response(body, { status, headers: {
        "Cache-Control":"no-store", "Referrer-Policy":"same-origin", "Vary":"Cookie",
        "Content-Type":"text/html; charset=utf-8", "X-Content-Type-Options":"nosniff",
        "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
        ...headers,
    } });
}

export function ownerReturnPath(value) {
    if (value === "/studio/github") return value;
    if (typeof value === "string" && value.length <= 4096 && /^\/studio(?:[?#]|$)/.test(value)) {
        const requested = new URL(value, "https://local.invalid");
        const params = new URLSearchParams();
        const layout = requested.searchParams.get("layout");
        const article = requested.searchParams.get("article");
        if (layout === "write" || layout === "manage") params.set("layout", layout);
        if (article && article.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(article)) {
            params.set("article", article);
        }
        const hash = /^#(?:comments|comment-[0-9]+)$/.test(requested.hash) ? requested.hash : "";
        return "/studio" + (params.size ? "?" + params : "") + hash;
    }
    if (typeof value !== "string" || value.length > 4096 || !value.startsWith("/author?")) return "/studio";
    const target = new URL(value,"https://local.invalid");
    if (target.hash || [...target.searchParams.keys()].join(",") !== "path") return "/studio";
    const path = target.searchParams.get("path");
    if (path.length > 1024 || /%2f/i.test(path)) return "/studio";
    try {
        const match = /^\/p\/([^/?#\\\x00-\x1f\x7f]+)\/?$/u.exec(decodeURIComponent(path));
        if (match && match[1] !== "." && match[1] !== "..") {
            return "/author?" + new URLSearchParams({path:"/p/" + encodeURIComponent(match[1]) + "/"});
        }
    } catch { /* Invalid encoding defaults to the studio. */ }
    return "/studio";
}

function cookieToken(request) {
    const parts = (request.headers.get("Cookie") || "").split(";").map(part => part.trim())
        .filter(part => part.startsWith(COOKIE + "="));
    if (parts.length !== 1) return null;
    const token = parts[0].slice(COOKIE.length + 1);
    return /^[0-9a-f]{64}$/.test(token) ? token : null;
}

function cookie(token, lifetime) {
    return COOKIE + "=" + token + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + lifetime;
}

export async function getOwnerSession(request, env) {
    const token = cookieToken(request);
    if (!token) return null;
    return await env.DB.prepare(`
        SELECT c.username FROM owner_sessions s JOIN owner_credentials c ON c.id=s.owner_id
        WHERE s.token_hash=? AND s.expires_at>?
    `).bind(await digest(token),now()).first() ?? null;
}

async function passwordKey(password, salt, iterations, usage) {
    const raw = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
        {name:"PBKDF2", hash:"SHA-256", salt:unhex(salt), iterations}, raw,
        {name:"HMAC", hash:"SHA-256", length:256}, false, [usage]
    );
}

function bootstrapConfigured(secret) {
    return typeof secret === "string" && /^[A-Za-z0-9_-]{43,256}$/.test(secret);
}

async function checkBootstrap(expected, supplied) {
    if (!bootstrapConfigured(expected) || !bootstrapConfigured(supplied)) return false;
    const alg = {name:"HMAC",hash:"SHA-256"};
    const expectedKey = await crypto.subtle.importKey("raw",encoder.encode(expected),alg,false,["sign"]);
    const candidateKey = await crypto.subtle.importKey("raw",encoder.encode(supplied),alg,false,["verify"]);
    const tag = await crypto.subtle.sign("HMAC",expectedKey,bootstrapPurpose);
    return crypto.subtle.verify("HMAC",candidateKey,tag,bootstrapPurpose);
}

async function reserveAttempt(db, salt, clientAddress) {
    const timestamp = now();
    // Only a client address obtained from the host is used. Unattributed requests
    // share a budget. No raw IP or candidate username is persisted.
    const clientKey = clientAddress && salt
        ? await digest("rate:" + salt + ":" + Math.floor(timestamp / 86400) + ":" + clientAddress)
        : "unattributed";
    const [, reservation] = await db.batch([
        db.prepare("DELETE FROM owner_login_attempts WHERE attempted_at<=?").bind(timestamp-ATTEMPT_WINDOW),
        db.prepare(`INSERT INTO owner_login_attempts(client_key,attempted_at)
            SELECT ?1,?2 WHERE (SELECT count(*) FROM owner_login_attempts WHERE client_key=?1)<8
                AND (SELECT count(*) FROM owner_login_attempts)<60 RETURNING id`).bind(clientKey,timestamp),
    ]);
    const attempt = reservation.results[0];
    if (!attempt) throw new RequestError(429,"尝试次数过多，请在 15 分钟后再试。");
    return attempt.id;
}

async function submittedForm(request) {
    if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/x-www-form-urlencoded") {
        throw new RequestError(415,"请通过登录表单提交。");
    }
    const data = new URLSearchParams(new TextDecoder().decode(await readBytes(request,8192)));
    const fields = {};
    for (const name of ["username","password","password_confirmation","bootstrap_token","return_to"]) {
        if (data.getAll(name).length > 1) throw new RequestError(400,"表单字段重复。");
        fields[name] = data.get(name) || "";
    }
    return fields;
}

function authorRedirect(target, token) {
    return authResponse(null,303,{Location:target,"Set-Cookie":cookie(token,SESSION_SECONDS)});
}

/**
 * Called only for /auth/login, /auth/setup and /auth/logout. trustedOwnerForSetup
 * is an optional boolean already verified by the caller, never a request header.
 */
export async function handlePasswordAuth(request, env, options = {}) {
    const url = new URL(request.url);
    const setup = url.pathname === "/auth/setup";
    const logout = url.pathname === "/auth/logout";
    let target = ownerReturnPath(url.searchParams.get("return_to"));
    let needsBootstrap = false;
    let available = true;
    const form = (status, message="", headers={}) => authResponse(
        passwordPage({setup,target,needsBootstrap,available,message}),status,headers
    );
    try {
        if (!setup && !logout && url.pathname !== "/auth/login") return authResponse(null,404);
        if (request.method !== "POST" && (request.method !== "GET" || logout)) {
            return authResponse(null,405,{Allow:logout ? "POST" : "GET, POST"});
        }
        if (request.method === "POST" && request.headers.get("Origin") !== url.origin) {
            available = false;
            return form(403,"请从本站页面提交。");
        }
        if (logout) {
            const token = cookieToken(request);
            if (token) await env.DB.prepare("DELETE FROM owner_sessions WHERE token_hash=?").bind(await digest(token)).run();
            return authResponse(null,303,{Location:"/auth/login","Set-Cookie":cookie("",0)});
        }
        const account = await env.DB.prepare("SELECT username,salt,iterations,verifier FROM owner_credentials WHERE id=1").first();
        if (setup && account) {
            available = false;
            return form(409,"博主账号已经设置。");
        }
        if (setup) {
            needsBootstrap = options.trustedOwnerForSetup !== true;
            if (needsBootstrap && !bootstrapConfigured(env.OWNER_BOOTSTRAP_TOKEN)) {
                available = false;
                return form(403,"请先由站点管理员开启首次账号设置。");
            }
        } else if (!account) {
            return authResponse(null,303,{Location:"/auth/setup?" + new URLSearchParams({return_to:target})});
        }
        if (request.method === "GET") {
            if (!setup && await getOwnerSession(request,env)) return authResponse(null,303,{Location:target});
            return form(200);
        }
        const fields = await submittedForm(request);
        target = ownerReturnPath(fields.return_to || target);
        const attempt = await reserveAttempt(env.DB, account?.salt || env.OWNER_BOOTSTRAP_TOKEN, options.clientAddress);
        const username = fields.username.trim().normalize("NFC");
        const password = fields.password;
        const length = [...password].length;
        const validUsername = username.length > 0 && username.length <= 64 && !/[\x00-\x1f\x7f]/.test(username);
        const sessionToken = random(32);
        const sessionHash = await digest(sessionToken);
        const expiry = now() + SESSION_SECONDS;
        let ensureAccount;
        let salt;
        if (setup) {
            if (needsBootstrap && !await checkBootstrap(env.OWNER_BOOTSTRAP_TOKEN,fields.bootstrap_token)) {
                return form(403,"首次设置密钥无效。");
            }
            if (!validUsername || length < 15 || length > 128) return form(400,"用户名需为 1 至 64 个字符，密码需为 15 至 128 个字符。");
            if (fields.password_confirmation !== password) return form(400,"两次输入的密码不一致。");
            salt = random(16);
            const key = await passwordKey(password,salt,ITERATIONS,"sign");
            const verifier = hex(await crypto.subtle.sign("HMAC",key,passwordPurpose));
            ensureAccount = env.DB.prepare(`
                INSERT OR IGNORE INTO owner_credentials(id,username,salt,iterations,verifier)
                VALUES (1,?,?,?,?)`).bind(username,salt,ITERATIONS,verifier);
        } else {
            if (length > 128 || !length || !validUsername) return form(401,"用户名或密码不正确。");
            salt = account.salt;
            const key = await passwordKey(password,salt,account.iterations,"verify");
            // WebCrypto performs the verifier comparison in its native HMAC implementation.
            const validPassword = await crypto.subtle.verify("HMAC",key,unhex(account.verifier),passwordPurpose);
            if (!validPassword || username !== account.username) return form(401,"用户名或密码不正确。");
        }
        const previous = cookieToken(request);
        const writes = [];
        if (ensureAccount) writes.push(ensureAccount);
        writes.push(
            env.DB.prepare("DELETE FROM owner_sessions WHERE expires_at<=? OR token_hash=?").bind(now(),previous ? await digest(previous) : ""),
            env.DB.prepare("DELETE FROM owner_login_attempts WHERE id=?").bind(attempt),
            // Bind the session to the exact credential version just established or checked.
            // A competing setup or an operator reset cannot attach this token to a different account.
            env.DB.prepare("INSERT INTO owner_sessions(token_hash,owner_id,expires_at) SELECT ?,id,? FROM owner_credentials WHERE id=1 AND salt=? RETURNING owner_id")
                .bind(sessionHash,expiry,salt)
        );
        const results = await env.DB.batch(writes);
        if (!results.at(-1).results.length) {
            available = !setup;
            return form(409,"账号状态已更改，请重新登录。");
        }
        return authorRedirect(target,sessionToken);
    } catch (error) {
        if (error instanceof RequestError) {
            return form(error.status,error.message,error.status===429 ? {"Retry-After":String(ATTEMPT_WINDOW)} : {});
        }
        available = false;
        return form(503,"暂时无法连接登录服务，请稍后重试。");
    }
}
