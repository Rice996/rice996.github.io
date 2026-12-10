export const managementHTML = `
<section id="studio-overview" tabindex="-1" aria-labelledby="overview-title">
  <div class="mg-band">
    <div class="mg-width">
      <div class="mg-heading">
        <h1 id="overview-title">文章目录</h1>
        <button type="button" class="mg-new" data-mg-action="new" disabled><span class="mg-plus" aria-hidden="true"></span>写文章</button>
      </div>
      <div class="mg-filters" role="group" aria-label="按发布状态筛选">
        <button type="button" data-filter="all" aria-pressed="true" disabled>全部文章 <span></span></button>
        <button type="button" data-filter="draft" aria-pressed="false" disabled>草稿 <span></span></button>
        <button type="button" data-filter="published" aria-pressed="false" disabled>已发布 <span></span></button>
      </div>
    </div>
  </div>
  <div class="mg-width mg-index">
    <div class="mg-controls">
      <div class="mg-query">
        <label class="mg-search"><span class="mg-lens" aria-hidden="true"></span>
          <input type="search" aria-label="搜索文章标题" placeholder="搜索文章标题" autocomplete="off" disabled>
        </label>
        <select class="mg-categories" aria-label="按文章分类筛选" hidden><option value="">全部分类</option></select>
      </div>
      <button type="button" class="mg-terms" data-mg-action="terms" disabled>分类与标签</button>
    </div>
    <p class="mg-notice" role="alert" hidden></p>
    <div class="mg-result-line"><p class="mg-found" role="status" aria-atomic="true"></p>
      <button type="button" class="mg-reset" hidden>清除筛选</button></div>
    <table class="mg-table" aria-label="文章目录" hidden>
      <colgroup><col class="mg-col-title"><col class="mg-col-category"><col class="mg-col-state"><col class="mg-col-date"><col class="mg-col-open"></colgroup>
      <thead><tr><th scope="col">文章标题</th><th scope="col">分类</th><th scope="col">发布状态</th><th scope="col">文章日期</th><th scope="col"><span class="mg-sr">编辑</span></th></tr></thead>
      <tbody></tbody>
    </table>
    <div class="mg-empty" data-mg-empty>
      <p id="mg-empty-message">正在读取文章…</p>
      <button type="button" data-mg-empty-action hidden></button>
    </div>
  </div>
</section>`;

export const managementCSS = `
/* A contents page for the writing desk. The dark band owns navigation, the
   rows below it use the same three columns as the print-style directory. */
#articles-panel:not([data-pane="overview"]) #studio-overview { display: none; }
#articles-panel[data-pane="overview"] { display: block; }
#studio-overview {
  --mg-ink: #172a3e;
  --mg-secondary: #495c6c;
  --mg-line: #d6dfe4;
  --mg-serif: "Noto Serif SC","Source Han Serif SC","Songti SC","STSong","Noto Serif CJK SC","SimSun",serif;
  min-width: 0;
  min-height: calc(100dvh - 4.3rem);
  background: #f7f9fa;
  color: var(--mg-ink);
  outline: none;
}
#studio-overview [hidden] { display: none !important; }
#studio-overview .mg-width { width: min(76rem, 100%); padding-inline: clamp(1.25rem, 5.5vw, 5.1rem); margin-inline: auto; box-sizing: border-box; }
#studio-overview .mg-band { color: #f5f7fb; background: #1c2d42; }
#studio-overview .mg-heading { display: flex; align-items: center; justify-content: space-between; gap: 1.4rem; min-height: 8.7rem; padding-block: 1.9rem 1.35rem; }
#studio-overview .mg-heading h1 {
  margin: 0; font-family: var(--mg-serif);
  font-size: clamp(2.55rem,4.2vw,3.7rem); font-weight: 600; letter-spacing: .045em; line-height: 1.2;
  color: #f6f8fb;
}
#studio-overview button { font-family: inherit; cursor: pointer; }
#studio-overview button:disabled { cursor: default; opacity: .63; }
#studio-overview .mg-new {
  display: inline-flex; align-items: center; justify-content: center; gap: .58rem;
  padding: .68rem 1.25rem; border: 1px solid #eef4f6; border-radius: .48rem;
  background: #e7eff2; color: #192e41; font-size: .96rem; font-weight: 650; line-height: 1.45;
}
#studio-overview .mg-new:hover:enabled { background: #fff; }
.mg-plus { position: relative; width: .95rem; height: .95rem; flex: none; }
.mg-plus::before,.mg-plus::after { content: ""; position: absolute; background: currentColor; border-radius: 1px; }
.mg-plus::before { top: calc(50% - 1px); left: 0; width: 100%; height: 2px; }
.mg-plus::after { left: calc(50% - 1px); top: 0; width: 2px; height: 100%; }
#studio-overview .mg-filters { display: flex; align-items: stretch; flex-wrap: wrap; gap: .3rem 1.9rem; }
#studio-overview .mg-filters button {
  display: inline-flex; gap: .36rem; align-items: baseline; background: transparent; color: #bfccd7;
  font-size: .94rem; font-weight: 500; border: 0; border-bottom: 3px solid transparent; border-radius: 0; padding: .75rem .05rem .82rem;
}
#studio-overview .mg-filters button span { font: 500 .8rem/1.3 var(--sans, sans-serif); font-variant-numeric: tabular-nums; }
#studio-overview .mg-filters button[aria-pressed=true] { border-bottom-color: #a9ced1; color: white; font-weight: 700; }
#studio-overview .mg-filters button:hover:enabled { color: white; }
#studio-overview .mg-band :focus-visible { outline: 2px solid #d6efff; outline-offset: 3px; }
#studio-overview .mg-index { padding-top: 1.8rem; padding-bottom: 4rem; }
#studio-overview .mg-controls { display: flex; align-items: center; justify-content: space-between; gap: .9rem; margin-bottom: 1.45rem; }
#studio-overview .mg-query { display: flex; align-items: center; gap: .7rem; flex: 1; min-width: 0; }
#studio-overview .mg-categories {
  width: min(11rem, 30%); height: 2.8rem; padding: .45rem .65rem; border: 1px solid #bccbd3; border-radius: .45rem;
  background: white; color: #30495b; font: inherit; font-size: .92rem; text-overflow: ellipsis;
}
#studio-overview .mg-search {
  display: flex; align-items: center; gap: .72rem; width: min(23rem,100%); min-width: 0; padding: .56rem .8rem;
  color: var(--mg-secondary); border: 1px solid #bccbd3; border-radius: .45rem; background: white;
}
#studio-overview .mg-search:focus-within { border-color: #3e6c84; outline: 2px solid #9ec8d5; outline-offset: 1px; }
#studio-overview .mg-search input {
  flex: 1 1 auto; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--mg-ink);
  margin: 0; padding: 0; font: inherit; font-size: .92rem; line-height: 1.6; box-shadow: none;
}
#studio-overview .mg-search input::placeholder { color: #627483; opacity: 1; }
.mg-lens { position: relative; display: inline-block; flex: none; width: 1rem; height: 1rem; }
.mg-lens::before { content: ""; position: absolute; width: .7rem; height: .7rem; border: 1.5px solid currentColor; border-radius: 50%; box-sizing: border-box; top: .02rem; left: .01rem; }
.mg-lens::after { content: ""; position: absolute; width: .42rem; height: 1.5px; left: .57rem; top: .75rem; transform: rotate(45deg); background: currentColor; }
#studio-overview .mg-terms,#studio-overview [data-mg-empty-action] {
  flex: none; padding: .6rem .85rem; border: 1px solid #c3cfd6; border-radius: .42rem; color: #30495b; background: transparent; font-size: .88rem; line-height: 1.45; font-weight: 600;
}
#studio-overview .mg-terms:hover:enabled,#studio-overview [data-mg-empty-action]:hover { background: #eaf0f3; }
#studio-overview .mg-found { color: var(--mg-secondary); font-size: .87rem; margin: 0; }
#studio-overview .mg-result-line { display: flex; gap: .75rem; align-items: baseline; }
#studio-overview .mg-result-line:has(.mg-found:not(:empty)) { margin-bottom: .75rem; }
#studio-overview .mg-reset { padding: .25rem 0; border: 0; background: transparent; color: #285a70; text-decoration: underline; text-underline-offset: .2rem; font-size: .84rem; }
#studio-overview .mg-notice { color: #7d2d28; }
#studio-overview .mg-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
.mg-col-title { width: 48%; } .mg-col-category { width: 15%; } .mg-col-state { width: 18%; } .mg-col-date { width: 15%; } .mg-col-open { width: 4%; }
#studio-overview .mg-table th {
  text-align: start; font-size: .86rem; font-weight: 600; color: #4e6271; background: #e8eef1;
  padding: .64rem .9rem .6rem; border-top: 1px solid #bdcbd3; border-bottom: 1px solid #d0dce1;
}
#studio-overview .mg-table tbody tr { cursor: pointer; }
#studio-overview .mg-table td { height: 4.3rem; padding: .6rem .9rem; border-bottom: 1px solid var(--mg-line); vertical-align: middle; }
#studio-overview .mg-table tbody tr:hover,#studio-overview .mg-table tbody tr:focus-within { background: #eaf1f4; }
#studio-overview .mg-open {
  display: inline; margin: 0; padding: .13rem 0; text-align: start; border: 0; border-radius: .15rem; background: transparent; color: var(--mg-ink);
  font: 550 1.29rem/1.55 var(--mg-serif); overflow-wrap: anywhere;
}
#studio-overview .mg-open:hover:enabled { color: #22526a; text-decoration: underline; text-underline-offset: .23em; }
#studio-overview .mg-summary,#studio-overview .mg-row-category { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--mg-secondary); }
#studio-overview .mg-summary { margin: .2rem 0 0; font: 400 .88rem/1.55 var(--sans,sans-serif); }
#studio-overview .mg-row-category { display: block; font: 500 .91rem/1.55 var(--sans,sans-serif); }
#studio-overview .mg-state { display: inline-flex; align-items: baseline; gap: .5rem; font: 500 .92rem/1.6 var(--sans,sans-serif); color: #435765; }
#studio-overview .mg-state::before { content: ""; flex: none; height: .48rem; width: .48rem; border-radius: 50%; align-self: center; background: #707c88; }
#studio-overview .mg-state[data-tone="draft"]::before { background: transparent; border: 1.5px solid #79838a; }
#studio-overview .mg-state[data-tone="live"]::before { background: #287865; }
#studio-overview .mg-state[data-tone="changed"]::before { background: #ad702c; }
#studio-overview .mg-state[data-tone="waiting"]::before { background: #6576a2; }
#studio-overview .mg-date { font-family: "IBM Plex Mono","Consolas",monospace; font-size: .9rem; font-variant-numeric: tabular-nums; letter-spacing: .01em; color: #4c6171; white-space: nowrap; }
#studio-overview .mg-chevron { width: .48rem; height: .48rem; display: inline-block; border: solid #788b99; border-width: 1.5px 1.5px 0 0; transform: rotate(45deg); }
#studio-overview .mg-empty { padding: clamp(2.3rem,7vw,5rem) 1rem; border-top: 1px solid var(--mg-line); text-align: center; }
#studio-overview .mg-empty p { font-size: 1.03rem; color: var(--mg-secondary); }
#studio-overview .mg-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (max-width: 660px) {
  #studio-overview .mg-heading { min-height: 7.7rem; padding-block: 1.2rem; gap: 1rem; }
  #studio-overview .mg-heading h1 { font-size: 2.24rem; }
  #studio-overview .mg-index { padding-top: 1.25rem; }
  #studio-overview .mg-controls { margin-bottom: 1.05rem; align-items: stretch; display: grid; grid-template-columns: minmax(0,1fr) auto; gap: .55rem; }
  #studio-overview .mg-query { display: contents; }
  #studio-overview .mg-search { grid-column: 1 / -1; grid-row: 1; }
  #studio-overview .mg-controls:has(.mg-categories[hidden]) .mg-search { grid-column: 1; }
  #studio-overview .mg-categories { grid-column: 1; width: 100%; height: auto; font-size: 1rem; }
  #studio-overview .mg-terms { grid-column: 2; }
  #studio-overview .mg-search { width: auto; flex: 1; }
  #studio-overview .mg-search input { font-size: 1rem; }
  #studio-overview .mg-filters { gap: .2rem 1.45rem; }
  #studio-overview .mg-table,#studio-overview .mg-table tbody { display: block; }
  #studio-overview .mg-table thead { clip-path: inset(50%); position: absolute; width: 1px; height: 1px; overflow: hidden; }
  #studio-overview .mg-table tbody { border-top: 1px solid #beccd4; }
  #studio-overview .mg-table tbody tr { display: grid; grid-template-columns: auto minmax(0,1fr) auto .65rem; align-items: center; column-gap: .65rem; row-gap: .45rem; padding: .94rem 0; border-bottom: 1px solid var(--mg-line); }
  #studio-overview .mg-table td { padding: 0; height: auto; border: 0; }
  #studio-overview .mg-table td:first-child { grid-column: 1/4; }
  #studio-overview .mg-table td:nth-child(2) { grid-column: 2; grid-row: 2; }
  #studio-overview .mg-table td:nth-child(3) { grid-column: 1; grid-row: 2; }
  #studio-overview .mg-table td:nth-child(4) { grid-column: 3; grid-row: 2; }
  #studio-overview .mg-table td:nth-child(5) { grid-column: 4; grid-row: 1/3; }
  #studio-overview .mg-summary { display: none; }
  #studio-overview .mg-open { font-size: 1.17rem; line-height: 1.48; }
  #studio-overview .mg-state,#studio-overview .mg-date,#studio-overview .mg-row-category { font-size: .85rem; }
}
`;

export const managementClient = String.raw`
(() => {
  const overview = document.getElementById('studio-overview');
  if (!overview) return;
  const table = overview.querySelector('.mg-table');
  const rows = table.tBodies[0];
  const search = overview.querySelector('input[type=search]');
  const category = overview.querySelector('.mg-categories');
  const reset = overview.querySelector('.mg-reset');
  const tabs = Array.from(overview.querySelectorAll('[data-filter]'));
  const empty = overview.querySelector('[data-mg-empty]');
  const message = overview.querySelector('#mg-empty-message');
  const emptyAction = overview.querySelector('[data-mg-empty-action]');
  const found = overview.querySelector('.mg-found');
  const notice = overview.querySelector('.mg-notice');
  const tones = {'草稿':'draft','已上线':'live','等待上线':'waiting','有未发布修改':'changed'};
  let snapshot = {articles:[], ready:false, busy:true, error:''};
  let filter = 'all';
  let emptyIntent = '';
  let lastRows = '';
  let lastCategories = '';

  function emit(name, detail) {
    document.dispatchEvent(new CustomEvent(name, {detail}));
  }
  function normalized(text) {
    return text.normalize('NFKC').trim().toLocaleLowerCase('zh-CN');
  }
  function selectFilter(value) {
    filter = value;
    render();
  }
  function cell(tr, child) {
    const td = document.createElement('td');
    td.append(child);
    tr.append(td);
  }
  function articleRow(article) {
    const row = document.createElement('tr');
    row.dataset.id = article.id;
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'mg-open';
    open.textContent = article.title || '无标题草稿';
    open.setAttribute('aria-label','编辑《' + open.textContent + '》');
    const titleCell = document.createElement('td');
    titleCell.append(open);
    const summary = article.description?.trim();
    if (summary) {
      const description = document.createElement('p');
      description.className = 'mg-summary';
      description.textContent = description.title = summary;
      titleCell.append(description);
    }
    row.append(titleCell);
    const categories = document.createElement('span');
    categories.className = 'mg-row-category';
    categories.textContent = Array.isArray(article.categories) ? article.categories.join('、') || '未分类' : '—';
    categories.title = categories.textContent;
    cell(row, categories);
    const state = document.createElement('span');
    state.className = 'mg-state';
    state.dataset.tone = tones[article.status] || '';
    state.textContent = article.status;
    cell(row, state);
    const date = document.createElement(article.date ? 'time' : 'span');
    date.className = 'mg-date';
    if (article.date) date.setAttribute('datetime',article.date);
    date.textContent = article.date ? article.date.replaceAll('-','.') : '未设日期';
    cell(row, date);
    const arrow = document.createElement('span');
    arrow.className = 'mg-chevron';
    arrow.setAttribute('aria-hidden','true');
    cell(row, arrow);
    return row;
  }
  function updateRows(visible) {
    const key = JSON.stringify(visible.map(a => [a.id,a.title,a.status,a.date,a.categories,a.description]));
    if (lastRows !== key) {
      const active = rows.contains(document.activeElement) ? document.activeElement.closest('tr')?.dataset.id : null;
      const contents = document.createDocumentFragment();
      for (const article of visible) contents.append(articleRow(article));
      rows.replaceChildren(contents);
      if (active && !snapshot.busy) {
        const row = Array.from(rows.rows).find(tr => tr.dataset.id === active);
        (row?.querySelector('.mg-open') || search).focus({preventScroll:true});
      }
      lastRows = key;
    }
    for (const button of rows.querySelectorAll('.mg-open')) button.disabled = snapshot.busy;
  }
  function showEmpty(text, intent = '', button = '') {
    empty.hidden = false;
    message.textContent = text;
    emptyIntent = intent;
    emptyAction.hidden = !intent;
    emptyAction.textContent = button;
  }
  function render() {
    const {articles,ready,busy,error} = snapshot;
    const names = [...new Set([...(snapshot.categories || []), ...articles.flatMap(a => a.categories || [])])];
    const categoryKey = JSON.stringify(names);
    if (lastCategories !== categoryKey) {
      const selected = category.value;
      category.replaceChildren(new Option('全部分类',''), ...names.map(name => new Option(name,name)));
      category.value = names.includes(selected) ? selected : '';
      lastCategories = categoryKey;
    }
    category.hidden = !ready || !names.length;
    category.disabled = !ready;
    const q = normalized(search.value);
    const matches = articles.filter(a => (!category.value || a.categories?.includes(category.value))
      && (!q || normalized(a.title || '无标题草稿').includes(q)));
    const published = matches.filter(a => a.publishedRevision > 0).length;
    const counts = {all:matches.length, draft:matches.length - published, published};
    const visible = ready ? matches.filter(a => {
      if (filter === 'draft' && a.publishedRevision > 0) return false;
      if (filter === 'published' && !a.publishedRevision) return false;
      return true;
    }) : [];
    for (const tab of tabs) {
      tab.setAttribute('aria-pressed',String(tab.dataset.filter === filter));
      tab.querySelector('span').textContent = ready ? String(counts[tab.dataset.filter]) : '';
      tab.disabled = !ready;
    }
    search.disabled = !ready;
    for (const action of overview.querySelectorAll('[data-mg-action]')) action.disabled = !ready || busy;
    updateRows(visible);
    table.hidden = !visible.length;
    found.textContent = ready && (q || category.value) && visible.length ? '找到 ' + visible.length + ' 篇文章' : '';
    reset.hidden = !found.textContent;
    if (visible.length) { empty.hidden = true; return; }
    if (error && !ready) showEmpty(error, 'retry', '重新读取');
    else if (!ready) showEmpty('正在读取文章…');
    else if (!articles.length) showEmpty('还没有文章。点击「写文章」开始第一篇草稿。');
    else if (category.value) showEmpty('当前筛选下没有「' + category.value + '」分类的文章。','reset','清除筛选');
    else if (q) showEmpty('没有符合“' + search.value.trim() + '”的文章标题。','clear','清除搜索');
    else showEmpty(filter === 'draft' ? '暂时没有草稿。' : '还没有已发布的文章。','all','查看全部文章');
  }

  for (const tab of tabs) tab.addEventListener('click', () => selectFilter(tab.dataset.filter));
  search.addEventListener('input', render);
  category.addEventListener('change', render);
  function clearFilters() {
    search.value = '';
    category.value = '';
    selectFilter('all');
    search.focus();
  }
  reset.addEventListener('click', clearFilters);
  rows.addEventListener('click', event => {
    const row = event.target.closest('tr[data-id]');
    if (row && snapshot.ready && !snapshot.busy) emit('studio:open-article',{id:row.dataset.id});
  });
  overview.querySelector('[data-mg-action=new]').addEventListener('click', () => emit('studio:new-article'));
  overview.querySelector('[data-mg-action=terms]').addEventListener('click', () => emit('studio:manage-terms'));
  emptyAction.addEventListener('click', () => {
    if (emptyIntent === 'retry') emit('studio:retry-library');
    else if (emptyIntent === 'clear') { search.value = ''; render(); search.focus(); }
    else if (emptyIntent === 'reset') clearFilters();
    else if (emptyIntent === 'all') { selectFilter('all'); tabs[0].focus(); }
  });
  document.addEventListener('studio:library', event => { snapshot = event.detail; render(); });
  document.addEventListener('studio:overview-notice', event => {
    notice.textContent = event.detail.message || '';
    notice.hidden = !notice.textContent;
  });
  render();
  emit('studio:request-library');
})();
`;
