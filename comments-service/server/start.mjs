import http from "node:http";
import { isIP } from "node:net";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import worker from "../worker/index.js";
import { bootstrapToken, dataDirectory, openDatabase, openMedia, signingKey } from "./storage.mjs";

function normalizedIP(address) {
    if (typeof address !== "string") return "";
    return address.startsWith("::ffff:") && isIP(address.slice(7)) === 4 ? address.slice(7) : address;
}

function isLoopback(address) {
    const value = normalizedIP(address);
    return value === "::1" || (isIP(value) === 4 && value.startsWith("127."));
}

export function configuration(env) {
    const ingress = env.INGRESS || "";
    if (!["alwaysdata", "local-proxy", "loopback"].includes(ingress)) throw new Error("Set INGRESS to the configured ingress type");
    const url = new URL(env.PUBLIC_ORIGIN);
    if (url.href !== url.origin + "/") throw new Error("PUBLIC_ORIGIN must contain only a scheme and host");
    const local = ingress === "loopback";
    const ip = env.IP || (ingress !== "alwaysdata" ? "127.0.0.1" : "");
    if (!isIP(ip) || (ingress !== "alwaysdata" && !isLoopback(ip))) throw new Error("Invalid listen IP for this ingress");
    if (local ? url.protocol !== "http:" || !isLoopback(url.hostname.replace(/^\[|\]$/g, "")) : url.protocol !== "https:") {
        throw new Error("Use an HTTPS public origin or an explicit loopback HTTP development origin");
    }
    const port = Number(env.PORT || (local ? url.port || 80 : 0));
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Set the assigned PORT");
    if (!env.DATA_DIR) throw new Error("Set DATA_DIR to a private persistent directory");
    const hosts = new Set([url.host]);
    if (!url.port) hosts.add(url.host + (local ? ":80" : ":443"));
    return { publicOrigin:url.origin, hosts, ingress, ip, port, dataDir:env.DATA_DIR,
        signing:env.AUTHOR_SIGNING_KEY, bootstrap:env.OWNER_BOOTSTRAP_TOKEN,
        githubAppWrapKey:env.GITHUB_APP_WRAP_KEY };
}

class BoundaryError extends Error {
    constructor(status) { super(); this.status = status; }
}

export function requestForWorker(incoming, config) {
    if (!config.hosts.has(incoming.headers.host?.toLowerCase())) throw new BoundaryError(421);
    if (!incoming.url?.startsWith("/") || incoming.url.startsWith("//") || /[\\#\r\n]/.test(incoming.url)) {
        throw new BoundaryError(400);
    }
    const url = new URL(incoming.url, config.publicOrigin);
    if (url.origin !== config.publicOrigin) throw new BoundaryError(400);
    const peer = normalizedIP(incoming.socket.remoteAddress);
    if (config.ingress !== "alwaysdata" && !isLoopback(peer)) throw new BoundaryError(403);
    let address = peer;
    if (config.ingress !== "loopback") {
        // The selected HTTPS frontend must replace both headers, and be the
        // only route to this listener. Never infer trust from their presence.
        if (incoming.headers["x-forwarded-proto"] !== "https") throw new BoundaryError(403);
        address = normalizedIP(incoming.headers["x-real-ip"]);
    }
    if (!isIP(address)) throw new BoundaryError(400);
    const headers = new Headers();
    for (const key of ["accept", "authorization", "content-length", "content-type", "cookie",
        "origin", "sec-fetch-dest", "sec-fetch-mode", "sec-fetch-site"]) {
        const value = incoming.headers[key];
        if (typeof value === "string") headers.set(key, value);
    }
    headers.set("CF-Connecting-IP", address);
    const init = {method:incoming.method, headers};
    if (!["GET", "HEAD"].includes(incoming.method)) {
        init.body = Readable.toWeb(incoming);
        init.duplex = "half";
    }
    return {request:new Request(url, init), address};
}

export function startServer(config) {
    const dir = dataDirectory(config.dataDir);
    const keys = {AUTHOR_SIGNING_KEY:signingKey(dir, config.signing), OWNER_BOOTSTRAP_TOKEN:bootstrapToken(dir, config.bootstrap)};
    const media = openMedia(dir);
    const db = openDatabase(dir);
    const base = {AUTH_MODE:"password", PUBLIC_ORIGIN:config.publicOrigin, DB:db, MEDIA:media,
        GITHUB_APP_WRAP_KEY:config.githubAppWrapKey, ...keys};
    const server = http.createServer(async (incoming, outgoing) => {
        try {
            const {request, address} = requestForWorker(incoming, config);
            const response = await worker.fetch(request, {...base, CLIENT_ADDRESS:address});
            outgoing.statusCode = response.status;
            for (const [name, value] of response.headers) {
                if (name !== "set-cookie") outgoing.setHeader(name, value);
            }
            const cookies = response.headers.getSetCookie();
            if (cookies.length) outgoing.setHeader("set-cookie", cookies);
            if (!response.body || incoming.method === "HEAD") {
                await response.body?.cancel();
                outgoing.end();
            } else {
                await pipeline(Readable.fromWeb(response.body), outgoing);
            }
        } catch (error) {
            if (outgoing.headersSent || outgoing.destroyed) { outgoing.destroy(); return; }
            outgoing.writeHead(error instanceof BoundaryError ? error.status : 500, {
                "Content-Type":"text/plain; charset=utf-8", "Cache-Control":"no-store",
            });
            outgoing.end(error instanceof BoundaryError ? "Request rejected." : "Service unavailable.");
        }
    });
    server.once("close", () => db.close());
    return server;
}

if (import.meta.main) {
    process.umask(0o077);
    const config = configuration(process.env);
    const server = startServer(config);
    for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) process.once(signal, () => server.close());
    server.listen(config.port, config.ip, () => console.info("Blog service ready."));
}
