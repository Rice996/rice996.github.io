import { studioCSS } from "./studio-style.js";
import { studioClient } from "./studio-client.js";
import { previewScript } from "./studio-preview.js";
import { commentsPanelHTML, commentsClient } from "./admin.js";
import { managementHTML, managementCSS, managementClient } from "./studio-management.js";
import { icon } from "./studio-icons.js";

function masthead(layout, logout) {
    const other = layout === "write" ? {key:"manage", name:"管理视图"} : {key:"write", name:"写作视图"};
    return `<header class="mast">
        <a class="studio-brand" href="https://rice996.github.io/" target="_blank" rel="noopener" aria-label="打开 Jimmy 的博客">
            <span class="brand-emblem">${icon("feather")}</span><span class="wordmark">Jimmy</span>
        </a>
        <span class="studio-name">创作后台</span>
        <nav class="section-nav" aria-label="后台栏目">
            <a id="nav-articles" href="#articles" aria-controls="articles-panel" aria-current="page">${icon("notebook")}文章</a>
            <a id="nav-comments" href="#comments" aria-controls="comments-panel">${icon("message")}评论管理</a>
            <a id="github-config" href="/studio/github" target="_blank" rel="noopener" title="在新标签页配置发布授权">${icon("sliders")}配置发布授权</a>
        </nav>
        <div class="account">
            <a id="switch-layout" class="layout-switch" href="?layout=${other.key}" aria-label="切换到${other.name}">${icon("window")}<span>切换到${other.name}</span></a>
            <a class="site-link" href="https://rice996.github.io/" target="_blank" rel="noopener" title="查看博客" aria-label="查看博客">${icon("external")}</a>
            ${logout ? '<form id="studio-logout" method="post" action="/auth/logout"><button type="submit" class="icon-button" title="退出登录" aria-label="退出登录">' + icon("logout") + '</button></form>' : ''}
        </div>
    </header>`;
}

const libraryHTML = `<aside class="shelf" id="studio-library" aria-label="文章库">
    <div class="shelf-head"><h2>文章库</h2><button id="toggle-list" type="button" aria-expanded="false" aria-controls="index">展开目录</button></div>
    <button id="new" class="primary new" disabled>${icon("plus")}写文章</button>
    <div id="index">
        <label class="library-search">${icon("search")}<input type="search" id="library-search" aria-label="搜索文章标题" placeholder="搜索文章标题"></label>
        <div class="filter-row"><label for="library-filter">文章列表</label><select id="library-filter">
            <option value="all">全部状态</option><option value="draft">草稿</option>
            <option value="dirty">有未发布修改</option><option value="published">已发布</option>
        </select></div>
        <ul id="posts" aria-label="文章"></ul>
        <p id="library-empty" class="library-empty" hidden></p>
        <button id="manage" class="manage" disabled>${icon("folders")}管理分类和标签</button>
    </div>
</aside>`;

const commandHTML = `<div class="command" role="group" aria-label="写作操作">
    <button id="return-overview" title="返回内容总览" type="button">${icon("arrowLeft")}内容总览</button>
    <div class="command-status">
        <div class="save"><span class="cloud-icon">${icon("cloud")}</span><span id="save" role="status"></span><button id="retry" class="text" hidden>重试保存</button></div>
        <div id="publication" class="publication"><span id="pub-state" role="status"></span> <a id="live" target="_blank" rel="noopener" hidden>阅读线上版本 ↗</a></div>
    </div>
    <div class="command-actions">
        <div class="modes" role="group" aria-label="正文视图">
            <button id="edit-mode" type="button" aria-pressed="true">${icon("feather")}写作</button>
            <button id="preview-mode" type="button" aria-pressed="false">${icon("eye")}正文预览</button>
        </div>
        <button type="button" id="focus-mode" class="icon-button" aria-pressed="false" title="专注模式" aria-label="专注模式">
            <span class="focus-in">${icon("focus")}</span><span class="focus-out">${icon("exitFocus")}</span>
        </button>
        <button id="open-settings" type="button" class="settings-shortcut" aria-controls="settings" title="文章设置">${icon("sliders")}<span>设置</span></button>
        <button id="publish" type="button" class="primary">${icon("send")}发布文章</button>
    </div>
</div>`;

const settingsHTML = `<details id="settings" class="article-settings">
    <summary><span>${icon("sliders")}文章设置</span><small>摘要、日期、封面与分类</small>${icon("chevron")}</summary>
    <div class="settings-content">
        <label class="field" for="description">文章摘要<textarea id="description" rows="2" maxlength="1000" placeholder="用一两句话介绍这篇文章（可选）"></textarea></label>
        <div class="settings-grid"><label class="field" for="date">文章日期<input type="date" id="date" required></label>
            <div class="cover-box"><span>文章封面</span><img id="cover-img" alt="当前封面" hidden>
            <div><button type="button" id="cover">${icon("image")}选择封面</button> <button id="remove-cover" type="button" class="text" hidden>移除</button></div></div></div>
        <div class="taxonomy"><div id="categories"></div><div id="tags"></div></div>
        <div class="destructive"><button type="button" class="danger" id="delete-article">${icon("trash")}删除文章</button></div>
    </div>
</details>`;

const editorHTML = `<section class="desk" id="studio-desk" aria-label="文章编辑器">
    <div id="intro" class="empty-editor"><span class="empty-icon">${icon("notebook")}</span><h1>写作室</h1>
        <p id="intro-text">正在读取文章…</p><button id="boot-retry" hidden>重新读取</button></div>
    <p id="notice" role="alert"></p><button id="signin" type="button" class="text" hidden>重新登录后台</button>
    <div id="work" hidden>${commandHTML}
        <div id="conflict" hidden><p>云端有较新版本。你可以将当前内容另存为新草稿，或重新打开云端版本。</p>
            <button id="copy">另存为新草稿</button> <button id="discard">载入云端版本</button></div>
        <form id="editor" autocomplete="off"><fieldset id="fields">
            <div class="paper">
                <div class="paper-head">
                    <label class="sr" for="title">文章标题</label>
                    <textarea id="title" class="title" rows="1" maxlength="200" placeholder="为文章起个标题"></textarea>
                    <div class="byline"><span>${icon("calendar")}<time id="editor-date"></time></span><i aria-hidden="true"></i><span id="word-count"></span></div>
                </div>
                <div id="write"><div class="tools" role="group" aria-label="正文排版">
                    <button type="button" data-format="heading" title="插入小标题">${icon("heading")}<span>小标题</span></button>
                    <button type="button" data-format="bold" aria-label="加粗" title="加粗">${icon("bold")}</button>
                    <button type="button" data-format="quote" aria-label="引用" title="引用">${icon("quote")}</button>
                    <button type="button" data-format="list" aria-label="列表" title="列表">${icon("list")}</button>
                    <span class="tool-divider" aria-hidden="true"></span>
                    <button type="button" id="insert-img" title="上传并插入图片">${icon("image")}插入图片</button>
                </div>
                <label class="sr" for="body">文章正文</label><textarea id="body" rows="7" maxlength="262144" placeholder="从这里开始写…" spellcheck="true"></textarea></div>
                <div id="preview" class="prose" hidden></div>
            </div>
            ${settingsHTML}
        </fieldset></form>
    </div>
</section>`;

export function renderStudio({ logout = false, layout = "write" } = {}) {
    const variant = layout === "manage" ? "manage" : "write";
    return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>创作后台 · Jimmy</title><style>${studioCSS}
${variant === "manage" ? managementCSS : ""}</style></head>
<body data-layout="${variant}">
${masthead(variant, logout)}
<main>
<div id="articles-panel" data-layout="${variant}" data-pane="${variant === "manage" ? "overview" : "editor"}">
    ${variant === "manage" ? managementHTML : ""}
    ${libraryHTML}
    ${editorHTML}
</div>
${commentsPanelHTML}
</main>
<input id="file" type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden>
<dialog id="term-dialog" aria-labelledby="term-heading"><h2 id="term-heading">管理分类和标签</h2><p>这里的删除会移除所有文章中的关联。只想调整一篇文章时，请在编辑页取消勾选。</p><div id="term-manager"></div><p id="term-status" role="status"></p><button type="button" id="close-terms">完成</button></dialog>
<script>${previewScript}
${variant === "manage" ? managementClient : ""}
${studioClient}
${commentsClient}
(() => {
  const articles = document.getElementById('articles-panel');
  const comments = document.getElementById('comments-panel');
  const writingLink = document.getElementById('nav-articles');
  const commentsLink = document.getElementById('nav-comments');
  function selectPanel() {
    const showComments = location.hash === '#comments' || /^#comment-[0-9]+$/.test(location.hash);
    articles.hidden = showComments;
    comments.hidden = !showComments;
    const current = showComments ? commentsLink : writingLink;
    const previous = showComments ? writingLink : commentsLink;
    current.setAttribute('aria-current', 'page');
    previous.removeAttribute('aria-current');
    document.title = (showComments ? '评论管理' : '文章') + ' · Jimmy 的创作后台';
    document.dispatchEvent(new Event(showComments ? 'studio:open-comments' : 'studio:open-articles'));
    if (showComments && location.hash !== '#comments') {
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }
  }
  window.addEventListener('hashchange', selectPanel);
  document.getElementById('open-settings').addEventListener('click', () => {
    const settings = document.getElementById('settings');
    settings.open = true;
    settings.querySelector('summary').focus({preventScroll: true});
    settings.scrollIntoView({block: 'start'});
  });
  selectPanel();
})();
</script></body></html>`;
}

export const studioHTML = renderStudio();
