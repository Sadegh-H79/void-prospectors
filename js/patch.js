// Void Prospectors: put new markup on the page by changing only what differs.
// The UI builds every screen as HTML strings. Replacing innerHTML on each tap
// made the browser rebuild, lay out and repaint the whole table, so these
// compare the new markup with what is there and touch only the changed nodes.

const last = new WeakMap(); // element -> the markup it shows now

// Set innerHTML only when the markup changed. Returns true if it did.
export function setHtml(el, html) {
  if (last.get(el) === html) return false;
  last.set(el, html);
  el.innerHTML = html;
  return true;
}

// Show `parts` as the children of el. A part is the markup of exactly one
// element, or box(open tag, parts) for an element with parts of its own. Only
// the parts that changed are parsed and compared with the page.
export const box = (open, parts) => ({ open, parts });
const markup = p => (typeof p === 'string' ? p : `${p.open}${p.parts.map(markup).join('')}</${p.open.match(/\w+/)[0]}>`);

export function patch(el, parts) {
  const old = last.get(el);
  if (!old || old.length !== parts.length || parts.some((p, i) => p.open !== old[i].open)) {
    el.innerHTML = parts.map(markup).join('');
    remember(el, parts);
    return;
  }
  last.set(el, parts);
  const kids = [...el.children];
  parts.forEach((p, i) => {
    if (p.parts) patch(kids[i], p.parts);
    else if (p !== old[i]) one(kids[i], parse(p));
  });
}

function remember(el, parts) {
  last.set(el, parts);
  parts.forEach((p, i) => { if (p.parts) remember(el.children[i], p.parts); });
}

// Like patch, for a list that grows at the end and drops old lines at the start.
export function patchLog(el, lines) {
  const old = last.get(el) || [];
  let drop = 0;
  while (drop < old.length && !old.slice(drop).every((l, i) => l === lines[i])) drop++;
  if (drop === 0 && old.length === lines.length && old.length) return false;
  last.set(el, lines);
  if (drop === old.length) { el.innerHTML = lines.join(''); return true; }
  while (drop-- > 0) el.firstElementChild.remove();
  el.insertAdjacentHTML('beforeend', lines.slice(el.children.length).join(''));
  return true;
}

function parse(html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  return t.content.firstElementChild;
}

// Nodes that stand for different things are swapped, not turned into each other:
// another card, another charter, or an element of another kind.
const ID_ATTRS = ['data-id', 'data-ch', 'data-act'];
function sameThing(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return false;
  return a.nodeType !== 1 || ID_ATTRS.every(k => a.getAttribute(k) === b.getAttribute(k));
}

function one(a, b) {
  if (!sameThing(a, b)) a.replaceWith(b);
  else if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; }
  else if (!a.isEqualNode(b)) {
    for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
    for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
    let x = a.firstChild, y = b.firstChild;
    while (y) {
      const nextY = y.nextSibling;
      if (!x) a.appendChild(y);
      else { const nextX = x.nextSibling; one(x, y); x = nextX; }
      y = nextY;
    }
    while (x) { const nextX = x.nextSibling; x.remove(); x = nextX; }
  }
}
