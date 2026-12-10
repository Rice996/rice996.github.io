import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import test from "node:test";
import vm from "node:vm";
import { renderStudio } from "../worker/studio.js";
import { studioClient } from "../worker/studio-client.js";

// Exercise the shipped inline controller against the controls from each rendered
// layout. Network and timers are controlled so a CAS conflict or interrupted
// save can be reproduced without publishing test articles.
class Control extends EventTarget {
    constructor(tag) {
        super();
        this.tag = tag;
        this.dataset = {};
        this.attrs = new Map();
        this.children = [];
        this.value = "";
        const classes = new Set();
        this.classList = {
            contains: name => classes.has(name), remove: name => classes.delete(name),
            toggle(name, active = !classes.has(name)) { if (active) classes.add(name); else classes.delete(name); return active; },
        };
    }
    set textContent(value) { this.children = [String(value)]; }
    get textContent() { return this.children.map(x => typeof x === "string" ? x : x.textContent).join(""); }
    setAttribute(key,value) { this.attrs.set(key,value); }
    getAttribute(key) { return this.attrs.get(key); }
    removeAttribute(key) { this.attrs.delete(key); }
    append(...elements) { for (const item of elements) this.children.push(...(item?.tag === "fragment" ? item.children : [item])); }
    replaceChildren(...items) { this.children = []; this.append(...items); }
    querySelectorAll(selector) {
        return this.children.filter(c=>typeof c === "object").flatMap(child => [
            ...(selector.split(", ").includes(child.tag) ? [child] : []), ...child.querySelectorAll(selector),
        ]);
    }
    click() { if (!this.disabled) { const ev = new Event("click",{cancelable:true}); this.dispatchEvent(ev); this.onclick?.(ev); } }
    focus() { this.focused = true; }
    reset() {}
    showModal() { this.open = true; }
    close() { this.open = false; }
}

function backend() {
    const initial = (id,title,revision,publishedRevision) => ({
        id,title,revision,publishedRevision,body:"正文 "+id,description:"",date:"2025-01-02",cover:"",categories:[],tags:[],
    });
    const docs = new Map([
        ["a",initial("a","Alpha",1,0)], ["b",initial("b","旧文",2,2)], ["c",initial("c","另一篇",4,2)],
    ]);
    Object.assign(docs.get("b"),{categories:["随笔"],description:"文章摘要"});
    const api = {docs,calls:[],receipts:{b:{revision:2},c:{revision:2}},beforeSave:null,configured:false,publishStatus:"fallback"};
    api.fetch = async (url, opts = {}) => {
        const method=opts.method || "GET";
        api.calls.push([method,url]);
        if (url.endsWith("/studio-receipts.json")) return Response.json({version:1,publications:api.receipts});
        if (url === "/api/studio") return Response.json({
            articles:[...docs.values()].map(({id,title,date,revision,publishedRevision,categories,description})=>
                ({id,title,date,revision,publishedRevision,categories,description,internal:"never export this property"})),
            categories:["随笔"],tags:["周记"],sync:{configured:api.configured},
        });
        if (url === "/api/studio/articles" && method === "POST") {
            const row=initial("new","",1,0);
            row.body="";
            docs.set("new",row); return Response.json({article:row},{status:201});
        }
        if (url.endsWith("/publish") && method === "POST") {
            const row = docs.get(url.split("/").at(-2));
            assert.equal(JSON.parse(opts.body).revision,row.revision);
            row.publishedRevision = row.revision;
            return Response.json({article:row,sync:{status:api.publishStatus,revision:api.syncRevision ?? row.revision}});
        }
        const id=url.split("/").at(-1), row=docs.get(id);
        assert.ok(row,"unexpected API request: "+url);
        if (method === "PUT") {
            if (api.beforeSave) await api.beforeSave();
            const fields=JSON.parse(opts.body);
            if (fields.revision !== row.revision) return Response.json({error:"文章已更改"},{status:409});
            if (!fields.date) return Response.json({error:"日期格式无效"},{status:400});
            Object.assign(row,fields,{revision:row.revision+1});
        }
        return Response.json({article:row});
    };
    return api;
}

function client(api, layout, url, storage = new Map()) {
    let address=new URL(url,"https://studio.example.test");
    const doc=new EventTarget(), win=new EventTarget(), controls=new Map(), nav=[], snapshots=[];
    const markup=renderStudio({layout}).split("<script>")[0];
    for (const match of markup.matchAll(/<([\w-]+)\b([^>]*\bid="([^"]+)"[^>]*)>/g)) {
        const el = new Control(match[1]);
        el.hidden = /\bhidden\b/.test(match[2]);
        controls.set(match[3],el);
    }
    const el = id => controls.get(id);
    Object.assign(el("articles-panel").dataset,{layout,pane:layout==="manage"?"overview":"editor"});
    el("switch-layout").href = new URL("?layout="+(layout==="write"?"manage":"write"),address).href;
    doc.getElementById = id => controls.get(id) || null;
    doc.querySelector = selector => selector === ".shelf" ? el("studio-library") : null;
    doc.querySelectorAll = () => [];
    doc.createElement = tag => new Control(tag);
    doc.createTextNode = text => text;
    doc.createDocumentFragment = () => new Control("fragment");
    const location = {
        get href() { return address.href; }, get hash() { return address.hash; },
        set hash(value) { address.hash=value; win.dispatchEvent(new Event("hashchange")); },
        assign(href) { nav.push(href); },
    };
    const timers = new Map(); let sequence=0;
    const context = {
        window:win,document:doc,location,
        history:{state:null,replaceState(state,title,href){address=new URL(href,address);}},
        sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
        URL,CustomEvent,File,fetch:api.fetch,
        requestAnimationFrame:callback=>callback(),setInterval:()=>0,
        setTimeout(callback){timers.set(++sequence,callback);return sequence;},clearTimeout:i=>timers.delete(i),
        markdownPreview(root,body){root.textContent=body;},
    };
    doc.addEventListener("studio:library", event=>snapshots.push(event.detail));
    vm.runInNewContext(studioClient,context);
    const event = (type,detail)=>doc.dispatchEvent(new CustomEvent(type,{detail}));
    const input = (id,value,type="input")=>{el(id).value=value;el(id).dispatchEvent(new Event(type));};
    return {
        el,nav,snapshots,event,input,location,storage,boot:()=>event("studio:open-articles"),
        windowEvent:type=>win.dispatchEvent(new Event(type)),
        autosave:()=>{const pending=[...timers.values()];timers.clear();pending.forEach(fn=>fn());},
    };
}

const settle = async () => { await tick(); await tick(); };
const names = ui => ui.el("posts").querySelectorAll("button").map(button=>button.title);

test("writing view fetches the requested article and filters the real catalog after autosave",async()=>{
    const api=backend(), ui=client(api,"write","/studio?layout=write&article=b");
    ui.boot();await settle();
    assert.equal(ui.el("title").value,"旧文");
    assert.equal(ui.el("editor-date").textContent,"2025-01-02");
    assert.equal(ui.el("live").href,"https://rice996.github.io/p/b/");
    ui.input("library-search","aLp");assert.deepEqual(names(ui),["Alpha"]);
    ui.input("library-search","");ui.input("library-filter","dirty","change");assert.deepEqual(names(ui),["另一篇"]);
    ui.input("library-filter","draft","change");assert.deepEqual(names(ui),["Alpha"]);
    ui.input("library-filter","published","change");assert.deepEqual(names(ui),["旧文","另一篇"]);
    ui.input("title","新标题");ui.autosave();await settle();
    ui.input("library-search","新标题");assert.deepEqual(names(ui),["新标题"]);
    assert.equal(ui.el("posts").querySelectorAll("button")[0].dataset.status,"有未发布修改");
    ui.input("library-search","没有匹配");assert.equal(ui.el("library-empty").hidden,false);
    ui.el("focus-mode").click();assert.equal(ui.el("focus-mode").getAttribute("aria-pressed"),"true");
    ui.el("preview-mode").click();assert.equal(ui.el("preview").textContent,"正文 b");
    const fetched=ui.snapshots.at(-1);
    assert.equal(fetched.articles[0].description,"文章摘要");
    assert.deepEqual([...fetched.articles[0].categories],["随笔"]);
    assert.deepEqual(Object.keys(fetched.articles[0]).sort(),["categories","date","description","id","publishedRevision","revision","status","title"]);
    fetched.articles[0].title="outside";fetched.categories.push("outside");fetched.articles[0].categories.push("outside");
    ui.event("studio:request-library");
    assert.equal(ui.snapshots.at(-1).articles[0].title,"新标题");
    assert.equal(ui.snapshots.at(-1).categories.includes("outside"),false);
    assert.deepEqual([...ui.snapshots.at(-1).articles[0].categories],["随笔"]);
});

test("management begins with a catalog and opens, creates and returns with the shared save flow",async()=>{
    const api=backend(), ui=client(api,"manage","/studio?layout=manage");
    ui.boot();await settle();
    assert.equal(ui.el("articles-panel").dataset.pane,"overview");
    assert.equal(ui.snapshots.at(-1).ready,true);
    assert.equal(api.calls.some(([,path])=>path.startsWith("/api/studio/articles")),false);
    ui.event("studio:open-article",{id:"bogus"});assert.equal(ui.el("articles-panel").dataset.pane,"overview");
    ui.event("studio:open-article",{id:"a"});await settle();
    assert.equal(ui.el("articles-panel").dataset.pane,"editor");
    assert.equal(new URL(ui.location.href).searchParams.get("article"),"a");
    ui.input("body","返回前的改动");ui.el("return-overview").click();await settle();
    assert.equal(api.docs.get("a").body,"返回前的改动");
    assert.equal(ui.el("articles-panel").dataset.pane,"overview");
    assert.ok(!new URL(ui.location.href).searchParams.has("article"));
    api.docs.get("a").body="另一处保存的新文字";
    ui.event("studio:open-article",{id:"a"});await settle();
    assert.equal(ui.el("body").value,"另一处保存的新文字");
    ui.event("studio:new-article");await settle();
    assert.equal(new URL(ui.location.href).searchParams.get("article"),"new");
    ui.event("studio:manage-terms");assert.ok(ui.el("term-dialog").open);
});

test("layout navigation waits for the server save, keeps the tab and refreshes from the server",async()=>{
    const api=backend(), ui=client(api,"write","/studio?layout=write&article=a");
    ui.boot();await settle();
    ui.input("body","切换布局前的文字");
    const gate=Promise.withResolvers();
    api.beforeSave=()=>gate.promise;
    ui.location.hash="#comments";ui.el("switch-layout").click();await settle();
    assert.equal(ui.nav.length,0);
    gate.resolve();await settle();
    assert.equal(api.docs.get("a").body,"切换布局前的文字");
    const target=new URL(ui.nav[0]);
    assert.equal(target.searchParams.get("layout"),"manage");assert.equal(target.hash,"#comments");
    assert.ok(!target.searchParams.has("article"));
    api.docs.get("a").body="切换后保存在服务端的文字";
    const fresh=client(api,"manage",target.href,ui.storage);
    fresh.boot();await settle();fresh.event("studio:open-article",{id:"a"});await settle();
    assert.equal(fresh.el("body").value,"切换后保存在服务端的文字");
    fresh.el("switch-layout").click();await settle();
    assert.equal(new URL(fresh.nav[0]).searchParams.get("article"),"a");
});

test("a rejected save leaves the text and conflict controls in the current layout",async()=>{
    const api=backend(), ui=client(api,"manage","/studio?layout=manage&article=a");
    ui.boot();await settle();
    Object.assign(api.docs.get("a"),{revision:2,body:"不同的云端正文"});
    ui.input("body","尚未保存的本页正文");ui.el("switch-layout").click();await settle();
    assert.deepEqual(ui.nav,[]);
    assert.equal(ui.el("body").value,"尚未保存的本页正文");
    assert.equal(api.docs.get("a").body,"不同的云端正文");
    assert.equal(ui.el("conflict").hidden,false);
    assert.equal(ui.el("articles-panel").dataset.pane,"editor");
    ui.el("return-overview").click();await settle();
    assert.equal(ui.el("articles-panel").dataset.pane,"editor");
    assert.equal(ui.el("body").value,"尚未保存的本页正文");
});

test("a metadata validation error blocks switching layouts until the field is corrected",async()=>{
    const api=backend(), ui=client(api,"write","/studio?layout=write&article=a");
    ui.boot();await settle();
    ui.input("body","只保存在编辑器中的修改");ui.input("date","");
    ui.el("switch-layout").click();await settle();
    assert.equal(ui.nav.length,0);
    assert.equal(ui.el("save").dataset.state,"error");
    assert.equal(ui.el("notice").textContent,"日期格式无效");
    assert.equal(ui.el("body").value,"只保存在编辑器中的修改");
    ui.input("date","2025-01-03");ui.el("switch-layout").click();await settle();
    assert.equal(ui.nav.length,1);
    assert.equal(api.docs.get("a").date,"2025-01-03");
    assert.equal(api.docs.get("a").body,"只保存在编辑器中的修改");
});

for (const layout of ["write","manage"]) {
    test(layout + " distinguishes dispatch acknowledgement from verified deployment",async()=>{
        const api = backend();
        api.configured = true;
        api.publishStatus = "requested";
        const ui = client(api,layout,"/studio?layout=" + layout + "&article=a");
        ui.boot(); await settle();
        assert.match(ui.el("pub-state").textContent,/发布时将请求 GitHub 同步/);
        ui.el("publish").click(); await settle();
        assert.match(ui.el("pub-state").textContent,/GitHub 已接受同步请求/);
        assert.equal(ui.el("live").hidden,true);
        ui.input("body","新增的文字");
        assert.match(ui.el("pub-state").textContent,/当前修改仍是草稿/);
        assert.doesNotMatch(ui.el("pub-state").textContent,/GitHub 已接受/);
        ui.autosave(); await settle();
        const current = api.docs.get("a");
        api.publishStatus = "queued";
        ui.el("publish").click(); await settle();
        assert.match(ui.el("pub-state").textContent,/已进入同步队列/);
        assert.equal(ui.el("live").hidden,true);
        api.receipts.a = {revision:current.publishedRevision-1};
        ui.windowEvent("online"); await settle();
        assert.equal(ui.el("live").hidden,true);
        api.receipts.a = {revision:current.publishedRevision};
        ui.windowEvent("online"); await settle();
        assert.match(ui.el("pub-state").textContent,/这篇文章已上线/);
        assert.equal(ui.el("live").hidden,false);
        assert.equal(ui.el("live").href,"https://rice996.github.io/p/a/");
    });
}

test("falls back to scheduled sync, retries an unconfirmed publication after authorization",async()=>{
    const api=backend(), ui=client(api,"write","/studio?layout=write&article=a");
    ui.boot(); await settle();
    ui.el("publish").click(); await settle();
    assert.match(ui.el("pub-state").textContent,/等待定时同步/);
    assert.equal(ui.el("live").hidden,true);
    ui.el("github-config").click();
    api.configured=true; ui.windowEvent("focus"); await settle();
    ui.el("publish").click(); await settle();
    assert.match(ui.el("pub-state").textContent,/即时同步尚未确认，定时任务将继续检查/);
    api.publishStatus="requested"; ui.el("publish").click(); await settle();
    assert.match(ui.el("pub-state").textContent,/GitHub 已接受/);
    assert.equal(api.calls.filter(([,path])=>path==="/api/studio/articles/a/publish").length,3);
    const reopened=client(api,"manage","/studio?layout=manage&article=a");
    reopened.boot(); await settle();
    assert.doesNotMatch(reopened.el("pub-state").textContent,/GitHub 已接受/);
    api.syncRevision=0;
    reopened.el("publish").click(); await settle();
    assert.doesNotMatch(reopened.el("pub-state").textContent,/GitHub 已接受/);
    assert.equal(reopened.el("live").hidden,true);
});
