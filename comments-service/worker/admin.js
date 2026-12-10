export const commentsPanelHTML = String.raw`
  <section id="comments-panel" aria-labelledby="comments-heading" hidden>
    <header class="comments-head"><h1 id="comments-heading">评论管理</h1><button id="comments-refresh" type="button">刷新评论</button></header>
    <p>读者提交后，评论会立即显示在对应文章下。你可以在这里回复或删除评论。</p>
    <p id="comments-status" role="status"></p>
    <button id="comments-signin" type="button" class="text" hidden>重新登录后台</button>
    <div id="comments-lists" aria-busy="true"></div>
  </section>`;

export const commentsClient = String.raw`
(() => {
    'use strict';
    const blogOrigin = 'https://rice996.github.io';
    const status = document.getElementById('comments-status');
    const lists = document.getElementById('comments-lists');
    const reload = document.getElementById('comments-refresh');
    const signin = document.getElementById('comments-signin');
    const drafts = new Map();
    const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
    let busy = false;
    let stale = false;

    function element(tag, text, className) {
      const node = document.createElement(tag);
      if (text !== undefined) node.textContent = text;
      if (className) node.className = className;
      return node;
    }

    function button(label, onClick) {
      const node = element('button', label);
      node.type = 'button';
      node.addEventListener('click', onClick);
      return node;
    }

    function setBusy(value) {
      busy = value;
      reload.disabled = value;
      lists.setAttribute('aria-busy', String(value));
      for (const field of lists.querySelectorAll('button, textarea')) {
        field.disabled = value || stale;
      }
    }

    async function request(path, options = {}) {
      const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...options });
      if (response.status === 401 || response.status === 403) signin.hidden = false;
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || '请求失败（HTTP ' + response.status + '）');
      if (!data) throw new Error('收到的响应无法读取。');
      return data;
    }

    function articleLink(path) {
      if (path === '/guestbook/') return document.createTextNode('旧留言板');
      try {
        const url = new URL(path, blogOrigin);
        if (url.origin === blogOrigin && !url.username && !url.password) {
          const link = element('a', path);
          link.href = url.href;
          link.target = '_blank';
          link.rel = 'noopener';
          return link;
        }
      } catch {}
      return document.createTextNode(path);
    }

    function replyEditor(comment) {
      const details = element('details');
      details.open = drafts.has(comment.id);
      const form = element('form');
      const label = element('label', '以 Jimmy 的身份公开回复');
      const input = element('textarea');
      input.id = 'reply-' + comment.id;
      label.htmlFor = input.id;
      input.required = true;
      input.maxLength = 2000;
      input.value = drafts.get(comment.id) || '';
      input.addEventListener('input', () => {
        drafts.set(comment.id, input.value);
        input.setCustomValidity('');
      });
      const submit = element('button', '发布回复');
      submit.type = 'submit';
      form.addEventListener('submit', event => {
        event.preventDefault();
        const body = input.value.trim();
        if (!body) {
          input.setCustomValidity('请输入回复内容。');
          input.reportValidity();
          return;
        }
        moderate(comment.id, 'reply', body);
      });
      form.append(label, input, submit);
      details.append(element('summary', '回复'), form);
      return details;
    }

    function commentCard(comment, parents) {
      const card = element('article');
      card.id = 'comment-' + comment.id;
      const heading = element('h3', comment.nickname + (comment.is_owner ? '（站主）' : ''));
      const meta = element('p', undefined, 'meta');
      const date = new Date(comment.created_at);
      const time = element('time', Number.isNaN(date.getTime()) ? comment.created_at : dateFormat.format(date));
      time.dateTime = comment.created_at;
      meta.append(time, ' · ', articleLink(comment.path));
      if (comment.parent_id != null && parents.has(comment.parent_id)) {
        const parent = parents.get(comment.parent_id);
        const link = element('a', '查看 ' + parent.nickname + ' 的原评论');
        link.href = '#comment-' + parent.id;
        meta.append(' · ', link);
      }
      const actions = element('div', undefined, 'actions');
      const pending = comment.status === 'pending';
      if (pending) actions.append(button('通过并公开', () => moderate(comment.id, 'approve')));
      actions.append(button(pending ? '拒绝并删除' : '删除', () => {
        if (window.confirm('删除这条评论及其所有回复？删除后无法恢复。')) moderate(comment.id, 'delete');
      }));
      card.append(heading, meta, element('p', comment.body, 'body'), actions);
      if (!pending && !comment.is_owner) card.append(replyEditor(comment));
      return card;
    }

    function render(comments) {
      const parents = new Map(comments.map(comment => [comment.id, comment]));
      const content = document.createDocumentFragment();
      for (const [state, title] of [
        ['approved', '已公开评论'],
        ['pending', '历史待审核评论']
      ]) {
        const group = comments.filter(comment => comment.status === state);
        if (state === 'pending' && !group.length) continue;
        const section = element('section');
        section.append(element('h2', title + '（' + group.length + '）'));
        if (group.length === 0) section.append(element('p', '还没有公开评论。'));
        for (const comment of group) section.append(commentCard(comment, parents));
        content.append(section);
      }
      for (const id of drafts.keys()) if (!parents.has(id)) drafts.delete(id);
      lists.replaceChildren(content);
    }

    async function load() {
      const data = await request('/api/admin');
      if (!Array.isArray(data.comments)) throw new Error('无法读取评论列表。');
      render(data.comments);
      stale = false;
      signin.hidden = true;
    }

    async function refresh() {
      if (busy) return;
      setBusy(true);
      status.textContent = '正在加载评论…';
      try {
        await load();
        status.textContent = '评论列表已更新。';
      } catch (error) {
        status.textContent = '加载失败。' + error.message;
      } finally {
        setBusy(false);
      }
    }

    async function moderate(id, action, body) {
      if (busy || stale) return;
      setBusy(true);
      status.textContent = '正在保存…';
      try {
        const data = await request('/api/moderate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, action, body })
        });
        if (data.ok !== true) throw new Error('服务未确认保存结果。');
        stale = true;
        if (action === 'reply') drafts.delete(id);
        await load();
        status.textContent = { approve: '评论已公开。', delete: '评论已删除。', reply: '回复已发布。' }[action];
      } catch (error) {
        status.textContent = (stale ? '操作已保存，请刷新评论。' : '操作未获确认，请刷新核对。') + error.message;
      } finally {
        setBusy(false);
      }
    }

    reload.addEventListener('click', refresh);
    window.addEventListener('beforeunload', event => {
      if ([...drafts.values()].some(body => body.trim())) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
    signin.addEventListener('click', () => location.reload());
    document.addEventListener('studio:open-comments', async () => {
      await refresh();
      if (/^#comment-[0-9]+$/.test(location.hash)) {
        document.getElementById(location.hash.slice(1))?.scrollIntoView();
      }
    }, {once:true});
})();`;
