export const studioClient = String.raw`
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const endpoint = '/api/studio', site = 'https://rice996.github.io';
  const kinds = { categories: '分类', tags: '标签' };
  const strings = ['title','description','body','date'];
  const library = { articles: [], categories: [], tags: [] };
  let article = null, edited = 0, saved = 0, saving = null, timer, busy = false, conflict = false, failed = false;
  let uploadMode = '', uploadSelection, receipts = {}, receiptRequest = null, termBusy = false;
  function node(tag, text) {
    const e = document.createElement(tag); if (text != null) e.textContent = text; return e;
  }
  function notice(message = '') { $('notice').textContent = message; }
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
    $('new').disabled = $('manage').disabled = $('publish').disabled = $('delete-article').disabled = value;
    $('copy').disabled = $('discard').disabled = value;
    for (const button of $('posts').querySelectorAll('button')) button.disabled = value;
    for (const field of $('term-dialog').querySelectorAll('input, button')) field.disabled = value;
    updateSave();
  }
  async function exclusive(task, report = notice) {
    if (busy) return;
    if (termBusy) { report('正在添加分类或标签，请稍后再试。'); return; }
    setLock(true); notice();
    try { await task(); }
    catch (error) { report(error.message); }
    finally { setLock(false); }
  }
  function articleSummary(row) {
    const idx = library.articles.findIndex(item => item.id === row.id);
    const summary = {id:row.id, title:row.title, date:row.date, revision:row.revision, publishedRevision:row.publishedRevision};
    if (idx >= 0) library.articles[idx] = summary; else library.articles.unshift(summary);
  }
  function statusOf(row) {
    if (!row.publishedRevision) return '草稿';
    if (row.revision > row.publishedRevision) return '有未发布修改';
    if ((receipts[row.id]?.revision || 0) >= row.publishedRevision) return '已上线';
    return '等待上线';
  }
  function libraryUI() {
    const items = document.createDocumentFragment();
    for (const row of library.articles) {
      const li = node('li'), button = node('button');
      button.append(node('span',row.title || '无标题草稿'),node('small',statusOf(row) + (row.date ? '　' + row.date : '')));
      button.disabled = busy;
      if (row.id === article?.id) button.setAttribute('aria-current','true');
      button.addEventListener('click', () => { if (row.id !== article?.id) exclusive(async () => {await flush(); await open(row.id);}); });
      li.append(button); items.append(li);
    }
    $('posts').replaceChildren(items);
  }
  function publicationUI() {
    if (!article) return;
    const rev = article.publishedRevision || 0;
    const verified = rev > 0 && (receipts[article.id]?.revision || 0) >= rev;
    $('pub-state').textContent = rev === 0 ? '草稿仅你可见。' : verified
      ? (article.revision > rev || edited !== saved ? '上次发布的版本已上线，当前修改仍是草稿。' : '这篇文章已上线。')
      : '已提交发布，正在等待博客同步。通常约十分钟开始同步，部署可能需要更久。';
    $('live').hidden = !verified;
    if (verified) $('live').href = site + '/p/' + encodeURIComponent(article.id) + '/'; else $('live').removeAttribute('href');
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
    $('save').textContent = conflict ? '草稿版本冲突' : failed ? '云端保存失败' : saving ? '正在保存…' : edited !== saved ? '有待保存的改动' : '草稿已保存到云端';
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
        articleSummary(remote); libraryUI();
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
  function show(row) {
    article = row;
    for (const key of Object.keys(kinds)) article[key] = row[key] || [];
    for (const key of strings) $(key).value = row[key] || '';
    clearTimeout(timer); saved = edited = 0; conflict = failed = false;
    $('intro').hidden = true; $('work').hidden = false;
    articleSummary(row); libraryUI(); showTerms(); coverUI(); count(); mode(false); updateSave(); collapseList();
  }
  async function open(id) { show((await request(articleURL(id))).article); }
  async function create() { return (await request(endpoint + '/articles','POST',{})).article; }
  function clearEditor() {
    clearTimeout(timer);
    article = null;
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
      clearEditor();
      const done = result.wasPublished
        ? '《' + title + '》已从写作室删除，公开页面将在博客同步后下线。'
        : '已删除草稿《' + title + '》。';
      if (library.articles.length) {
        try { await open(library.articles[0].id); }
        catch { notice(done + '请从目录打开下一篇文章。'); return; }
      }
      notice(done);
      requestAnimationFrame(() => $('new').focus());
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
      report('已删除' + label + '。');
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
        input.value=''; notice(); $('term-status').textContent = '已添加'+kinds[kind]+'「'+name+'」。'; showTerms();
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
  $('new').onclick=()=>exclusive(async()=>{await flush();show(await create());requestAnimationFrame(()=>$('title').focus());});
  $('delete-article').onclick=deleteArticle;
  $('publish').onclick=()=>exclusive(async()=>{
    if(!$('title').value.trim() || !$('body').value.trim()) throw Error('请先填写文章标题和正文，再发布。');
    await flush();
    if(article.publishedRevision===article.revision){publicationUI();return;}
    let result;
    try { result=await request(articleURL()+'/publish','POST',{revision:article.revision}); }
    catch(e) { if(e.status===409){conflict=true;updateSave();} throw e; }
    show(result.article); checkReceipt();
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
  document.addEventListener('keydown',e=>{
    if(!$('articles-panel').hidden && (e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();exclusive(flush);}
  });
  window.addEventListener('beforeunload',e=>{if(saved!==edited || saving || termBusy){e.preventDefault();e.returnValue='';}});
  window.addEventListener('online',()=>{if(failed&&!conflict&&!busy)exclusive(flush);checkReceipt();});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden && !busy && article && edited!==saved && !conflict)flush().catch(e=>notice(e.message));
    if(!document.hidden)checkReceipt();
  });
  setInterval(()=>{if(!document.hidden && article?.publishedRevision && statusOf(article)!=='已上线')checkReceipt();},60000);
  async function boot() {
    $('boot-retry').hidden=true; notice();
    try {
      Object.assign(library,await request(endpoint));libraryUI();showTerms();
      if(library.articles.length) await open(library.articles[0].id);
      else $('intro-text').textContent='点击「写文章」开始第一篇草稿。';
      $('new').disabled=$('manage').disabled=false;
      checkReceipt();
    } catch(e) {notice(e.message);$('boot-retry').hidden=false;$('intro-text').textContent='暂时无法打开写作室。';}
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
