// Void Prospectors: short animations for game actions (taking crystals,
// reserving, building, and new cards dealt onto the board).
//
// The UI re-renders from state, so animations work in three steps: take a
// snapshot of where the board cards are before a render, render, then fly
// temporary copies between the old and new positions. Only transform and
// opacity are animated, so the browser can run them on the GPU, and nothing
// runs while no action is happening.

const DUR = 480;
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
let lastKey;

export function snapshot() {
  const cards = new Map();
  document.querySelectorAll('#board .slots .card[data-id], #dock .myres .card[data-id]').forEach(el => {
    cards.set(el.dataset.id, { rect: el.getBoundingClientRect(), html: el.outerHTML });
  });
  const slots = [...document.querySelectorAll('#board .slots')].map(s => [...s.children].map(c => c.dataset.id ?? null));
  return { cards, slots };
}

// Call after every game render. Animates only when the last action is new.
export function play(app, snap) {
  const v = app.view;
  const a = v?.lastAction;
  const key = a ? `${a.seq}|${JSON.stringify(a)}` : null;
  if (lastKey === undefined || !a || key === lastKey || !snap) { lastKey = key; return; }
  lastKey = key;
  if (reduced() || !Element.prototype.animate) return;

  const mine = a.pi === app.seat && document.querySelector('#dock .mytokens');
  const tokenTarget = c => (mine ? document.querySelector(`#dock .mytokens .tk-${c}`) : playerBox(a.pi));
  const bankToken = c => document.querySelector(`#board .bank .tk-${c}`);

  if (a.type === 'take') {
    a.colors.forEach((c, i) => flyToken(bankToken(c), tokenTarget(c), i * 90));
  } else if (a.type === 'reserve' || a.type === 'buy') {
    const from = a.cardId != null ? snap.cards.get(String(a.cardId)) : null;
    const deck = document.querySelector(`#board .tier-${a.tier} .card.back`);
    let to = playerBox(a.pi);
    if (mine) {
      to = a.type === 'reserve'
        ? [...document.querySelectorAll('#dock .myres .card')].pop() || document.querySelector('#dock .myres')
        : document.querySelector('#dock .myscore');
    }
    if (from) flyCard(from.html, from.rect, to, a.type === 'reserve' && mine);
    else if (a.type === 'reserve' && deck) flyCard(deck.outerHTML, deck.getBoundingClientRect(), to, mine);
    if (a.type === 'reserve' && a.star !== false) flyToken(bankToken('stardust'), tokenTarget('stardust'), 160);
    dealIn(snap);
  } else if (a.type === 'drift') {
    // Orbital Drift: the card goes back to its deck and a new one is dealt.
    const from = snap.cards.get(String(a.cardId));
    if (from) flyCard(from.html, from.rect, document.querySelector(`#board .tier-${a.tier} .card.back`));
    dealIn(snap);
  }
}

function playerBox(pi) {
  return document.querySelectorAll('#players .pl')[pi] || null;
}

// Keep the end point on screen: on phones the player panels can be scrolled away.
function centerOf(el) {
  const r = el.getBoundingClientRect();
  const x = Math.min(Math.max(r.left + r.width / 2, 20), innerWidth - 20);
  const y = Math.min(Math.max(r.top + r.height / 2, 30), innerHeight - 30);
  return { x, y, r };
}

function flyer(html, rect) {
  const f = document.createElement('div');
  f.className = 'flyer';
  f.innerHTML = html;
  Object.assign(f.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  f.style.setProperty('--cw', `${rect.width}px`);
  document.body.appendChild(f);
  return f;
}

function flyToken(src, dest, delay) {
  if (!src || !dest) return;
  const g = src.querySelector('.gem');
  const r = (g || src).getBoundingClientRect();
  const f = flyer(g ? g.outerHTML : '', r);
  const end = centerOf(dest);
  const dx = end.x - (r.left + r.width / 2), dy = end.y - (r.top + r.height / 2);
  f.animate([
    { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 40}px) scale(1.15)`, opacity: 1, offset: 0.5 },
    { transform: `translate(${dx}px, ${dy}px) scale(.7)`, opacity: 0.6 },
  ], { duration: DUR, delay, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'backwards' }).finished.then(() => f.remove(), () => f.remove());
  bump(dest, delay + DUR - 60);
}

function flyCard(html, rect, dest, revealDest) {
  if (!dest) return;
  const f = flyer(html, rect);
  const end = centerOf(dest);
  const dx = end.x - (rect.left + rect.width / 2), dy = end.y - (rect.top + rect.height / 2);
  const s = Math.max(0.35, Math.min(1, end.r.width / rect.width));
  f.animate([
    { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    { transform: `translate(0, -10px) scale(1.06)`, opacity: 1, offset: 0.2 },
    { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0.5 },
  ], { duration: DUR + 80, easing: 'cubic-bezier(.4, 0, .2, 1)' }).finished.then(() => f.remove(), () => f.remove());
  if (revealDest) dest.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: DUR, fill: 'backwards' });
  else bump(dest, DUR);
}

function bump(el, delay) {
  el?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 260, delay });
}

// A new card that replaced a taken one slides in from its deck.
function dealIn(snap) {
  document.querySelectorAll('#board .slots').forEach((s, t) => {
    [...s.children].forEach((el, i) => {
      const id = el.dataset.id;
      if (!id || snap.slots[t]?.[i] === id) return;
      const deck = s.parentElement.querySelector('.card.back');
      if (!deck) return;
      const d = deck.getBoundingClientRect(), r = el.getBoundingClientRect();
      el.animate([
        { transform: `translate(${d.left - r.left}px, ${d.top - r.top}px) rotateY(90deg)`, opacity: 0.4 },
        { transform: `translate(${(d.left - r.left) * 0.4}px, ${(d.top - r.top) * 0.4}px) rotateY(60deg)`, opacity: 1, offset: 0.4 },
        { transform: 'none', opacity: 1 },
      ], { duration: 420, delay: 220, easing: 'cubic-bezier(.3, 0, .2, 1)', fill: 'backwards' });
    });
  });
}
