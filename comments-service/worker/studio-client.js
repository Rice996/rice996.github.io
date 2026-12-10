export const studioClient = String.raw`
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const endpoint = '/api/studio', site = 'https://rice996.github.io';
  const kinds = { categories: '分类', tags: '标签' };
  const strings = ['title','description','body','date'];
  const library = { articles: [], categories: [], tags: [] };
  const publicationRequests = new Map();
  let recheckAuthorization = false;
  const panel = $('articles-panel'), management = panel.dataset.layout === 'manage';
  const lastArticleKey = 'jimmy-studio-last-article';
  let ready = false, booting = false, catalogError = '';
  let article = null, edited = 0, saved = 0, saving = null, timer, busy = false, conflict = false, failed = false;
  let uploadMode = '', uploadSelection, receipts = {}, receiptRequest = null, termBusy = false;
  function node(tag, text) {
    const e = document.createElement(tag); if (text != null) e.textContent = text; return e;
  }
  function notice(message = '') {
    $('notice').textContent = message;
    if (management && panel.dataset.pane === 'overview') {
      document.dispatchEvent(new CustomEvent('studio:overview-notice', {detail:{message}}));
    }
  }
  function articleURL(id = article.id) { return endpoint + '/articles/' + encodeURIComponent(id); }
  async function request(path, method = 'GET', data) {
    const options = { method, credentials:'same-origin', cache:'no-store' };
    if (data != null) {
      const file = data instanceof File;
      options.headers = { 'Content-Type': file ? data.type : 'application/json' };
      options.body = file ? data : JSON.stringify(data);
    }
    let response;
    try { response = await fetch(path, options); }
    catch { throw Error('网络连接中断，请保持页面打开，联网后重试。'); }
    if (response.status === 401 || response.status === 403) $('signin').hidden = false;
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      const err = Error(result?.error || '服务暂时无法响应（HTTP ' + response.status + '）。');
      err.status = response.status;
      throw err;
    }
    return result;
  }
  function setLock(value) {
    busy = value;
    $('fields').disabled = value;
    $('new').disabled = $('manage').disabled = value || !ready;
    $('publish').disabled = $('delete-article').disabled = value || !article;
    $('copy').disabled = $('discard').disabled = value;
    for (const button of $('posts').querySelectorAll('button')) button.disabled = value;
    for (const field of $('term-dialog').querySelectorAll('input, button')) field.disabled = value;
    emitCatalog(); updateSave();
  }
  async function exclusive(task, report = notice) {
    if (busy) return;
    if (termBusy) { report('正在添加分类或标签，请稍后再试。'); return; }
    setLock(true); notice();
    try { await task(); }
    catch (error) { report(error.message); }
    finally { setLock(false); }
  }
  function articleSummary(row, recentlySaved = false) {
    const idx = library.articles.findIndex(item => item.id === row.id);
    const summary = {
      id:row.id, title:row.title, date:row.date, revision:row.revision, publishedRevision:row.publishedRevision,
      description:typeof row.description === 'string' ? row.description : '', categories:categoryNames(row)
    };
    if (idx < 0) library.articles.unshift(summary);
    else if (recentlySaved && idx > 0) {
      library.articles.splice(idx,1);
      library.articles.unshift(summary);
    } else library.articles[idx] = summary;
  }
  function categoryNames(row) {
    return Array.isArray(row.categories) ? row.categories.filter(name=>typeof name === 'string') : [];
  }
  function liveReceipt(row) {
    const receipt = receipts[row.id];
    return row.publishedRevision > 0 && !receipt?.deleted && Number.isSafeInteger(receipt?.revision) && receipt.revision >= row.publishedRevision;
  }
  function statusOf(row) {
    if (!row.publishedRevision) return '草稿';
    if (row.revision > row.publishedRevision) return '有未发布修改';
    if (liveReceipt(row)) return '已上线';
    return '等待上线';
  }
  function emitCatalog() {
    const detail = {
      articles:library.articles.map(row=>({
        id:row.id,title:row.title,date:row.date,revision:row.revision,publishedRevision:row.publishedRevision,
        categories:categoryNames(row),description:typeof row.description === 'string' ? row.description : '',status:statusOf(row)
      })),
      categories:[...library.categories], tags:[...library.tags], ready, busy:busy || booting, error:catalogError
    };
    document.dispatchEvent(new CustomEvent('studio:library',{detail}));
  }
  function visibleRows() {
    const search = ($('library-search')?.value || '').normalize('NFKC').trim().toLocaleLowerCase('zh-CN');
    const filter = $('library-filter')?.value || 'all';
    return library.articles.filter(row => {
      const label = (row.title || '无标题草稿').normalize('NFKC').toLocaleLowerCase('zh-CN');
      if (search && !label.includes(search)) return false;
      if (filter === 'draft') return !row.publishedRevision;
      if (filter === 'published') return row.publishedRevision > 0;
      if (filter === 'dirty') return row.publishedRevision > 0 && row.revision > row.publishedRevision;
      return true;
    });
  }
  function libraryUI() {
    const items = document.createDocumentFragment();
    const rows = visibleRows();
    for (const row of rows) {
      const li = node('li'), button = node('button');
      button.title = row.title || '无标题草稿'; button.dataset.status = statusOf(row);
      button.append(node('span',button.title),node('small',button.dataset.status + (row.date ? '　' + row.date : '')));
      button.disabled = busy;
      if (row.id === article?.id) button.setAttribute('aria-current','true');
      button.addEventListener('click', () => chooseArticle(row.id));
      li.append(button); items.append(li);
    }
    $('posts').replaceChildren(items);
    const empty = $('library-empty');
    if (empty) {
      empty.hidden = !ready || rows.length > 0;
      empty.textContent = library.articles.length ? '没有匹配的文章。' : '还没有文章。';
    }
    emitCatalog();
  }
  function syncMessage(status) {
    switch (status) {
      case 'requested': return 'GitHub 已接受同步请求。';
      case 'queued': return '已进入同步队列。';
      case 'fallback': return library.sync?.configured
        ? '即时同步尚未确认，定时任务将继续检查。'
        : '等待定时同步，约每十分钟检查一次。';
      default: return library.sync?.configured
        ? '等待博客同步。'
        : '等待定时同步，约每十分钟检查一次。';
    }
  }
  function publicationMessage(verified) {
    const revision = article.publishedRevision || 0;
    const newerDraft = article.revision > revision || edited !== saved;
    if (!revision) return library.sync?.configured
      ? '草稿仅你可见。发布时将请求 GitHub 同步。'
      : '草稿仅你可见。发布后将由定时任务同步。';
    if (verified) return newerDraft ? '上次发布的版本已上线，当前修改仍是草稿。' : '这篇文章已上线。';
    if (newerDraft) return '当前修改仍是草稿。上次提交的版本尚未确认上线。';
    const last = publicationRequests.get(article.id);
    const status = last?.revision === revision ? last.status : null;
    return '已提交发布。' + syncMessage(status) + '等待上线确认。';
  }
  function publicationUI() {
    if (!article) return;
    const verified = liveReceipt(article);
    $('pub-state').textContent = publicationMessage(verified);
    $('live').hidden = !verified;
    if (verified) $('live').href = site + '/p/' + encodeURIComponent(article.id) + '/'; else $('live').removeAttribute('href');
  }
  async function refreshAuthorization() {
    if (!recheckAuthorization || document.hidden) return;
    recheckAuthorization = false;
    try {
      const {sync} = await request(endpoint);
      library.sync = {configured: sync?.configured === true};
      publicationUI();
    } catch { recheckAuthorization = true; }
  }
  async function checkReceipt() {
    if (receiptRequest) return receiptRequest;
    receiptRequest = (async () => {
      try {
        const response = await fetch(site + '/studio-receipts.json', {credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
        if (response.ok) {
          const data = await response.json();
          if (data.version === 1 && typeof data.publications === 'object' && data.publications) receipts = data.publications;
        }
      } catch {} finally { receiptRequest = null; }
      libraryUI(); publicationUI();
    })();
    return receiptRequest;
  }
  function updateSave() {
    $('conflict').hidden = !conflict;
    $('retry').hidden = !failed || conflict;
    $('retry').disabled = busy;
    if (!article) return;
    $('save').dataset.state = conflict || failed ? 'error' : saving ? 'saving' : edited !== saved ? 'dirty' : 'saved';
    $('save').textContent = conflict ? '草稿版本冲突' : failed ? '云端保存失败' : saving ? '正在保存…' : edited !== saved ? '有待保存的改动' : '草稿已保存到云端';
    if ($('editor-date')) {
      $('editor-date').textContent = $('date').value;
      $('editor-date').dateTime = $('date').value;
    }
    publicationUI();
  }
  function payload() {
    const out = {revision:article.revision,cover:article.cover || ''};
    for (const key of strings) out[key] = $(key).value;
    for (const key of Object.keys(kinds)) out[key] = [...article[key]];
    return out;
  }
  function count() { $('word-count').textContent = Array.from($('body').value.replace(/\s/g,'')).length + ' 字'; }
  function touch() {
    edited++; failed = false; clearTimeout(timer); count(); updateSave();
    if (!conflict) timer = setTimeout(() => save().catch(e => notice(e.message)),850);
  }
  async function save() {
    if (saving) return saving;
    if (!article || saved === edited) return;
    if (conflict) throw Error('请先处理草稿版本冲突。');
    const sent = payload(), version = edited, id = article.id;
    failed = false;
    saving = (async () => {
      let remote;
      try {
        try { remote = (await request(articleURL(id),'PUT',sent)).article; }
        catch (e) {
          if (e.status !== 409) throw e;
          remote = (await request(articleURL(id))).article;
          const same = Object.keys(sent).filter(k=>k !== 'revision').every(k=>JSON.stringify(remote[k]) === JSON.stringify(sent[k]));
          if (!same) { conflict = true; throw Error('另一处编辑已更新这篇文章。'); }
        }
        article.revision = remote.revision;
        article.publishedRevision = remote.publishedRevision;
        saved = version;
        articleSummary(remote,true); libraryUI();
        notice();
      } catch (e) { failed = true; throw e; }
      finally {
        saving = null; updateSave();
        if (!failed && !busy && edited !== saved) {
          clearTimeout(timer);
          timer = setTimeout(() => save().catch(e => notice(e.message)),850);
        }
      }
    })();
    updateSave();
    return saving;
  }
  async function flush() {
    clearTimeout(timer);
    if (saving) await saving;
    if (conflict) throw Error('请先处理草稿版本冲突。');
    while (article && saved !== edited) await save();
  }
  function assetURL(value) {
    if (!article || !value) return '';
    if (/^img-[0-9a-f]{32}\.(png|jpg|jpeg|gif|webp)$/i.test(value)) return articleURL() + '/images/' + encodeURIComponent(value);
    return '';
  }
  function coverUI() {
    $('remove-cover').hidden = $('cover-img').hidden = !article.cover;
    if (article.cover) $('cover-img').src = assetURL(article.cover); else $('cover-img').removeAttribute('src');
  }
  function mode(preview) {
    $('write').hidden = preview; $('preview').hidden = !preview;
    $('edit-mode').setAttribute('aria-pressed',String(!preview));
    $('preview-mode').setAttribute('aria-pressed',String(preview));
    if (preview) markdownPreview($('preview'),$('body').value,assetURL);
  }
  function collapseList() {
    document.querySelector('.shelf').classList.remove('expanded');
    $('toggle-list').setAttribute('aria-expanded','false'); $('toggle-list').textContent = '展开目录';
  }
  function lastArticle() {
    try { return sessionStorage.getItem(lastArticleKey); } catch { return null; }
  }
  function rememberArticle(id) {
    try { if (id) sessionStorage.setItem(lastArticleKey,id); } catch {}
  }
  function recordSelection(id) {
    const url = new URL(location.href);
    if (id) url.searchParams.set('article',id); else url.searchParams.delete('article');
    if (url.href !== location.href) history.replaceState(history.state,'',url.href);
    updateLayoutLink();
  }
  function updateLayoutLink() {
    const link = $('switch-layout');
    if (!link) return;
    const destination = new URL(link.href,location.href);
    destination.searchParams.delete('article');
    if (destination.searchParams.get('layout') === 'write') {
      const id = article?.id || lastArticle();
      if (library.articles.some(row=>row.id === id)) destination.searchParams.set('article',id);
    }
    destination.hash = location.hash;
    link.href = destination.href;
  }
  function focusMode(active) {
    const button = $('focus-mode');
    if (!button) return;
    panel.classList.toggle('is-focused',active);
    button.setAttribute('aria-pressed',String(active));
    button.setAttribute('aria-label',active ? '退出专注模式' : '进入专注模式');
    button.title = active ? '退出专注模式' : '进入专注模式';
  }
  function setPane(pane) {
    panel.dataset.pane = pane;
    if (pane === 'overview') focusMode(false);
  }
  function show(row) {
    article = row;
    setPane('editor'); rememberArticle(row.id); recordSelection(row.id);
    for (const key of Object.keys(kinds)) article[key] = row[key] || [];
    for (const key of strings) $(key).value = row[key] || '';
    clearTimeout(timer); saved = edited = 0; conflict = failed = false;
    $('intro').hidden = true; $('work').hidden = false;
    articleSummary(row); libraryUI(); showTerms(); coverUI(); count(); mode(false); updateSave(); collapseList();
  }
  async function open(id) { show((await request(articleURL(id))).article); }
  function chooseArticle(id) {
    if (!ready || booting || !library.articles.some(row => row.id === id)) return;
    if (id === article?.id && panel.dataset.pane === 'editor') { collapseList(); return; }
    exclusive(async () => {
      await flush(); await open(id);
      if (management) requestAnimationFrame(() => $('title').focus());
    });
  }
  async function create() { return (await request(endpoint + '/articles','POST',{})).article; }
  function clearEditor() {
    clearTimeout(timer);
    article = null;
    setPane(management ? 'overview' : 'editor'); recordSelection(null); focusMode(false);
    saved = edited = 0;
    conflict = failed = false;
    $('editor').reset();
    $('work').hidden = true;
    $('intro').hidden = false;
    $('intro-text').textContent = library.articles.length
      ? '从目录选择一篇文章继续写作。'
      : '点击「写文章」开始一篇新草稿。';
    $('live').removeAttribute('href');
    $('cover-img').removeAttribute('src');
    $('preview').replaceChildren();
    libraryUI();
    showTerms();
  }
  function deleteArticle() {
    if (busy || termBusy || !article) return;
    if (conflict) { notice('请先处理版本冲突，再删除文章。'); return; }
    const title = $('title').value.trim() || '无标题草稿';
    const confirmedPublication = article.publishedRevision;
    const effect = confirmedPublication
      ? '草稿会从写作室删除，公开文章会在博客下次同步后下线。'
      : '这篇私人草稿将从写作室删除。';
    if (!window.confirm('删除《' + title + '》？\n\n' + effect + '此操作无法撤销。')) return;
    exclusive(async () => {
      await flush();
      const id = article.id;
      let result;
      try {
        result = await request(articleURL(id), 'DELETE', {
          revision: article.revision,
          publishedRevision: confirmedPublication
        });
      } catch (error) {
        if (error.status === 409) { conflict = true; updateSave(); }
        throw error;
      }
      library.articles = library.articles.filter(row => row.id !== id);
      publicationRequests.delete(id);
      clearEditor();
      const done = result.wasPublished
        ? '《' + title + '》已从写作室删除。' + syncMessage(result.sync?.status) + '同步部署完成后，公开页面将下线。'
        : '已删除草稿《' + title + '》。';
      if (!management && library.articles.length) {
        try { await open(library.articles[0].id); }
        catch { notice(done + '请从目录打开下一篇文章。'); return; }
      }
      notice(done);
      requestAnimationFrame(() => (management ? $('studio-overview') : $('new'))?.focus());
    });
  }
  function deleteTerm(kind, name) {
    if (busy || termBusy) return;
    const label = kinds[kind] + '「' + name + '」';
    const report = message => { $('term-status').textContent = message; };
    if (conflict) { report('请先返回编辑页处理版本冲突，再删除' + kinds[kind] + '。'); return; }
    if (!window.confirm('删除' + label + '？\n\n所有文章都会移除这个' + kinds[kind] + '，文章正文会保留。公开页面将在博客同步后更新。')) return;
    exclusive(async () => {
      await flush();
      const id = article?.id;
      const result = await request(endpoint + '/terms', 'DELETE', {kind, name});
      for (const key of Object.keys(kinds)) library[key] = result[key];
      if (article) article[kind] = article[kind].filter(term => term !== name);
      showTerms();
      try {
        const catalog = await request(endpoint);
        Object.assign(library, catalog);
        if (id && catalog.articles.some(row => row.id === id)) await open(id);
        else clearEditor();
      } catch {
        libraryUI();
        report('已删除' + label + '。目录刷新失败，请重新打开写作室查看最新版本。');
        return;
      }
      report('已删除' + label + '。' + (result.sync ? '公开版本已提交更新。' + syncMessage(result.sync.status) : ''));
      requestAnimationFrame(() => $('close-terms').focus());
    }, report);
  }
  function termControls(kind, manager) {
    const group = document.createDocumentFragment();
    const title = node(manager ? 'h3':'span',kinds[kind]); group.append(title);
    const options = node(manager ? 'ul' : 'div'); options.className = manager ? 'managed-terms' : 'term-list';
    const names = Array.from(new Set([...library[kind],...(manager || !article ? [] : article[kind])]));
    if (!names.length) options.append(node(manager ? 'li' : 'small','暂无' + kinds[kind]));
    for (const name of names) {
      if (manager) {
        const row = node('li');
        const remove = node('button','删除');
        remove.type = 'button';
        remove.className = 'danger';
        remove.setAttribute('aria-label','删除' + kinds[kind] + '「' + name + '」');
        remove.addEventListener('click',() => deleteTerm(kind,name));
        row.append(node('span',name),remove);
        options.append(row);
        continue;
      }
      const label = node('label'), box = node('input'); box.type='checkbox'; box.checked=article[kind].includes(name);
      box.addEventListener('change',()=>{
        article[kind] = box.checked ? [...new Set([...article[kind],name])] : article[kind].filter(n=>n !== name);
        touch();
      });
      label.append(box,document.createTextNode(name)); options.append(label);
    }
    group.append(options);
    const form = node('div'); form.className = 'term-form';
    const input = node('input'); input.type='text'; input.maxLength=80; input.placeholder='新'+kinds[kind]+'名称'; input.setAttribute('aria-label',input.placeholder);
    const add = node('button','添加'); add.type='button';
    async function addTerm() {
      if (termBusy || busy || !input.value.trim()) return;
      const name = input.value.trim(), owner = article?.id; termBusy = true; add.disabled = true;
      try {
        const result = await request(endpoint+'/terms','POST',{kind,name});
        for (const key of Object.keys(kinds)) library[key]=result[key];
        if (!manager && article?.id === owner && !article[kind].includes(name)) {article[kind].push(name); touch();}
        input.value=''; notice(); $('term-status').textContent = '已添加'+kinds[kind]+'「'+name+'」。'; showTerms(); emitCatalog();
      } catch(e) { if (manager) $('term-status').textContent = e.message; else notice(e.message); }
      finally {termBusy=false; add.disabled=false;}
    }
    add.addEventListener('click',addTerm);
    input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();addTerm();}});
    form.append(input,add); group.append(form); return group;
  }
  function showTerms() {
    const all = document.createDocumentFragment();
    for (const kind of Object.keys(kinds)) {
      if (article) $(kind).replaceChildren(termControls(kind,false));
      const group=node('section');group.append(termControls(kind,true));all.append(group);
    }
    $('term-manager').replaceChildren(all);
  }
  function replaceBody(text,start,end,selectStart,selectEnd) {
    const body=$('body'); body.setRangeText(text,start,end,'end'); body.focus(); body.setSelectionRange(selectStart,selectEnd); touch();
  }
  function format(kind) {
    const body=$('body'), start=body.selectionStart,end=body.selectionEnd;
    const text=body.value.slice(start,end);
    if(kind==='bold') {
      const selected=text || '加粗文字'; replaceBody('**'+selected+'**',start,end,start+2,start+2+selected.length); return;
    }
    const prefix={heading:'## ',quote:'> ',list:'- '}[kind];
    const from=body.value.lastIndexOf('\n',start-1)+1;
    const selection=body.value.slice(from,end) || ({heading:'小标题',quote:'引用内容',list:'列表项'})[kind];
    const changed=selection.split('\n').map(line=>prefix+line).join('\n');
    replaceBody(changed,from,end,from+prefix.length,from+changed.length);
  }
  function chooseFile(which) {
    uploadMode=which;
    const body=$('body'); uploadSelection=[body.selectionStart,body.selectionEnd];
    $('file').value=''; $('file').click();
  }
  $('file').addEventListener('change',()=>{
    const file=$('file').files[0]; if(!file || !article) return;
    exclusive(async()=>{
      if(file.size>8*1024*1024 || !['image/png','image/jpeg','image/gif','image/webp'].includes(file.type)) throw Error('请选择不超过 8 MiB 的 PNG、JPEG、GIF 或 WebP 图片。');
      await flush(); $('save').textContent='正在上传图片…';
      const image=await request(articleURL()+'/images','POST',file);
      if(uploadMode==='cover'){article.cover=image.filename;coverUI();touch();}
      else {
        const [a,b]=uploadSelection;
        const alt=$('body').value.slice(a,b).replace(/[\[\]\n]/g,' ') || '图片说明';
        replaceBody('!['+alt+']('+image.filename+')',a,b,a+2,a+2+alt.length);
      }
      await flush();
    });
  });
  for(const button of document.querySelectorAll('[data-format]')){
    button.addEventListener('mousedown', e=>e.preventDefault());
    button.addEventListener('click',()=>format(button.dataset.format));
  }
  for(const key of strings) $(key).addEventListener('input',touch);
  $('editor').addEventListener('submit',e=>e.preventDefault());
  $('edit-mode').onclick=()=>mode(false); $('preview-mode').onclick=()=>mode(true);
  $('insert-img').onclick=()=>chooseFile('body'); $('cover').onclick=()=>chooseFile('cover');
  $('remove-cover').onclick=()=>{article.cover='';coverUI();touch();};
  $('new').onclick=()=>{if(ready && !booting) exclusive(async()=>{await flush();show(await create());requestAnimationFrame(()=>$('title').focus());});};
  $('delete-article').onclick=deleteArticle;
  $('publish').onclick=()=>exclusive(async()=>{
    if(!$('title').value.trim() || !$('body').value.trim()) throw Error('请先填写文章标题和正文，再发布。');
    await flush();
    if(article.publishedRevision===article.revision && liveReceipt(article)){publicationUI();return;}
    let result;
    try { result=await request(articleURL()+'/publish','POST',{revision:article.revision}); }
    catch(e) { if(e.status===409){conflict=true;updateSave();} throw e; }
    const row = result.article;
    const sync = result.sync;
    if (sync?.revision === row.publishedRevision && ['requested','queued','fallback'].includes(sync.status)) {
      publicationRequests.set(row.id, {revision:sync.revision, status:sync.status});
    } else {
      publicationRequests.delete(row.id);
    }
    show(row); checkReceipt();
  });
  $('retry').onclick=()=>exclusive(flush);
  $('copy').onclick=()=>exclusive(async()=>{
    const snapshot=payload(), original=articleURL(), fresh=await create();
    const filenames=new Set(snapshot.body.match(/img-[0-9a-f]{32}\.(?:png|jpg|gif|webp)\b/g) || []);
    if(snapshot.cover) filenames.add(snapshot.cover);
    for(const name of filenames){
      const source=await fetch(original+'/images/'+encodeURIComponent(name),{credentials:'same-origin',cache:'no-store'});
      if(source.status===404 && name!==snapshot.cover) continue;
      if(!source.ok) throw Error('复制图片失败，当前草稿仍然保留。请稍后重试。');
      const blob=await source.blob();
      const file=new File([blob],name,{type:blob.type});
      const image=await request(articleURL(fresh.id)+'/images','POST',file);
      snapshot.body=snapshot.body.replaceAll(name,image.filename);
      if(snapshot.cover===name) snapshot.cover=image.filename;
    }
    const result=await request(articleURL(fresh.id),'PUT',{...snapshot, revision:fresh.revision});
    show(result.article);notice('当前内容已另存为一篇新草稿。');
  });
  $('discard').onclick=()=>exclusive(async()=>{
    if(confirm('载入云端版本后，本页尚未保存的修改会丢失。继续吗？')) await open(article.id);
  });
  $('toggle-list').onclick=()=>{
    const expanded=document.querySelector('.shelf').classList.toggle('expanded');
    $('toggle-list').setAttribute('aria-expanded',String(expanded));$('toggle-list').textContent=expanded?'收起目录':'展开目录';
  };
  $('manage').onclick=()=>{$('term-status').textContent='';showTerms();$('term-dialog').showModal();};
  $('close-terms').onclick=()=>$('term-dialog').close();
  $('library-search')?.addEventListener('input',libraryUI);
  $('library-filter')?.addEventListener('change',libraryUI);
  $('focus-mode')?.addEventListener('click',()=>{
    focusMode(!panel.classList.contains('is-focused'));
  });
  $('return-overview')?.addEventListener('click',()=>exclusive(async()=>{
    await flush();
    Object.assign(library,await request(endpoint));
    clearEditor();
    requestAnimationFrame(()=>$('studio-overview')?.focus());
  }));
  document.addEventListener('studio:open-article',e=>chooseArticle(e.detail?.id));
  document.addEventListener('studio:new-article',()=>{if(ready&&!booting)$('new').click();});
  document.addEventListener('studio:manage-terms',()=>{if(ready&&!booting&&!busy)$('manage').click();});
  document.addEventListener('studio:request-library',emitCatalog);
  document.addEventListener('studio:retry-library',()=>{if(catalogError&&!booting&&!busy)boot();});
  window.addEventListener('hashchange',updateLayoutLink);
  $('github-config')?.addEventListener('click',()=>{recheckAuthorization = true;});
  window.addEventListener('focus',refreshAuthorization);
  updateLayoutLink();
  $('switch-layout')?.addEventListener('click',event=>{
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    exclusive(async()=>{
      await flush();
      updateLayoutLink();
      location.assign($('switch-layout').href);
    },message=>{
      if (article && panel.hidden) location.hash='#articles';
      notice(message);
    });
  });
  document.addEventListener('keydown',e=>{
    if(!$('articles-panel').hidden && (e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();exclusive(flush);}
    if(e.key==='Escape' && !$('term-dialog').open && panel.classList.contains('is-focused')) focusMode(false);
  });
  window.addEventListener('beforeunload',e=>{if(saved!==edited || saving || termBusy){e.preventDefault();e.returnValue='';}});
  window.addEventListener('online',()=>{if(failed&&!conflict&&!busy)exclusive(flush);checkReceipt();});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden && !busy && article && edited!==saved && !conflict)flush().catch(e=>notice(e.message));
    if(!document.hidden){checkReceipt();refreshAuthorization();}
  });
  setInterval(()=>{if(!document.hidden && library.articles.some(row=>row.publishedRevision && !liveReceipt(row)))checkReceipt();},60000);
  async function boot() {
    if (booting || busy || termBusy) return;
    booting=true; catalogError=''; setLock(true);
    $('boot-retry').hidden=true; notice();
    try {
      await flush();
      Object.assign(library,await request(endpoint));libraryUI();showTerms();
      ready=true;
      const requested=new URL(location.href).searchParams.get('article');
      const selected=library.articles.find(row=>row.id===requested);
      const next=selected || (!management && (library.articles.find(row=>row.id===lastArticle()) || library.articles[0]));
      if(next) await open(next.id);
      else clearEditor();
      updateLayoutLink();
      checkReceipt();
    } catch(e) {
      catalogError=e.message;notice(e.message);$('boot-retry').hidden=false;$('intro-text').textContent='暂时无法打开写作室。';
    } finally {
      booting=false; setLock(false); libraryUI();
    }
  }
  $('boot-retry').onclick=boot;
  $('signin').onclick=()=>location.reload();
  document.addEventListener('studio:open-articles', boot, {once:true});
  const logout = $('studio-logout');
  logout?.addEventListener('submit', event => {
    event.preventDefault();
    exclusive(async () => { await flush(); logout.submit(); }, message => {
      notice(message);
      location.hash = '#articles';
    });
  });
})();
`;
