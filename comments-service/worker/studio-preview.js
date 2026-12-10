export const previewScript = String.raw`
function markdownPreview(root, source, assetURL) {
  const el = (tag, text) => { const n = document.createElement(tag); if (text != null) n.textContent = text; return n; };
  function inline(parent, line) {
    const tokens = /(!?)\[([^\]\n]*)\]\(([^()\s]+)\)|\*\*(.+?)\*\*|\x60([^\x60]+)\x60/g;
    let at = 0;
    for (const match of line.matchAll(tokens)) {
      parent.append(line.slice(at, match.index));
      if (match[4]) parent.append(el('strong', match[4]));
      else if (match[5]) parent.append(el('code', match[5]));
      else if (match[1]) {
        const url = assetURL(match[3]);
        if (url) {const image = el('img'); image.src = url; image.alt = match[2]; image.loading = 'lazy'; parent.append(image);}
        else parent.append(match[2] || '图片');
      } else {
        let url;
        try { const parsed = new URL(match[3], 'https://rice996.github.io/'); if (['https:', 'http:', 'mailto:'].includes(parsed.protocol)) url = parsed.href; } catch {}
        const link = el(url ? 'a' : 'span', match[2]);
        if (url) {link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';}
        parent.append(link);
      }
      at = match.index + match[0].length;
    }
    parent.append(line.slice(at));
  }
  const content = document.createDocumentFragment();
  let paragraph = [], list = null, fence = null;
  function flush() {
    if (paragraph.length) {const p = el('p'); inline(p, paragraph.join('\n')); content.append(p); paragraph = [];}
    list = null;
  }
  for (const line of source.split(/\r?\n/)) {
    if (/^\s*\x60{3}/.test(line)) {
      flush();
      if (fence) {const pre = el('pre'); pre.append(el('code', fence.join('\n'))); content.append(pre); fence = null;}
      else fence = [];
      continue;
    }
    if (fence) {fence.push(line); continue;}
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const item = /^\s*([-*+]|\d+\.)\s+(.*)$/.exec(line);
    if (heading) {flush(); const h = el('h' + heading[1].length); inline(h, heading[2]); content.append(h);}
    else if (item) {
      const tag = /\d/.test(item[1]) ? 'ol' : 'ul';
      if (!list || list.localName !== tag) {flush(); list = el(tag); content.append(list);}
      const li = el('li'); inline(li, item[2]); list.append(li);
    } else if (/^>\s?/.test(line)) {flush(); const q = el('blockquote'); inline(q, line.replace(/^>\s?/, '')); content.append(q);}
    else if (!line.trim()) flush();
    else {list = null; paragraph.push(line);}
  }
  if (fence) {const pre = el('pre'); pre.append(el('code', fence.join('\n'))); content.append(pre);}
  flush();
  if (!source.trim()) content.append(el('p', '写下正文后，可以在这里预览。'));
  root.replaceChildren(content);
}
`;
