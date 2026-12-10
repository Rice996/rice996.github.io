import {appJWT, privateKeyDER, sealKey, unsealKey} from "./github-app-crypto.js";

export const repository = "Rice996/rice996.github.io";
const repoAPI = "/repos/" + repository;
const integerID = value => Number.isSafeInteger(value) && value > 0;
const owner = user => user?.login?.toLowerCase() === "rice996" && user.type === "User";
const exactRepo = repo => integerID(repo?.id) && repo.full_name?.toLowerCase() === repository.toLowerCase();
const readMetadata = {metadata:"read"};
const runActions = {actions:"write",metadata:"read"};

export class ScopeError extends Error {}
export class StoredKeyError extends Error {}
export class APIError extends Error {
    constructor(status) { super("GitHub request failed"); this.status = status; }
}
function requireScope(ok) {
    if (!ok) throw new ScopeError("Unexpected GitHub App scope");
}
function permissions(value, actions) {
    return value && typeof value === "object" && !Array.isArray(value) &&
        Object.keys(value).every(k=>k==="metadata" || (actions && k==="actions")) &&
        (value.metadata === undefined || value.metadata === "read") &&
        (!actions || value.actions === "write");
}
function checkApp(app) {
    requireScope(integerID(app?.id) && typeof app.slug === "string" && /^[a-z0-9][a-z0-9-]{0,99}$/.test(app.slug));
    requireScope(owner(app.owner) && (app.public === undefined || app.public === false) &&
        (app.visibility === undefined || app.visibility === "private") &&
        Array.isArray(app.events) && !app.events.length && permissions(app.permissions,true));
    requireScope(app.hook_attributes?.active !== true && app.webhook_active !== true);
}
async function api(path,{method="GET",token,data,signal,status=[200],empty=false}) {
    const headers = {Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"Jimmy-studio-publisher"};
    if (token) headers.Authorization = "Bearer " + token;
    if (data !== undefined) headers["Content-Type"]="application/json";
    const response = await fetch("https://api.github.com"+path,{method,headers,signal,
        redirect:"error",credentials:"omit",body:data===undefined ? undefined : JSON.stringify(data)});
    if (!status.includes(response.status) || empty) {
        await response.body?.cancel();
        if (!status.includes(response.status)) throw new APIError(response.status);
        return null;
    }
    return response.json();
}

export async function convertApp(env,code,signal) {
    const app = await api("/app-manifests/"+code+"/conversions",{method:"POST",signal,status:[201]});
    checkApp(app);
    const der = privateKeyDER(app.pem);
    try {
        // Import and authenticate the key before storing it. Never retain OAuth or webhook credentials.
        const jwt = await appJWT(app.id,der);
        const profile = await api("/app",{token:jwt,signal});
        checkApp(profile);
        requireScope(profile.id===app.id && profile.slug===app.slug);
        return {id:app.id,slug:app.slug,sealed:await sealKey(env,app.id,app.slug,der)};
    } finally { der.fill(0); }
}

async function withToken(jwt,installation,request,signal,fn) {
    const grant = await api("/app/installations/"+installation+"/access_tokens",{
        method:"POST",token:jwt,data:request,signal,status:[201],
    });
    const token = grant.token;
    requireScope(typeof token==="string" && token.length>0 && token.length<=16384 && !/\s/.test(token));
    try {
        requireScope(permissions(grant.permissions,request.permissions.actions==="write"));
        if (request.repository_ids && grant.repositories !== undefined) {
            requireScope(Array.isArray(grant.repositories) && grant.repositories.length===1 &&
                exactRepo(grant.repositories[0]) && grant.repositories[0].id===request.repository_ids[0]);
        }
        return await fn(token);
    } finally {
        // Revocation is best effort. If GitHub is unavailable the short-lived token expires there.
        try { await api("/installation/token",{method:"DELETE",token,signal,status:[204],empty:true}); } catch {}
    }
}

export async function inspectInstallation(env,record,signal) {
    let der, jwt;
    try {
        der = new Uint8Array(await unsealKey(env,record));
        jwt = await appJWT(record.app_id,der);
    } catch { throw new StoredKeyError("Stored key unavailable"); }
    finally { der?.fill(0); }
    const profile = await api("/app",{token:jwt,signal});
    checkApp(profile);
    requireScope(profile.id===record.app_id && profile.slug===record.slug);
    const install = await api(repoAPI+"/installation",{token:jwt,signal});
    requireScope(integerID(install.id) && install.app_id===record.app_id && owner(install.account) &&
        install.repository_selection==="selected" && !install.suspended_at &&
        permissions(install.permissions,true) && Array.isArray(install.events) && !install.events.length);
    // Do not narrow this read-only token by repository: the listing must describe
    // the entire installation, not just a subset chosen by this application.
    const repo = await withToken(jwt,install.id,{permissions:readMetadata},signal,async token=>{
        const listing = await api("/installation/repositories?per_page=2",{token,signal});
        requireScope(listing.total_count===1 && listing.repositories?.length===1 && exactRepo(listing.repositories[0]));
        return listing.repositories[0].id;
    });
    return {jwt,installation:install.id,repo};
}

export async function dispatchVerified({jwt,installation,repo},signal) {
    const request = {repository_ids:[repo], permissions:runActions};
    await withToken(jwt,installation,request,signal,token=>api(repoAPI+"/actions/workflows/sync-publications.yml/dispatches",{
        method:"POST",token,data:{ref:"master"},signal,status:[200,204],empty:true,
    }));
}
