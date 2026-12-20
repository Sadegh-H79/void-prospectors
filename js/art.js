// Void Prospectors: inline SVG art. Every crystal has its own shape as well as
// its own colour, so the game reads fine for colour-blind players.

// Faceted crystals, one shape per colour: white diamond, blue hexagon, green
// triangle, red round brilliant, black square, and a gold star for Stardust.
// Each shape is an outer outline plus a smaller "table" in the middle; the band
// between them is cut into facets that are shaded by a light from the top left.
const poly = (n, r, rot, cx = 12, cy = 12) => Array.from({ length: n }, (_, i) => {
  const a = rot + (i / n) * Math.PI * 2;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});
const SHAPES = {
  ice:      { outer: poly(4, 11, -Math.PI / 2), table: .48 },
  plasma:   { outer: poly(6, 10.8, -Math.PI / 2), table: .52 },
  verdite:  { outer: poly(3, 12.4, -Math.PI / 2, 12, 14.2), table: .42, cy: 14.2 },
  ferrite:  { outer: poly(12, 10.6, -Math.PI / 2), table: .5, round: 10.6 },
  void:     { outer: [[2.2, 2.2], [21.8, 2.2], [21.8, 21.8], [2.2, 21.8]], table: .58 },
  stardust: { outer: poly(8, 11, -Math.PI / 2).map((p, i) => (i % 2 ? [12 + (p[0] - 12) * .48, 12 + (p[1] - 12) * .48] : p)), table: .42 },
};
// [edge / glow, base, table, outline]
const GEM_INK = {
  ice:      ['#ffffff', '#d3d9e2', '#f4f7fb', '#5d6675'],
  plasma:   ['#9fd0ff', '#2c73e6', '#5d9cff', '#0d2f73'],
  verdite:  ['#a6f5b0', '#25a845', '#56cf6c', '#0b4a1c'],
  ferrite:  ['#ffb0ac', '#df2f38', '#f2636a', '#6b0c13'],
  void:     ['#b9bec9', '#2b2d35', '#474a55', '#05060a'],
  stardust: ['#fff1b0', '#efb02c', '#ffd766', '#6e4708'],
};
const LIGHT = [-0.6, -0.8];
const f = n => n.toFixed(2);
const ptsAttr = pts => pts.map(p => `${f(p[0])},${f(p[1])}`).join(' ');

function buildGem(color) {
  const sh = SHAPES[color];
  const [edge, base, table, line] = GEM_INK[color];
  const cy = sh.cy ?? 12;
  const O = sh.outer;
  const T = O.map(([x, y]) => [12 + (x - 12) * sh.table, cy + (y - cy) * sh.table]);
  let facets = '';
  for (let i = 0; i < O.length; i++) {
    const j = (i + 1) % O.length;
    const mx = (O[i][0] + O[j][0]) / 2 - 12, my = (O[i][1] + O[j][1]) / 2 - cy;
    const len = Math.hypot(mx, my) || 1;
    const lit = (mx * LIGHT[0] + my * LIGHT[1]) / len; // -1 .. 1
    const fill = lit > 0 ? `rgba(255,255,255,${f(lit * .42)})` : `rgba(0,0,0,${f(-lit * .38)})`;
    facets += `<polygon points="${ptsAttr([O[i], O[j], T[j], T[i]])}" fill="${fill}"/>`;
  }
  const outline = sh.round
    ? `<circle cx="12" cy="12" r="${sh.round}"`
    : `<polygon points="${ptsAttr(O)}" stroke-linejoin="round"`;
  const lines = O.map((p, i) => `M${f(p[0])} ${f(p[1])}L${f(T[i][0])} ${f(T[i][1])}`).join('');
  return `${outline} fill="${base}"/>${facets}
    <polygon points="${ptsAttr(T)}" fill="${table}"/><polygon points="${ptsAttr(T)}" fill="url(#gem-shine)"/>
    <path d="${lines}" stroke="rgba(255,255,255,.35)" stroke-width=".45" fill="none"/>
    ${outline} fill="none" stroke="${line}" stroke-width="2.4"/>
    ${outline} fill="none" stroke="${edge}" stroke-width=".9"/>`;
}
const GEM_BODY = Object.fromEntries(Object.keys(SHAPES).map(c => [c, buildGem(c)]));

// n: optional number printed in the middle of the crystal (costs).
export function gem(color, size = 24, extra = '', n = null) {
  const num = n == null ? '' : `<text x="12" y="${color === 'verdite' ? 15.2 : 12}" class="gem-n">${n}</text>`;
  return `<svg class="gem g-${color}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" ${extra}>${GEM_BODY[color]}${num}</svg>`;
}

// Small deterministic variety per card.
function seeded(n) {
  let x = (n + 1) * 2654435761 >>> 0;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

export const SVG_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <linearGradient id="gem-shine" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient>
</defs></svg>`;

export function charterArt(seed) {
  const r = seeded(seed + 500);
  const pts = Array.from({ length: 5 }, (_, i) => {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2 + r() * 0.3;
    return `${(20 + Math.cos(a) * 11).toFixed(1)},${(20 + Math.sin(a) * 11).toFixed(1)}`;
  }).join(' ');
  return `<svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true">
    <circle cx="20" cy="20" r="17" fill="#1b1733" stroke="#ffcc4d" stroke-width="1.5"/>
    <polygon points="${pts}" fill="none" stroke="#ffcc4d" stroke-width="1.4"/>
    <circle cx="20" cy="20" r="3" fill="#ffcc4d"/></svg>`;
}

// Painted card backgrounds. Each tier and colour can have a painting at
// img/cards/t{tier}-{colour}.webp. The ones that load are handed to the CSS as
// --art-t1-white and so on; cards without one keep their tinted placeholder.
const ART_COLOUR = { ice: 'white', plasma: 'blue', verdite: 'green', ferrite: 'red', void: 'black' };
export function loadCardArt(root = document.documentElement) {
  for (const tier of [1, 2, 3]) {
    for (const c of Object.values(ART_COLOUR)) {
      const src = `img/cards/t${tier}-${c}.webp`;
      const img = new Image();
      img.onload = () => root.style.setProperty(`--art-t${tier}-${c}`, `url("${src}")`);
      img.src = src;
    }
  }
}
