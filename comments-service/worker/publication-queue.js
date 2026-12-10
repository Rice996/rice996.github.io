// Execute this statement in the SAME D1 batch as the public snapshot change.
// A counter represents the entire feed; repeated retries never append queue rows.
export function queueWhen(db, selection, ...args) {
    return db.prepare(`
        INSERT INTO studio_publication_dispatch(id,wanted)
        SELECT 1,1 WHERE EXISTS (${selection})
        ON CONFLICT(id) DO UPDATE SET wanted=wanted+1
        RETURNING wanted
    `).bind(...args);
}

export async function syncConfigured(env, transport) {
    try { return Boolean(await transport.configured(env)); }
    catch { return false; }
}

export async function requestReleaseSync(env, generation, transport) {
    if (!generation) return {status:"unchanged"};
    const db = env.DB;
    try {
        const read = () => db.prepare(`SELECT accepted,lease_until>unixepoch() AS leased,
            retry_after>unixepoch() AS cooling FROM studio_publication_dispatch WHERE id=1`).first();
        const state = await read();
        if (!state || state.accepted >= generation) return {status:"unchanged"};
        if (state.leased) return {status:"queued"};
        if (state.cooling || !await syncConfigured(env,transport)) return {status:"fallback"};

        let requested = false;
        // One follow-up coalesces all newer generations committed during the
        // first HTTP call. A stream of publishes cannot keep this request open.
        for (let pass=0; pass<2; pass++) {
            const lease = crypto.randomUUID();
            const claim = await db.prepare(`
                UPDATE studio_publication_dispatch SET lease=?,lease_until=unixepoch()+90
                WHERE id=1 AND wanted>accepted AND lease_until<=unixepoch() AND retry_after<=unixepoch()
                RETURNING wanted
            `).bind(lease).first();
            if (!claim) {
                if (requested) return {status:"requested"};
                const latest = await read();
                if (latest.accepted >= generation) return {status:"unchanged"};
                return {status:latest.leased ? "queued" : "fallback"};
            }
            try {
                await transport.dispatch(env);
            } catch {
                await db.prepare(`UPDATE studio_publication_dispatch
                    SET lease=NULL,lease_until=0,retry_after=unixepoch()+60 WHERE id=1 AND lease=?`).bind(lease).run();
                return {status:requested ? "requested" : "fallback"};
            }
            requested = true;
            // Acknowledging exactly the claimed generation keeps any subsequent
            // publication pending. Only its own lease holder may clear the lock.
            const next = await db.prepare(`UPDATE studio_publication_dispatch
                SET accepted=?,lease=NULL,lease_until=0,retry_after=0 WHERE id=1 AND lease=?
                RETURNING wanted,accepted`).bind(claim.wanted,lease).first();
            if (!next || next.accepted >= next.wanted) break;
        }
        return {status:"requested"};
    } catch {
        // The public snapshot was committed before this attempt. Existing
        // scheduled sync can still publish it if the service or GitHub fails.
        return {status:"fallback"};
    }
}
