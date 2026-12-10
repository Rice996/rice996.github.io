import {randomSecret, stateHash, wrapConfigured} from "./github-app-crypto.js";
import {APIError, ScopeError, StoredKeyError, convertApp, dispatchVerified, inspectInstallation, repository} from "./github-app-api.js";
import {readBytes} from "./http.js";

const base = "/studio/github";
const cookieName = "__Host-jimmy-gh-flow";
const lifetime = 1800;
const now = () => Math.floor(Date.now()/1000);
const deadline = () => AbortSignal.timeout(18000);
const appRow = db => db.prepare("SELECT * FROM github_publish_app WHERE singleton=1").first();

function esc(value) {
    return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
}
function flowCookie(value,age) {
    return cookieName+"="+value+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age="+age;
}
function browserFlow(request) {
    const matches = (request.headers.get("Cookie") || "").split(";").map(s=>s.trim()).filter(s=>s.startsWith(cookieName+"="));
    const value = matches.length===1 ? matches[0].slice(cookieName.length+1) : "";
    return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : "";
}
function headers(nonce) {
    return {
        "Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","Referrer-Policy":"no-referrer",
        "X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY",
        "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://github.com;" +
            (nonce ? " script-src 'nonce-"+nonce+"';" : ""),
    };
}
function page(content,status=200,nonce,extra={}) {
    return new Response('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
        '<meta name="robots" content="noindex,nofollow"><title>GitHub 发布授权 · Jimmy</title><style>'+
        'body{margin:0;background:#f7f8fa;color:#20283a;font:16px/1.7 system-ui,sans-serif}main{box-sizing:border-box;max-width:38rem;margin:clamp(2rem,9vh,6rem) auto;padding:1.4rem}h1{font-size:2rem;line-height:1.4;margin:1.6rem 0 .8rem}a{color:#394d77}button,.primary{display:inline-block;cursor:pointer;padding:.55rem 1rem;border:0;border-radius:.4rem;background:#364967;color:white;text-decoration:none;font:inherit}button:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid #728bcc;outline-offset:3px}p{overflow-wrap:anywhere}details{margin-top:2rem}small{color:#586476}form{margin:1rem 0}code{font-size:.9em}</style>'+
        '<main><a href="/studio">返回创作后台</a><h1>GitHub 发布授权</h1>'+content+'</main></html>',{status,headers:{...headers(nonce),...extra}});
}
function redirect(result,clearCookie=false) {
    const h=headers();
    h.Location=base+(result?"?result="+result:"");
    if(clearCookie)h["Set-Cookie"]=flowCookie("",0);
    return new Response(null,{status:303,headers:h});
}
function post(path,label) {
    return '<form method="post" action="'+base+path+'"><button type="submit">'+label+'</button></form>';
}
const messages = {
    state:"授权已过期或已被使用。请从此页重新开始。",
    invalid:"GitHub 应用的所有者或权限不符合要求。请使用 Rice996 账号按本站提供的设置重新创建。",
    exchange:"未能完成 GitHub 注册授权。请重新开始。",
    scope:"请在 GitHub 仅选择 Rice996/rice996.github.io，并确认应用只申请 Actions 读写和仓库元数据读取权限，然后再验证。",
    failed:"未能验证 GitHub 连接。请确认应用仍已安装，稍后再试。",
    key:"无法读取保存的应用密钥。请恢复站点原有的加密密钥，或断开本站连接后重新授权。",
    busy:"正在验证连接，请稍后刷新此页。",
    ready:"已验证连接。发布文章时会立即通知 GitHub 同步。",
    gone:"已移除本站保存的连接。",
};
function statusPage(env,record,result) {
    const verified=Boolean(record?.installation_id && record?.repository_id && wrapConfigured(env));
    const validResult=(result!=="ready" || verified) && (result!=="gone" || !record);
    const note = validResult && Object.hasOwn(messages,result) ? '<p role="status">'+messages[result]+'</p>' : "";
    if (!wrapConfigured(env)) return page(note+'<p>请先由站点管理员配置独立的 GitHub 凭据加密密钥，再返回此页连接。</p>',503);
    if (!record) return page(note+'<p>连接你的 GitHub 仓库后，发布文章即可开始同步。</p><p>请用 <strong>Rice996</strong> 注册私有 GitHub App。GitHub 将授予选中仓库的 Actions 读写权限，本站只触发 <code>master</code> 上的 <code>sync-publications.yml</code>。</p>'+post("/start","前往 GitHub 创建应用"));
    const install='https://github.com/apps/'+encodeURIComponent(record.slug)+'/installations/new';
    const disconnect='<details><summary>断开连接</summary><p>这会移除本站保存的应用密钥，之后仍可按定时计划同步。GitHub 上的安装可在你的 GitHub 设置中管理。</p>'+
        '<form method="post" action="'+base+'/disconnect"><input type="hidden" name="app_id" value="'+esc(record.app_id)+'"><button type="submit">移除本站连接</button></form></details>';
    if (record.installation_id && record.repository_id) return page(note+'<p><strong>已连接 '+repository+'</strong></p><p>新发布、更新和删除操作会通知 GitHub 同步。</p>'+disconnect);
    return page(note+'<p>在 GitHub 安装应用时选择 <strong>Only select repositories</strong>，只勾选 <strong>'+repository+'</strong>。</p>'+
        '<p><a href="'+install+'" target="_blank" rel="noopener noreferrer">在 GitHub 安装应用 ↗</a></p>'+
        '<p>安装后回到此页验证。验证会触发一次同步；有待同步的发布会随之处理。</p>'+post("/verify","验证连接并同步")+disconnect);
}

async function start(env,url) {
    if (!wrapConfigured(env)) return statusPage(env,null,"");
    if (await appRow(env.DB)) return redirect("");
    const state=randomSecret(), browser=randomSecret(), nonce=randomSecret();
    const hash=await stateHash(state+"."+browser);
    await env.DB.prepare("INSERT INTO github_publish_registration(singleton,state_hash,expires_at) VALUES (1,?,?) ON CONFLICT(singleton) DO UPDATE SET state_hash=excluded.state_hash,expires_at=excluded.expires_at")
        .bind(hash,now()+lifetime).run();
    const manifest={
        name:"Jimmy Blog Sync "+state.replace(/[^a-z0-9]/gi,"").slice(0,8).toLowerCase(),url:"https://rice996.github.io/",
        description:"Sync owner-published articles to the Rice996 blog.",
        redirect_url:url.origin+base+"/callback",public:false,
        hook_attributes:{active:false,url:url.origin+base+"/hooks-disabled"},
        default_events:[],default_permissions:{actions:"write",metadata:"read"},request_oauth_on_install:false,
    };
    const form='<p>正在前往 GitHub。请使用 Rice996 账号确认创建私有应用。</p>'+
        '<form id="register" method="post" action="https://github.com/settings/apps/new?state='+state+'">'+
        '<input type="hidden" name="manifest" value="'+esc(JSON.stringify(manifest))+'"><button type="submit">继续前往 GitHub</button></form>'+
        '<script nonce="'+nonce+'">document.getElementById("register").submit()</script>';
    return page(form,200,nonce,{"Set-Cookie":flowCookie(browser,lifetime)});
}

async function callback(request,env,url) {
    const browser=browserFlow(request);
    const states=url.searchParams.getAll("state"), codes=url.searchParams.getAll("code");
    if (!wrapConfigured(env) || !browser || states.length!==1 || codes.length!==1 ||
        !/^[A-Za-z0-9_-]{43}$/.test(states[0]) || !/^[A-Za-z0-9_-]{8,256}$/.test(codes[0])) return redirect("state");
    const sha=await stateHash(states[0]+"."+browser);
    const one=await env.DB.prepare("DELETE FROM github_publish_registration WHERE singleton=1 AND state_hash=? AND expires_at>? RETURNING singleton")
        .bind(sha,now()).first();
    if (!one) return redirect("state",true);
    try {
        const app=await convertApp(env,codes[0],deadline());
        await env.DB.prepare("INSERT OR IGNORE INTO github_publish_app(singleton,app_id,slug,sealed_key) VALUES(1,?,?,?)")
            .bind(app.id,app.slug,app.sealed).run();
        return redirect("",true);
    } catch(error) { return redirect(error instanceof ScopeError ? "invalid" : "exchange",true); }
}

async function invalidate(db,record) {
    await db.prepare("UPDATE github_publish_app SET installation_id=NULL,repository_id=NULL WHERE singleton=1 AND app_id=? AND sealed_key=? AND installation_id IS ? AND repository_id IS ?")
        .bind(record.app_id,record.sealed_key,record.installation_id,record.repository_id).run();
}
const invalidScope = error=>error instanceof ScopeError || error instanceof StoredKeyError ||
    (error instanceof APIError && [401,404].includes(error.status));

async function verify(env) {
    if (!wrapConfigured(env)) return statusPage(env,null,"");
    const at=now();
    const record=await env.DB.prepare("UPDATE github_publish_app SET verify_until=? WHERE singleton=1 AND verify_until<=? RETURNING *").bind(at+40,at).first();
    if (!record) return redirect("busy");
    try {
        const signal=deadline();
        const scoped=await inspectInstallation(env,record,signal);
        if (record.installation_id!==scoped.installation || record.repository_id!==scoped.repo) {
            const active=await env.DB.prepare("SELECT 1 FROM github_publish_app WHERE singleton=1 AND app_id=? AND verify_until=?")
                .bind(record.app_id,record.verify_until).first();
            if (!active) return redirect("");
            await dispatchVerified(scoped,signal);
        }
        await env.DB.prepare("UPDATE github_publish_app SET installation_id=?,repository_id=? WHERE singleton=1 AND app_id=? AND verify_until=?")
            .bind(scoped.installation,scoped.repo,record.app_id,record.verify_until).run();
        return redirect("ready");
    } catch(error) {
        if (invalidScope(error)) await invalidate(env.DB,record);
        return redirect(error instanceof StoredKeyError ? "key" : invalidScope(error) ? "scope" : "failed");
    } finally {
        await env.DB.prepare("UPDATE github_publish_app SET verify_until=0 WHERE singleton=1 AND app_id=? AND verify_until=?")
            .bind(record.app_id,record.verify_until).run();
    }
}

// Called only after the studio's existing owner authentication has succeeded.
export async function handleGitHubSetup(request,env,url) {
    if (request.method==="POST" && request.headers.get("Origin")!==url.origin) return page("<p>请从本站的发布授权页面提交。</p>",403);
    if (url.pathname===base && request.method==="GET") return statusPage(env,await appRow(env.DB),url.searchParams.get("result"));
    if (url.pathname===base+"/start" && request.method==="POST") return start(env,url);
    if (url.pathname===base+"/callback" && request.method==="GET") return callback(request,env,url);
    if (url.pathname===base+"/verify" && request.method==="POST") return verify(env);
    if (url.pathname===base+"/disconnect" && request.method==="POST") {
        if (request.headers.get("Content-Type")?.split(";")[0]!=="application/x-www-form-urlencoded") return page("<p>请通过本站表单操作。</p>",415);
        const form=new URLSearchParams(new TextDecoder().decode(await readBytes(request,128)));
        const id=form.get("app_id");
        if (!/^[1-9]\d{0,15}$/.test(id||"") || !Number.isSafeInteger(Number(id)) || form.getAll("app_id").length!==1) return page("<p>请重新打开连接设置。</p>",400);
        await env.DB.batch([
            env.DB.prepare("DELETE FROM github_publish_registration WHERE singleton=1"),
            env.DB.prepare("DELETE FROM github_publish_app WHERE singleton=1 AND app_id=?").bind(Number(id)),
        ]);
        return redirect("gone");
    }
    return page("<p>此地址不支持该操作。</p>",404);
}

export async function publicationDispatchConfigured(env) {
    if (!wrapConfigured(env)) return false;
    try {
        return Boolean(await env.DB.prepare("SELECT 1 FROM github_publish_app WHERE singleton=1 AND installation_id IS NOT NULL AND repository_id IS NOT NULL").first());
    } catch { return false; }
}

export async function dispatchPublicationSync(env) {
    let record;
    try {
        record=await appRow(env.DB);
        if (!record?.installation_id || !record.repository_id || !wrapConfigured(env)) throw new Error();
        const signal=deadline(), scoped=await inspectInstallation(env,record,signal);
        if (scoped.installation!==record.installation_id || scoped.repo!==record.repository_id) throw new ScopeError();
        // A previously started request must not use a subsequently disconnected local configuration.
        const active=await env.DB.prepare("SELECT 1 FROM github_publish_app WHERE singleton=1 AND app_id=? AND sealed_key=? AND installation_id=? AND repository_id=?")
            .bind(record.app_id,record.sealed_key,scoped.installation,scoped.repo).first();
        if (!active) throw new Error();
        await dispatchVerified(scoped,signal);
    } catch(error) {
        if (record && invalidScope(error)) await invalidate(env.DB,record);
        throw new Error("GitHub publication dispatch unavailable");
    }
}
