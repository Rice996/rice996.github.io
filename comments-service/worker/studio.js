import { studioCSS } from "./studio-style.js";
import { studioClient } from "./studio-client.js";
import { previewScript } from "./studio-preview.js";
import { commentsPanelHTML, commentsClient } from "./admin.js";

export function renderStudio({ logout = false } = {}) {
    return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>博客后台 · Jimmy</title><style>${studioCSS}</style></head>
<body>
<header class="mast">
  <a class="brand" href="https://rice996.github.io/" target="_blank" rel="noopener">Jimmy</a>
  <span>博客后台</span>
  <nav aria-label="后台栏目">
    <a id="nav-articles" href="#articles" aria-controls="articles-panel" aria-current="page">文章</a>
    <a id="nav-comments" href="#comments" aria-controls="comments-panel">评论管理</a>
  </nav>
  <div class="account"><a href="https://rice996.github.io/" target="_blank" rel="noopener">查看博客 ↗</a>
    ${logout ? '<form id="studio-logout" method="post" action="/auth/logout"><button type="submit" class="text">退出登录</button></form>' : ''}
  </div>
</header>
<main>
<div id="articles-panel">
<aside class="shelf" aria-label="文章目录">
<div class="shelf-head"><h2>我的文章</h2><button id="toggle-list" aria-expanded="false" aria-controls="index">展开目录</button></div>
<button id="new" class="primary new" disabled>＋ 写文章</button>
<div id="index"><ul id="posts" aria-label="文章"></ul><button id="manage" class="manage" disabled>管理分类和标签</button></div>
</aside>
<section class="desk" aria-label="写作">
<div id="intro"><h1>写作室</h1><p id="intro-text">正在读取文章…</p><button id="boot-retry" hidden>重新读取</button></div>
<div id="work" hidden>
<div class="command"><div class="save"><span id="save" role="status"></span> <button id="retry" class="text" hidden>重试保存</button></div><button id="publish" class="primary">发布文章</button></div>
<div id="conflict" hidden><p>云端有较新版本。你可以将当前内容另存为新草稿，或重新打开云端版本。</p><button id="copy">另存为新草稿</button> <button id="discard">载入云端版本</button></div>
<form id="editor" autocomplete="off"><fieldset id="fields">
<label class="sr" for="title">文章标题</label><input id="title" class="title" type="text" maxlength="200" placeholder="文章标题">
<label class="sr" for="description">文章摘要</label><textarea id="description" class="summary" rows="2" maxlength="1000" placeholder="写一句摘要（可选）"></textarea>
<div class="modes"><div role="group" aria-label="正文视图"><button id="edit-mode" type="button" aria-pressed="true">写作</button><button id="preview-mode" type="button" aria-pressed="false">预览</button></div><span id="word-count"></span></div>
<div id="write"><div class="tools" role="group" aria-label="正文排版"><button type="button" data-format="heading">小标题</button><button type="button" data-format="bold"><b>加粗</b></button><button type="button" data-format="quote">引用</button><button type="button" data-format="list">列表</button><button type="button" id="insert-img">＋ 图片</button></div>
<label class="sr" for="body">文章正文</label><textarea id="body" rows="13" maxlength="262144" placeholder="从这里写起…" spellcheck="true"></textarea></div>
<div id="preview" class="prose" hidden></div>
<div class="settings"><label class="field" for="date">文章日期<input type="date" id="date" required></label>
<div class="cover-box"><span>文章封面</span><img id="cover-img" alt="当前封面" hidden><div><button type="button" id="cover">选择封面图片</button> <button id="remove-cover" type="button" class="text" hidden>移除</button></div></div></div>
<div class="taxonomy"><div id="categories"></div><div id="tags"></div></div>
</fieldset></form>
<div id="publication" class="publication"><div><span id="pub-state" role="status"></span> <a id="live" target="_blank" rel="noopener" hidden>阅读已上线文章 ↗</a></div><button type="button" class="danger" id="delete-article">删除文章</button></div>
</div><p id="notice" role="alert"></p><button id="signin" type="button" class="text" hidden>重新登录后台</button>
</section></div>
${commentsPanelHTML}
</main>
<input id="file" type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden>
<dialog id="term-dialog" aria-labelledby="term-heading"><h2 id="term-heading">管理分类和标签</h2><p>这里的删除会移除所有文章中的关联。只想调整一篇文章时，请在编辑页取消勾选。</p><div id="term-manager"></div><p id="term-status" role="status"></p><button type="button" id="close-terms">完成</button></dialog>
<script>${previewScript}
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
    document.title = (showComments ? '评论管理' : '文章') + ' · Jimmy 的博客后台';
    document.dispatchEvent(new Event(showComments ? 'studio:open-comments' : 'studio:open-articles'));
    if (showComments && location.hash !== '#comments') {
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }
  }
  window.addEventListener('hashchange', selectPanel);
  selectPanel();
})();
</script></body></html>`;
}

export const studioHTML = renderStudio();
