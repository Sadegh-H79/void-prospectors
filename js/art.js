// Void Prospectors: inline SVG art. Every crystal has its own shape as well as
// its own colour, so the game reads fine for colour-blind players.

// Faceted crystals, one shape per colour: white diamond, blue hexagon, green
// triangle, red round brilliant, black square, and a gold star for Stardust.
// Each is an outline with a large "table" in the middle; the band between them
// is cut into facets shaded by a light from the top left, under a bright rim.
const poly = (n, r, rot, cx = 12, cy = 12) => Array.from({ length: n }, (_, i) => {
  const a = rot + (i / n) * Math.PI * 2;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});
const SHAPES = {
  ice:      { outer: poly(4, 11, -Math.PI / 2), table: .56 },
  plasma:   { outer: poly(6, 10.6, -Math.PI / 2), table: .62 },
  verdite:  { outer: poly(3, 12.2, -Math.PI / 2, 12, 14.4), table: .5, cy: 14.4 },
  ferrite:  { brilliant: 10.6 },
  void:     { outer: [[2.4, 2.4], [21.6, 2.4], [21.6, 21.6], [2.4, 21.6]], table: .66 },
  stardust: { outer: poly(8, 11, -Math.PI / 2).map((p, i) => (i % 2 ? [12 + (p[0] - 12) * .48, 12 + (p[1] - 12) * .48] : p)), table: .45 },
};
// [rim, light, mid, dark]
const GEM_INK = {
  ice:      ['#ffffff', '#fbfcfe', '#cdd2dc', '#8b929f'],
  plasma:   ['#9dd6ff', '#7cbcff', '#2f72e0', '#143c94'],
  verdite:  ['#a8ffb8', '#7ae895', '#22a444', '#0d5a22'],
  ferrite:  ['#ffbdb8', '#ff8582', '#dd2e37', '#861018'],
  void:     ['#d9dde5', '#62656f', '#2c2e36', '#0b0c10'],
  stardust: ['#fff3b8', '#ffe27e', '#efb02c', '#8a5a0c'],
};
const LIGHT = [-0.6, -0.8];
const f = n => n.toFixed(2);
const ptsAttr = pts => pts.map(p => `${f(p[0])},${f(p[1])}`).join(' ');
const shade = (pts, cx, cy) => {
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length - cx, my = pts.reduce((s, p) => s + p[1], 0) / pts.length - cy;
  const lit = (mx * LIGHT[0] + my * LIGHT[1]) / (Math.hypot(mx, my) || 1); // -1 .. 1
  const fill = lit > 0 ? `rgba(255,255,255,${f(lit * .3)})` : `rgba(0,0,0,${f(-lit * .32)})`;
  return `<polygon points="${ptsAttr(pts)}" fill="${fill}"/>`;
};

function buildGem(color) {
  const sh = SHAPES[color];
  const rim = GEM_INK[color][0];
  const facetLine = `stroke="${rim}" stroke-opacity=".5" stroke-width=".5" fill="none" stroke-linejoin="round"`;
  if (sh.brilliant) {
    // round brilliant: an octagonal table, an eight-point star around it, and the girdle
    const R = sh.brilliant;
    const T = poly(8, R * .5, -Math.PI / 2 + Math.PI / 8);
    const S = poly(8, R * .9, -Math.PI / 2);
    const G = poly(8, R, -Math.PI / 2 + Math.PI / 8);
    let facets = '';
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      facets += shade([T[i], S[j], T[j]], 12, 12) + shade([T[i], G[i], S[j]], 12, 12) + shade([S[j], G[i], G[j]], 12, 12);
    }
    const star = S.flatMap((p, i) => [T[(i + 7) % 8], p]);
    return `<circle cx="12" cy="12" r="${R}" fill="url(#gb-${color})"/>${facets}
      <polygon points="${ptsAttr(T)}" fill="url(#gt-${color})"/>
      <polygon points="${ptsAttr(star)}" ${facetLine}/>
      <circle cx="12" cy="12" r="${R}" fill="none" stroke="${rim}" stroke-width="1"/>`;
  }
  const cy = sh.cy ?? 12;
  const O = sh.outer;
  const T = O.map(([x, y]) => [12 + (x - 12) * sh.table, cy + (y - cy) * sh.table]);
  let facets = '';
  for (let i = 0; i < O.length; i++) {
    const j = (i + 1) % O.length;
    facets += shade([O[i], O[j], T[j], T[i]], 12, cy);
  }
  const lines = O.map((p, i) => `M${f(p[0])} ${f(p[1])}L${f(T[i][0])} ${f(T[i][1])}`).join('');
  return `<polygon points="${ptsAttr(O)}" fill="url(#gb-${color})" stroke-linejoin="round"/>${facets}
    <polygon points="${ptsAttr(T)}" fill="url(#gt-${color})"/>
    <polygon points="${ptsAttr(T)}" ${facetLine}/><path d="${lines}" ${facetLine}/>
    <polygon points="${ptsAttr(O)}" fill="none" stroke="${rim}" stroke-width="1" stroke-linejoin="round"/>`;
}
const GEM_BODY = Object.fromEntries(Object.keys(SHAPES).map(c => [c, buildGem(c)]));
// one body gradient (light top left, dark bottom right) and one table gradient per crystal
const GEM_DEFS = Object.entries(GEM_INK).map(([c, [, light, mid, dark]]) =>
  `<linearGradient id="gb-${c}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${light}"/><stop offset=".5" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
  <linearGradient id="gt-${c}" x1=".1" y1="0" x2=".9" y2="1"><stop offset="0" stop-color="${light}"/><stop offset=".45" stop-color="${mid}"/><stop offset="1" stop-color="${mid}" stop-opacity=".85"/></linearGradient>`).join('');

// About a hundred crystals are on the table at once. Drawing each one from its
// facets, with a live glow filter, is slow on phones, so every colour is drawn
// once into a small picture with its glow and shadow, and that picture is reused.
const GEM_GLOW = {
  ice: 'rgba(255,255,255,.55)', plasma: 'rgba(80,150,255,.8)', verdite: 'rgba(70,230,110,.7)',
  ferrite: 'rgba(255,80,80,.75)', void: 'rgba(200,205,220,.35)', stardust: 'rgba(255,204,77,.7)',
};
const GEM_PAD = 6;    // room for the glow around the 24-unit crystal
const GEM_SCALE = 6;  // picture pixels per unit: sharp up to 48px on a 3x screen
const gemPicture = {};

async function drawGem(color) {
  const box = 24 + GEM_PAD * 2, size = box * GEM_SCALE;
  const img = new Image();
  img.src = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${-GEM_PAD} ${-GEM_PAD} ${box} ${box}"><defs>${GEM_DEFS}</defs>${GEM_BODY[color]}</svg>`);
  await img.decode();
  const layer = (src, shadow, blur, y) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d');
    Object.assign(x, { shadowColor: shadow, shadowBlur: blur * GEM_SCALE, shadowOffsetY: y * GEM_SCALE });
    x.drawImage(src, 0, 0, size, size);
    return c;
  };
  const done = layer(layer(img, GEM_GLOW[color], 4, 0), 'rgba(0,0,0,.6)', 4, 1);
  const blob = await new Promise(r => done.toBlob(r));
  if (blob) gemPicture[color] = URL.createObjectURL(blob);
}

// Resolves when the pictures are ready. If a browser can't make them, or takes
// too long, crystals are simply drawn from their facets.
export function prepareGems() {
  const all = Promise.allSettled(Object.keys(GEM_BODY).map(drawGem));
  return Promise.race([all, new Promise(r => setTimeout(r, 1500))]);
}

// n: optional number printed in the middle of the crystal (costs).
export function gem(color, size = 24, extra = '', n = null) {
  const num = n == null ? '' : `<text x="12" y="${color === 'verdite' ? 14.5 : 12.4}" class="gem-n">${n}</text>`;
  const box = 24 + GEM_PAD * 2;
  const body = gemPicture[color] ? `<image href="${gemPicture[color]}" x="${-GEM_PAD}" y="${-GEM_PAD}" width="${box}" height="${box}"/>` : GEM_BODY[color];
  return `<svg class="gem g-${color}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" ${extra}>${body}${num}</svg>`;
}

// Small deterministic variety per card.
function seeded(n) {
  let x = (n + 1) * 2654435761 >>> 0;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

export const SVG_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  ${GEM_DEFS}
</defs></svg>`;

// Placeholder guild emblem, shown until the charter's painting exists: a gold
// ring and star over a disc in the guild's colour.
const EMBLEM_INK = { ice: '#9aa6b8', plasma: '#1f4fae', verdite: '#16743a', ferrite: '#8f1d24', void: '#26272e' };
export function charterArt(seed, color = 'void') {
  const r = seeded(seed + 500);
  const spikes = 5 + (seed % 3);
  const star = Array.from({ length: spikes * 2 }, (_, i) => {
    const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2 + r() * 0.04;
    const R = i % 2 ? 7 : 15.5;
    return `${(20 + Math.cos(a) * R).toFixed(1)},${(20 + Math.sin(a) * R).toFixed(1)}`;
  }).join(' ');
  return `<svg viewBox="0 0 40 40" aria-hidden="true">
    <circle cx="20" cy="20" r="16" fill="${EMBLEM_INK[color]}" stroke="#e8c46a" stroke-width="2.2"/>
    <circle cx="20" cy="20" r="12.5" fill="none" stroke="#b8913c" stroke-width=".8" stroke-dasharray="2 1.6"/>
    <polygon points="${star}" fill="#f3d27a" stroke="#8a6420" stroke-width=".6" stroke-linejoin="round"/>
    <circle cx="20" cy="20" r="3.2" fill="${EMBLEM_INK[color]}" stroke="#f3d27a" stroke-width="1.2"/></svg>`;
}

// Painted card backgrounds. Each tier and colour can have a painting at
// img/cards/t{tier}-{colour}.webp. One that loads replaces the whole placeholder
// background, so the gradients under it are not painted; cards without a
// painting keep their tinted placeholder.
const ART_COLOUR = { ice: 'white', plasma: 'blue', verdite: 'green', ferrite: 'red', void: 'black' };
export function loadCardArt() {
  const style = document.createElement('style');
  document.head.append(style);
  for (const tier of [1, 2, 3]) {
    for (const [gemColor, c] of Object.entries(ART_COLOUR)) {
      const src = `img/cards/t${tier}-${c}.webp`;
      const img = new Image();
      img.onload = () => { style.textContent += `.card.t${tier}.c-${gemColor} { background: url("${new URL(src, document.baseURI).href}") center / cover no-repeat; }\n`; };
      img.src = src;
    }
  }
}

// Charter paintings: img/charters/c01.webp to c15.webp (charter id + 1). Each
// one that loads becomes that tile's background and hides the placeholder emblem.
export function loadCharterArt(count) {
  const style = document.createElement('style');
  document.head.append(style);
  for (let id = 0; id < count; id++) {
    const src = `img/charters/c${String(id + 1).padStart(2, '0')}.webp`;
    const img = new Image();
    img.onload = () => {
      style.textContent += `.charter[data-ch="${id}"] .ctile { background: url("${new URL(src, document.baseURI).href}") center / cover no-repeat; }
.charter[data-ch="${id}"] .cemblem { display: none; }\n`;
    };
    img.src = src;
  }
}
