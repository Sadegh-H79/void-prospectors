// Void Prospectors: short animations for game actions (taking crystals,
// reserving, building, and new cards dealt onto the board).
//
// The UI re-renders from state, so animations work in three steps: take a
// snapshot of where the board cards are before a render, render, then fly
// temporary copies between the old and new positions. Only transform and
// opacity are animated, so the browser can run them on the GPU, and nothing
// runs while no action is happening.

const DUR = 480;
const SPLASH = 2200; // how long a new event stays large, in ms
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
let lastKey;

const actionKey = a => (a ? `${a.seq}|${JSON.stringify(a)}` : null);

// Measuring the table costs time, so do it only when play() will animate, and
// only for the card that is about to leave the board.
export function snapshot(v) {
  const a = v?.lastAction;
  if (!a || lastKey === undefined || actionKey(a) === lastKey || reduced()) return null;
  const el = a.cardId == null ? null : document.querySelector(`#board .slots .card[data-id="${a.cardId}"], #dock .myres .card[data-id="${a.cardId}"]`);
  return {
    card: el && { rect: el.getBoundingClientRect(), html: el.outerHTML },
    slots: [...document.querySelectorAll('#board .slots')].map(s => [...s.children].map(c => c.dataset.id ?? null)),
  };
}

// Call after every new view. Animates only when the last action is new. All
// measuring comes first and all changes to the page after it: mixing the two
// makes the browser lay out the table again for every flying piece.
export function play(app, snap) {
  const v = app.view;
  const a = v?.lastAction;
  const key = actionKey(a);
  if (lastKey === undefined || !a || key === lastKey || !snap) { lastKey = key; return; }
  lastKey = key;
  if (reduced() || !Element.prototype.animate) return;

  const mine = a.pi === app.seat && document.querySelector('#dock .mytokens');
  const tokenTarget = c => (mine ? document.querySelector(`#dock .mytokens .tk-${c}`) : playerBox(a.pi));
  const bankToken = c => document.querySelector(`#board .bank .tk-${c}`);
  const deck = document.querySelector(`#board .tier-${a.tier} .card.back`);
  const go = []; // what to start once everything is measured
  bumped.clear();

  if (a.type === 'take') {
    a.colors.forEach((c, i) => go.push(flyToken(bankToken(c), tokenTarget(c), i * 90)));
  } else if (a.type === 'reserve' || a.type === 'buy') {
    let to = playerBox(a.pi);
    if (mine) {
      to = a.type === 'reserve'
        ? [...document.querySelectorAll('#dock .myres .card')].pop() || document.querySelector('#dock .myres')
        : document.querySelector('#dock .myscore');
    }
    if (snap.card) go.push(flyCard(snap.card.html, snap.card.rect, to, a.type === 'reserve' && mine));
    else if (a.type === 'reserve' && deck) go.push(flyCard(deck.outerHTML, deck.getBoundingClientRect(), to, mine));
    if (a.type === 'reserve' && a.star !== false) go.push(flyToken(bankToken('stardust'), tokenTarget('stardust'), 160));
    go.push(...dealIn(snap));
  } else if (a.type === 'drift') {
    // Orbital Drift: the card goes back to its deck and a new one is dealt.
    if (snap.card) go.push(flyCard(snap.card.html, snap.card.rect, deck));
    go.push(...dealIn(snap));
  }
  go.forEach(start => start?.());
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

// Flying copies live in one layer that is exactly the size of the screen and cuts
// off whatever leaves it.
let layer = null;
function flyer(html, rect) {
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'flyers';
    document.body.appendChild(layer);
  }
  const f = document.createElement('div');
  f.className = 'flyer';
  f.innerHTML = html;
  Object.assign(f.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  f.style.setProperty('--cw', `${rect.width}px`);
  layer.appendChild(f);
  return f;
}

// These three measure at once and return a function that starts the animation.

function flyToken(src, dest, delay) {
  if (!src || !dest) return null;
  const g = src.querySelector('.gem');
  const r = (g || src).getBoundingClientRect();
  const end = centerOf(dest);
  const dx = end.x - (r.left + r.width / 2), dy = end.y - (r.top + r.height / 2);
  return () => {
    const f = flyer(g ? g.outerHTML : '', r);
    f.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 40}px) scale(1.15)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(.7)`, opacity: 0.6 },
    ], { duration: DUR, delay, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'backwards' }).finished.then(() => f.remove(), () => f.remove());
    bump(dest, end.r.width, delay + DUR - 60);
  };
}

function flyCard(html, rect, dest, revealDest) {
  if (!dest) return null;
  const end = centerOf(dest);
  const dx = end.x - (rect.left + rect.width / 2), dy = end.y - (rect.top + rect.height / 2);
  const s = Math.max(0.35, Math.min(1, end.r.width / rect.width));
  return () => {
    const f = flyer(html, rect);
    f.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(0, -10px) scale(1.06)`, opacity: 1, offset: 0.2 },
      { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0.5 },
    ], { duration: DUR + 80, easing: 'cubic-bezier(.4, 0, .2, 1)' }).finished.then(() => f.remove(), () => f.remove());
    if (revealDest) dest.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: DUR, fill: 'backwards' });
    else bump(dest, end.r.width, DUR);
  };
}

// A new card that replaced a taken one slides in from its deck.
function dealIn(snap) {
  const starts = [];
  document.querySelectorAll('#board .slots').forEach((s, t) => {
    [...s.children].forEach((el, i) => {
      const id = el.dataset.id;
      if (!id || snap.slots[t]?.[i] === id) return;
      const deck = s.parentElement.querySelector('.card.back');
      if (!deck) return;
      const d = deck.getBoundingClientRect(), r = el.getBoundingClientRect();
      starts.push(() => el.animate([
        { transform: `translate(${d.left - r.left}px, ${d.top - r.top}px) rotateY(90deg)`, opacity: 0.4 },
        { transform: `translate(${(d.left - r.left) * 0.4}px, ${(d.top - r.top) * 0.4}px) rotateY(60deg)`, opacity: 1, offset: 0.4 },
        { transform: 'none', opacity: 1 },
      ], { duration: 420, delay: 220, easing: 'cubic-bezier(.3, 0, .2, 1)', fill: 'backwards' }));
    });
  });
  return starts;
}

// Small things grow by 12%; wide ones, like a player's panel on a phone, by a few
// pixels. Three crystals landing in the same place bump it once: overlapping
// animations of one element can't run on the GPU.
const bumped = new Set();
function bump(el, width, delay) {
  if (bumped.has(el)) return;
  bumped.add(el);
  const s = Math.min(1.12, 1 + 10 / (width || 1));
  el.animate([{ transform: 'scale(1)' }, { transform: `scale(${s})` }, { transform: 'scale(1)' }], { duration: 260, delay });
}

let lastEvent;  // the event the player has already seen, as "game|event"
let splash = null, dim = null;

function clearSplash() {
  splash?.remove();
  dim?.remove();
  splash = dim = null;
}

// Call after every new view. A new event appears large in the middle of the
// screen, then shrinks into its banner. It never blocks clicks. After a page
// reload the running event is already known, so nothing is shown.
export function announceEvent(v, resumed, html) {
  if (v.phase === 'over') return clearSplash();
  if (!v.event || v.phase === 'captains') { lastEvent = null; return; }
  const seen = lastEvent;
  if (seen === v.event) return;
  lastEvent = v.event;
  if (!seen && resumed) return;
  clearSplash();
  document.body.insertAdjacentHTML('beforeend', `<div class="evdim"></div>${html}`);
  const el = splash = document.body.lastElementChild;
  const shade = dim = el.previousElementSibling;
  const done = () => { if (splash === el) clearSplash(); };
  if (reduced() || !el.animate) { setTimeout(done, SPLASH); return; }
  const mid = 'translate(-50%, -50%)';
  el.animate([{ transform: `${mid} scale(.8)`, opacity: 0 }, { transform: `${mid} scale(1)`, opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2, .8, .3, 1)' });
  shade.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
  setTimeout(() => {
    if (splash !== el) return;
    const bar = document.querySelector('#board .evbar');
    const r = el.getBoundingClientRect(), to = bar?.getBoundingClientRect();
    const dx = to ? to.left + to.width / 2 - (r.left + r.width / 2) : 0;
    const dy = to ? Math.max(to.top + to.height / 2, 0) - (r.top + r.height / 2) : 0;
    shade.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, fill: 'forwards' });
    el.animate([
      { transform: mid, opacity: 1 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.3)`, opacity: 0 },
    ], { duration: 380, easing: 'cubic-bezier(.4, 0, .8, .6)', fill: 'forwards' }).finished.then(() => {
      done();
      document.querySelector('#board .evbar')?.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(1.9)' }, { filter: 'brightness(1)' }], { duration: 500 });
    }, done);
  }, SPLASH);
}

// Leaving a game or going back to the lobby forgets the event.
export function resetEvent() {
  clearSplash();
  lastEvent = null;
}
