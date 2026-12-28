// Void Prospectors: put new markup on the page by changing only what differs.
// The UI builds every screen as an HTML string. Replacing innerHTML on each tap
// made the browser rebuild, lay out and repaint the whole table, so patch()
// compares the new markup with what is there and touches only the changed nodes.

const last = new WeakMap(); // element -> the markup it shows now

// Set innerHTML only when the markup changed. Returns true if it did.
export function setHtml(el, html) {
  if (last.get(el) === html) return false;
  last.set(el, html);
  el.innerHTML = html;
  return true;
}

// Like setHtml, but keeps every node that is still right.
export function patch(el, html) {
  if (last.get(el) === html) return false;
  const first = !last.has(el);
  last.set(el, html);
  if (first) { el.innerHTML = html; return true; }
  const next = document.createElement('template');
  next.innerHTML = html;
  children(el, next.content);
  return true;
}

// Nodes that stand for different things are swapped, not turned into each other:
// another card, another charter, or an element of another kind.
const ID_ATTRS = ['data-id', 'data-ch', 'data-act'];
function sameThing(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return false;
  return a.nodeType !== 1 || ID_ATTRS.every(k => a.getAttribute(k) === b.getAttribute(k));
}

function children(from, to) {
  let a = from.firstChild, b = to.firstChild;
  while (b) {
    const nextB = b.nextSibling;
    if (!a) from.appendChild(b);
    else {
      const nextA = a.nextSibling;
      if (!sameThing(a, b)) from.replaceChild(b, a);
      else if (a.nodeType === 1) { if (!a.isEqualNode(b)) node(a, b); }
      else if (a.data !== b.data) a.data = b.data;
      a = nextA;
    }
    b = nextB;
  }
  while (a) { const nextA = a.nextSibling; a.remove(); a = nextA; }
}

function node(a, b) {
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  children(a, b);
}
