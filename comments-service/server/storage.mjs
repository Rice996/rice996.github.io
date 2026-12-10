import { createHash, randomBytes, randomUUID } from "node:crypto";
import { constants, linkSync, lstatSync, mkdirSync, readFileSync, readdirSync,
    realpathSync, unlinkSync, writeFileSync } from "node:fs";
import { open, rename, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { DatabaseSync } from "node:sqlite";

const appRoot = realpathSync(join(import.meta.dirname, ".."));
const migrationsRoot = join(appRoot, "drizzle");
const mediaKey = /^([a-z0-9]+(?:-[a-z0-9]+)*)\/(img-[0-9a-f]{32}\.(?:jpg|png|gif|webp))$/;
const reservedSlug = /^(?:con|prn|aux|nul|(?:com|lpt)[0-9])$/;

function privateDirectory(path) {
    mkdirSync(path, {recursive:true, mode:0o700});
    const stat = lstatSync(path);
    if (!stat.isDirectory() || stat.isSymbolicLink() ||
        (process.platform !== "win32" && (stat.mode & 0o077) !== 0)) {
        throw new Error("Expected a private directory with mode 0700");
    }
    return path;
}

export function dataDirectory(dir) {
    if (!dir || !isAbsolute(dir)) throw new Error("DATA_DIR must be an absolute private directory");
    const source = lstatSync(join(appRoot, "..", ".git"), {throwIfNoEntry:false}) ? join(appRoot, "..") : appRoot;
    // Resolve existing ancestors as well, including for a not-yet-created destination.
    function canonical(path) {
        if (lstatSync(path, {throwIfNoEntry:false})) return realpathSync(path);
        const parent = resolve(path, "..");
        return join(canonical(parent), relative(parent, path));
    }
    const target = canonical(resolve(dir));
    function contains(parent, child) {
        const path = relative(parent, child);
        return path !== ".." && !path.startsWith(".." + sep) && !isAbsolute(path);
    }
    if (contains(source, target) || contains(target, source) || resolve(target, "..") === target) {
        throw new Error("DATA_DIR must be separate from the application directory");
    }
    return realpathSync(privateDirectory(resolve(dir)));
}

function regularFile(path) {
    const stat = lstatSync(path, {throwIfNoEntry:false});
    if (stat && (!stat.isFile() || stat.isSymbolicLink())) throw new Error("Expected a regular private file");
    return stat;
}

function readSecret(path) {
    const stat = regularFile(path);
    if (!stat) return null;
    if (stat.size > 4096 || (process.platform !== "win32" && (stat.mode & 0o077) !== 0)) {
        throw new Error("Secret file must be private (0600)");
    }
    const value = readFileSync(path, "utf8").trim();
    if (value.length < 32 || /[\r\n]/.test(value)) throw new Error("Invalid secret file");
    return value;
}

function provisionSecret(path) {
    // Never overwrite a key, including when two processes initialize at the same time.
    const staged = path + "." + randomUUID();
    writeFileSync(staged, randomBytes(32).toString("base64url") + "\n", {flag:"wx", mode:0o600});
    try { linkSync(staged, path); }
    finally { unlinkSync(staged); }
}

export function signingKey(dir, supplied) {
    if (supplied !== undefined) {
        if (supplied.trim().length < 32) throw new Error("AUTHOR_SIGNING_KEY must have at least 32 characters");
        return supplied;
    }
    const path = join(dataDirectory(dir), "author-signing.key");
    if (!readSecret(path)) {
        try { provisionSecret(path); }
        catch (error) { if (error.code !== "EEXIST") throw error; }
    }
    return readSecret(path);
}

export function createBootstrapToken(dir) {
    provisionSecret(join(dataDirectory(dir), "owner-bootstrap.token"));
}

export function bootstrapToken(dir, supplied) {
    const value = supplied ?? readSecret(join(dataDirectory(dir), "owner-bootstrap.token"));
    if (value != null && !/^[A-Za-z0-9_-]{43,256}$/.test(value)) {
        throw new Error("OWNER_BOOTSTRAP_TOKEN must be a URL-safe token generated from at least 32 random bytes");
    }
    return value ?? undefined;
}

function transaction(sql, fn) {
    sql.exec("BEGIN IMMEDIATE");
    try {
        const result = fn();
        sql.exec("COMMIT");
        return result;
    } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
    }
}

function migrate(sql, folder) {
    const files = readdirSync(folder).filter(name => /^\d{4}_[\w-]+\.sql$/.test(name)).sort();
    if (!files.length) throw new Error("No database migrations found");
    transaction(sql, () => {
        sql.exec("CREATE TABLE IF NOT EXISTS _blog_schema_migrations (version TEXT PRIMARY KEY, sha256 TEXT NOT NULL)");
        const applied = sql.prepare("SELECT version,sha256 FROM _blog_schema_migrations ORDER BY version").all();
        if (applied.length > files.length) throw new Error("Database schema is newer than this application");
        const mark = sql.prepare("INSERT INTO _blog_schema_migrations VALUES (?,?)");
        for (const [i, name] of files.entries()) {
            const text = readFileSync(join(folder, name), "utf8").replaceAll("\r\n", "\n");
            const sha = createHash("sha256").update(text).digest("hex");
            if (applied[i]) {
                if (applied[i].version !== name || applied[i].sha256 !== sha) {
                    throw new Error("Applied migration differs from the packaged schema: " + name);
                }
            } else {
                sql.exec(text);
                mark.run(name, sha);
            }
        }
    });
}

// Implements the D1 operations used by the Worker. Every batch is synchronous
// while the transaction is open, so another HTTP request cannot interleave writes.
export function openDatabase(dir, migrations = migrationsRoot) {
    const file = join(dataDirectory(dir), "blog.sqlite");
    regularFile(file);
    const sql = new DatabaseSync(file);
    try {
        sql.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
        migrate(sql, migrations);
    } catch (error) {
        sql.close();
        throw error;
    }
    class Statement {
        constructor(query, values = []) {
            this.query = query;
            this.values = values;
        }
        bind(...values) { return new Statement(this.query, values); }
        execute(method) {
            const prepared = sql.prepare(this.query);
            // node:sqlite treats numbered SQLite placeholders (?1 etc.) as names.
            const args = /\?[1-9]\d*/.test(this.query)
                ? [Object.fromEntries(this.values.map((value, i) => [String(i + 1), value]))] : this.values;
            return prepared[method](...args);
        }
        first(column) {
            const row = this.execute("get");
            return column === undefined ? row ?? null : row?.[column] ?? null;
        }
        all() { return {success:true, results:this.execute("all")}; }
        run() {
            const {changes, lastInsertRowid} = this.execute("run");
            return {success:true, results:[], meta:{changes, last_row_id:lastInsertRowid}};
        }
    }
    return {
        prepare: query => new Statement(query),
        batch(statements) {
            if (!statements.every(s => s instanceof Statement)) throw new Error("Statement belongs to a different database");
            return transaction(sql, () => statements.map(s => s.all()));
        },
        close: () => sql.close(),
    };
}

export function openMedia(dir) {
    const base = privateDirectory(join(dataDirectory(dir), "media"));
    function location(key, create) {
        const match = typeof key === "string" && mediaKey.exec(key);
        if (!match || match[1].length > 80 || reservedSlug.test(match[1])) throw new Error("Invalid media key");
        const folder = join(base, match[1]);
        if (create) privateDirectory(folder);
        else {
            const stat = lstatSync(folder, {throwIfNoEntry:false});
            if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) throw new Error("Invalid media directory");
        }
        const path = join(folder, match[2]);
        regularFile(path);
        return path;
    }
    return {
        async get(key) {
            const path = location(key, false);
            let file;
            try { file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0)); }
            catch (error) { if (error.code === "ENOENT") return null; throw error; }
            return {body:Readable.toWeb(file.createReadStream())};
        },
        async put(key, bytes) {
            const path = location(key, true);
            const staged = path + "." + randomUUID();
            try {
                await writeFile(staged, bytes, {flag:"wx", mode:0o600});
                await rename(staged, path);
            } finally {
                await unlink(staged).catch(error => { if (error.code !== "ENOENT") throw error; });
            }
        },
        async delete(input) {
            const paths = (Array.isArray(input) ? input : [input]).map(key => location(key, false));
            for (const path of paths) {
                try { await unlink(path); }
                catch (error) { if (error.code !== "ENOENT") throw error; }
            }
        },
    };
}
