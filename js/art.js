// Void Prospectors: crystals, charter emblems and the painted art loaders. Every
// crystal has its own shape as well as its own colour, so the game reads fine for
// colour-blind players.

// Painted crystals: img/gems/{colour}.webp. Each picture is the 24-unit crystal
// with GEM_PAD units of room around it for its glow and shadow, which are part of
// the picture: about a hundred crystals are on the table at once, and live
// filters are slow on phones.
const GEMS = ['ice', 'plasma', 'verdite', 'ferrite', 'void', 'stardust'];
const GEM_PAD = 6;
const gemPicture = Object.fromEntries(GEMS.map(c => [c, `img/gems/${c}.webp`]));

// Keep each picture in memory, so crystals never blink while the table redraws.
async function loadGem(color) {
  const res = await fetch(gemPicture[color]);
  if (!res.ok) return;
  const url = URL.createObjectURL(await res.blob());
  const img = new Image();
  img.src = url;
  await img.decode();
  gemPicture[color] = url;
}

// Resolves when the pictures are ready. On a slow connection the game starts
// anyway, and crystals appear as their files arrive.
export function prepareGems() {
  const all = Promise.allSettled(GEMS.map(loadGem));
  return Promise.race([all, new Promise(r => setTimeout(r, 1500))]);
}

// n: optional number printed in the middle of the crystal (costs).
export function gem(color, size = 24, n = null) {
  const num = n == null ? '' : `<text x="12" y="${color === 'verdite' ? 12.8 : 12.4}" class="gem-n">${n}</text>`;
  const box = 24 + GEM_PAD * 2;
  return `<svg class="gem g-${color}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><image href="${gemPicture[color]}" x="${-GEM_PAD}" y="${-GEM_PAD}" width="${box}" height="${box}"/>${num}</svg>`;
}

// Small deterministic variety per card.
function seeded(n) {
  let x = (n + 1) * 2654435761 >>> 0;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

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

// Paintings, in two sizes: img/cards and img/charters for computers, and smaller
// copies in img/phone for phones, where a card is at most about 90 points wide.
// A painting that loads replaces the whole placeholder background, so the
// gradients under it are not painted; without one the tinted placeholder stays.
const PHONE = typeof screen !== 'undefined' && Math.min(screen.width, screen.height) < 600;
let sheet = null;
const asked = new Set();
function painting(path, rules) {
  if (asked.has(path)) return;
  asked.add(path);
  if (!sheet) {
    const style = document.createElement('style');
    document.head.append(style);
    sheet = style.sheet;
  }
  const load = (src, fallback) => {
    const img = new Image();
    img.onload = () => rules(`url("${img.src}") center / cover no-repeat`).forEach(r => sheet.insertRule(r, sheet.cssRules.length));
    img.onerror = () => { if (fallback) load(fallback); };
    img.src = src;
  };
  if (PHONE) load(`img/phone/${path}`, `img/${path}`); else load(`img/${path}`);
}

// Cards: one painting per tier and colour, cards/t{tier}-{colour}.webp.
const ART_COLOUR = { ice: 'white', plasma: 'blue', verdite: 'green', ferrite: 'red', void: 'black' };
export function loadCardArt() {
  for (const tier of [1, 2, 3]) {
    for (const [gemColor, c] of Object.entries(ART_COLOUR)) {
      painting(`cards/t${tier}-${c}.webp`, bg => [`.card.t${tier}.c-${gemColor} { background: ${bg}; }`]);
    }
  }
}

// Charters: charters/c01.webp to c15.webp (charter id + 1). The painting hides
// the placeholder emblem.
export function loadCharterArt(ids) {
  for (const id of ids) {
    painting(`charters/c${String(id + 1).padStart(2, '0')}.webp`, bg => [
      `.charter[data-ch="${id}"] .ctile { background: ${bg}; }`,
      `.charter[data-ch="${id}"] .cemblem { display: none; }`,
    ]);
  }
}
