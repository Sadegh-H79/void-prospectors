// Void Prospectors: inline SVG art. Every crystal has its own shape as well as
// its own colour, so the game reads fine for colour-blind players.

import { COLOR_INFO } from './cards.js';

const GEM_PATHS = {
  // hexagon
  ice: 'M12 2 L20.7 7 L20.7 17 L12 22 L3.3 17 L3.3 7 Z',
  // tall diamond
  plasma: 'M12 1.5 L20 12 L12 22.5 L4 12 Z',
  // emerald cut (octagon)
  verdite: 'M8 2.5 H16 L21.5 8 V16 L16 21.5 H8 L2.5 16 V8 Z',
  // shield / pentagon
  ferrite: 'M12 2 L21.5 9 L18 21.5 H6 L2.5 9 Z',
  // four-point star
  void: 'M12 1.5 L14.8 9.2 L22.5 12 L14.8 14.8 L12 22.5 L9.2 14.8 L1.5 12 L9.2 9.2 Z',
  // round coin
  stardust: 'M12 2 A10 10 0 1 1 11.99 2 Z',
};

const FACETS = {
  ice: 'M12 2 V22 M3.3 7 L20.7 17 M20.7 7 L3.3 17',
  plasma: 'M4 12 H20 M12 1.5 L9 12 L12 22.5 L15 12 Z',
  verdite: 'M8 2.5 L9.5 8 H14.5 L16 2.5 M9.5 8 V16 H14.5 V8 M8 21.5 L9.5 16 M16 21.5 L14.5 16',
  ferrite: 'M12 2 V12 M2.5 9 L12 12 L21.5 9 M6 21.5 L12 12 L18 21.5',
  void: 'M12 6.5 L13.6 10.4 L17.5 12 L13.6 13.6 L12 17.5 L10.4 13.6 L6.5 12 L10.4 10.4 Z',
  stardust: 'M12 5 L13.6 10.4 L19 12 L13.6 13.6 L12 19 L10.4 13.6 L5 12 L10.4 10.4 Z',
};

export function gem(color, size = 24, extra = '') {
  const hex = COLOR_INFO[color].hex;
  return `<svg class="gem g-${color}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" ${extra}>
    <path d="${GEM_PATHS[color]}" fill="${hex}" stroke="rgba(0,0,0,.45)" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="${FACETS[color]}" fill="${color === 'stardust' ? 'rgba(255,255,255,.75)' : 'none'}" stroke="rgba(255,255,255,.55)" stroke-width=".9" stroke-linejoin="round"/>
  </svg>`;
}

// Small deterministic variety per card.
function seeded(n) {
  let x = (n + 1) * 2654435761 >>> 0;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

export function cardArt(card) {
  const hex = COLOR_INFO[card.color].hex;
  const r = seeded(card.id);
  const stars = Array.from({ length: 7 }, () => `<circle cx="${(r() * 100).toFixed(1)}" cy="${(r() * 60).toFixed(1)}" r="${(r() * 0.9 + 0.3).toFixed(2)}" fill="#fff" opacity="${(r() * 0.6 + 0.3).toFixed(2)}"/>`).join('');
  let body = '';
  if (card.tier === 1) {
    // an asteroid with a little mining rig on top
    const rx = 22 + r() * 8, ry = 13 + r() * 5, cx = 44 + r() * 12;
    body = `<ellipse cx="${cx}" cy="40" rx="${rx}" ry="${ry}" fill="#2c2742" stroke="${hex}" stroke-opacity=".5"/>
      <circle cx="${cx - 8}" cy="42" r="3" fill="#1d1930"/><circle cx="${cx + 9}" cy="37" r="2.2" fill="#1d1930"/>
      <path d="M${cx - 3} ${40 - ry + 2} l3 -14 l3 14 z" fill="#8d89a6"/>
      <rect x="${cx - 7}" y="${40 - ry - 1}" width="14" height="4" rx="1" fill="#b9b5d0"/>
      <circle cx="${cx}" cy="${26 - ry + 12}" r="2" fill="${hex}"/>
      <path d="M${cx + 14} 44 l6 4 l-7 2 z" fill="${hex}" opacity=".9"/>`;
  } else if (card.tier === 2) {
    // an orbital station: a ring and a hub
    const tilt = (r() * 30 - 15).toFixed(1);
    body = `<g transform="rotate(${tilt} 50 32)">
      <ellipse cx="50" cy="32" rx="30" ry="9" fill="none" stroke="#b9b5d0" stroke-width="3"/>
      <ellipse cx="50" cy="32" rx="30" ry="9" fill="none" stroke="${hex}" stroke-width="1.2" stroke-dasharray="4 3"/>
      <rect x="45" y="17" width="10" height="30" rx="3" fill="#8d89a6"/>
      <rect x="47" y="22" width="6" height="4" fill="${hex}"/><rect x="47" y="30" width="6" height="4" fill="${hex}"/>
      <rect x="22" y="29" width="10" height="6" fill="#3b3557" stroke="${hex}" stroke-width=".6"/>
      <rect x="68" y="29" width="10" height="6" fill="#3b3557" stroke="${hex}" stroke-width=".6"/></g>`;
  } else {
    // a megastructure around a small star
    body = `<circle cx="50" cy="32" r="9" fill="${hex}"/><circle cx="50" cy="32" r="15" fill="${hex}" opacity=".18"/>
      <ellipse cx="50" cy="32" rx="34" ry="12" fill="none" stroke="#d9d5ee" stroke-width="2.2" transform="rotate(${(r() * 40 - 20).toFixed(1)} 50 32)"/>
      <ellipse cx="50" cy="32" rx="26" ry="20" fill="none" stroke="${hex}" stroke-width="1.4" stroke-dasharray="6 4" transform="rotate(${(r() * 90).toFixed(1)} 50 32)"/>
      <circle cx="${16 + r() * 8}" cy="${20 + r() * 20}" r="2" fill="#fff"/>`;
  }
  return `<svg class="art" viewBox="0 0 100 60" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="100" height="60" fill="url(#sky)"/>${stars}${body}</svg>`;
}

export const SVG_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <radialGradient id="sky" cx="30%" cy="20%" r="90%"><stop offset="0" stop-color="#2a2152"/><stop offset="1" stop-color="#0c0a1c"/></radialGradient>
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
