// Void Prospectors: card data.
// Every card set here is original. Cards are generated from "shapes" so that
// each crystal colour gets exactly the same set of costs, rotated, which keeps
// the five colours perfectly symmetric.

export const COLORS = ['ice', 'plasma', 'verdite', 'ferrite', 'void'];
export const WILD = 'stardust';
export const TOKEN_TYPES = [...COLORS, WILD];

export const COLOR_INFO = {
  ice:      { name: 'Cryo Ice',  adj: 'Cryo',    hex: '#eef2f8' },
  plasma:   { name: 'Plasma',    adj: 'Arc',     hex: '#2c73e6' },
  verdite:  { name: 'Verdite',   adj: 'Verdant', hex: '#25a845' },
  ferrite:  { name: 'Ferrite',   adj: 'Ferro',   hex: '#df2f38' },
  void:     { name: 'Voidstone', adj: 'Umbral',  hex: '#2b2d35' },
  stardust: { name: 'Stardust',  adj: 'Star',    hex: '#ffcc4d' },
};

// A shape is [points, {offset: amount}]. Offset 0 is the card's own colour,
// offsets 1..4 are the other colours, picked by stepping round the colour
// wheel two places at a time (see rel()).
// Tuned with sim/balance.mjs; see BALANCE.md for the numbers.
export const SHAPES = {
  1: [
    [0, { 1: 1, 2: 1, 3: 1, 4: 1 }],
    [0, { 1: 2, 2: 1, 4: 1 }],
    [0, { 2: 2, 3: 1 }],
    [0, { 4: 3 }],
    [0, { 0: 1, 1: 1, 3: 1 }],
    [0, { 2: 2, 4: 2 }],
    [0, { 1: 1, 2: 1, 3: 2, 4: 1 }],
    [1, { 0: 1, 3: 3 }],
    [0, { 1: 2, 2: 2 }],
  ],
  2: [
    [1, { 1: 2, 3: 2, 4: 2 }],
    [1, { 0: 2, 2: 2, 3: 2 }],
    [2, { 1: 4, 4: 3 }],
    [2, { 0: 1, 2: 4, 3: 3 }],
    [2, { 1: 2, 3: 5 }],
    [3, { 0: 5, 2: 2 }],
  ],
  3: [
    [3, { 1: 3, 2: 3, 3: 4, 4: 3 }],
    [4, { 2: 6, 4: 3 }],
    [4, { 0: 3, 1: 4, 3: 5 }],
    [5, { 0: 4, 2: 1, 3: 5 }],
  ],
};

const STEP = 2;
export const rel = (c, k) => (c + STEP * k) % 5;

export const NAMES = {
  1: ['Drill Rig', 'Survey Drone', 'Mining Skiff', 'Ore Crawler', 'Claim Beacon',
      'Cargo Hauler', 'Hab Pod', 'Scout Probe', 'Core Sampler'],
  2: ['Refinery', 'Orbital Dock', 'Smelter Array', 'Relay Station', 'Fabricator', 'Mass Driver'],
  3: ['Dyson Lattice', 'Ringworld Foundry', 'Star Forge', 'Wormhole Gate'],
};

function buildCards() {
  const cards = [];
  for (const tier of [1, 2, 3]) {
    SHAPES[tier].forEach(([points, shape], s) => {
      COLORS.forEach((color, ci) => {
        const cost = Object.fromEntries(COLORS.map(c => [c, 0]));
        for (const [k, n] of Object.entries(shape)) cost[COLORS[rel(ci, +k)]] += n;
        cards.push({
          id: cards.length,
          tier, shape: s, color, points, cost,
          name: `${COLOR_INFO[color].adj} ${NAMES[tier][s % NAMES[tier].length]}`,
        });
      });
    });
  }
  return cards;
}

export const CARDS = buildCards();

// Charters: guild backers that join you once your fleet has enough bonuses.
// Five pair charters (3+3), five triple charters (3+2+2) and five larger triple
// charters (3+3+2). No charter asks for more than three colours, so they all
// fit on the same small tile. Every colour appears equally often within each kind.
const CHARTER_NAMES = [
  'Helion Mining Guild', 'Kestrel Syndicate', 'Outer Belt Cooperative', 'Vanta Holdings', 'Corvid Freight Union',
  'Lumen Trust', 'Aphelion Bank', 'Tycho Consortium', 'Driftline Charter', 'Nadir Collective',
  'Perihelion Works', 'Saros Exchange', 'Meridian Assay Office', 'Halcyon Venture Fund', 'Oort Pioneers League',
];

function buildCharters() {
  const out = [];
  // pattern: list of [colourOffset, amount]; each pattern is rotated through all five colours.
  const kinds = [
    [2, [[0, 3], [2, 3]]],
    [3, [[0, 3], [1, 2], [3, 2]]],
    [3, [[0, 2], [2, 3], [4, 3]]],
  ];
  for (const [kind, pattern] of kinds) {
    for (let c = 0; c < 5; c++) {
      const req = Object.fromEntries(COLORS.map(k => [k, 0]));
      for (const [off, n] of pattern) req[COLORS[(c + off) % 5]] = n;
      out.push({ id: out.length, points: 3, req, kind, name: CHARTER_NAMES[out.length] });
    }
  }
  return out;
}

export const CHARTERS = buildCharters();

// ---------- Optional modules ----------

export const CAPTAINS = [
  { id: 'smuggler', name: 'The Smuggler', text: 'Start with 3 crystals of different, random colours.' },
  { id: 'quartermaster', name: 'The Quartermaster', text: 'Start with 1 Stardust. Reserving also gives you 2 crystals of that card\'s colour when the bank has them.' },
  { id: 'engineer', name: 'The Engineer', text: 'Start with 1 Stardust. Tier III cards cost you 1 crystal less.' },
  { id: 'diplomat', name: 'The Diplomat', text: 'You may reserve 2 cards at a time (only the first brings Stardust), and hold up to 4 reserved cards.' },
  { id: 'miner', name: 'The Miner', text: 'You may take 4 different crystals instead of 3, but your token limit is 7.' },
  { id: 'financier', name: 'The Financier', text: 'You may hold up to 12 tokens.' },
  { id: 'salvager', name: 'The Salvager', text: 'Start with 2 Stardust. Cards you build from your reserve cost you 1 crystal less.' },
  { id: 'architect', name: 'The Architect', text: 'Whenever you build a Tier II card, take 1 crystal of its colour if the bank has one.' },
];

export const EVENTS = [
  { id: 'calm', name: 'Quiet Orbit', text: 'Nothing unusual happens.' },
  { id: 'calm2', name: 'Clear Skies', text: 'Nothing unusual happens.' },
  { id: 'solarWind', name: 'Solar Wind', text: 'Tier I cards cost 1 crystal less.' },
  { id: 'marketCrash', name: 'Refinery Boom', text: 'Building a Tier II card also gives you 1 Stardust.' },
  { id: 'ionStorm', name: 'Ion Storm', text: 'Nobody can reserve cards, but building a card gives back 1 of the crystals you paid, from the colour you paid most of.' },
  { id: 'goldRush', name: 'Stardust Rush', text: 'Reserving gives 2 Stardust instead of 1.' },
  { id: 'supplySurge', name: 'Supply Surge', text: 'You may take 2 crystals of one colour when the bank has only 2 or 3 of it.' },
  { id: 'embargo', name: 'Trade Embargo', text: 'Everyone\'s token limit is 1 lower.' },
  { id: 'bounty', name: 'Orbital Drift', text: 'When you reserve a card, also send 1 card of that tier from the board back into its deck. A new card takes its place.' },
  { id: 'luckyStrike', name: 'Lucky Strike', text: 'You may take 1 more different crystal than usual: 4 for most players, 5 if you can already take 4.' },
  { id: 'charterRush', name: 'Charter Rush', text: 'Charters that join you now give 2 extra points.' },
  { id: 'meteor', name: 'Meteor Shower', text: 'Taking 2 crystals of one colour also gives 1 Stardust.' },
];

// Contracts: three public goals. Every player who meets one at the end of
// their turn signs it and keeps its ability for the rest of the game. They
// give no points. `goal` is what you need, `text` is the ability.
export const CONTRACTS = [
  { id: 'fleet', name: 'Swarm Fleet', goal: 'Own 4 Tier I cards.', text: 'Tier I cards cost you 1 crystal less.' },
  { id: 'network', name: 'Station Network', goal: 'Own 3 Tier II cards.', text: 'Tier II cards cost you 1 crystal less.' },
  { id: 'deepCore', name: 'Deep Core Survey', goal: 'Own 2 bonuses in each of 3 colours.', text: 'Building a Tier III card gives you 2 Stardust.' },
  { id: 'spectrum', name: 'Full Spectrum', goal: 'Own a bonus of every colour.', text: 'You may take 4 different crystals instead of 3.' },
  { id: 'specialist', name: 'Specialist', goal: 'Own 3 white (Cryo Ice) cards.', text: 'When you take 2 crystals of one colour, take a 3rd one of it if the bank has one.' },
  { id: 'patronage', name: 'Patronage', goal: 'Own 3 blue (Plasma) cards.', text: 'You may reserve 1 more card at a time (only the first brings Stardust).' },
  { id: 'magnate', name: 'Magnate', goal: 'Own 3 red (Ferrite) cards.', text: 'Whenever you build a card, take 1 crystal of its colour if the bank has one.' },
];

// Citadels: an optional end-game module. Instead of racing to a points
// target, the first player to meet a citadel's requirement founds it and
// starts the final round. Every citadel needs some points plus something
// else. Several players may found the same citadel; each founds at most one.
// Requirement keys: pts (points), col ({colour: bonuses}), same (bonuses of
// any one colour), every (bonuses of every colour), tier ({tier: cards}),
// cards (cards in total), charters.
const CITADEL_GENERIC = [
  { key: 'monolith', name: 'Monolith Citadel', req: { pts: 16 } },
  { key: 'bastion', name: 'Bastion Citadel', req: { pts: 13, same: 4 } },
  { key: 'prism', name: 'Prism Citadel', req: { pts: 12, every: 2 } },
  { key: 'spire', name: 'Spire Citadel', req: { pts: 12, tier: { 3: 2 } } },
  { key: 'harbor', name: 'Harbor Citadel', req: { pts: 13, charters: 1 } },
  { key: 'warren', name: 'Warren Citadel', req: { pts: 11, cards: 12 } },
  { key: 'foundry', name: 'Foundry Citadel', req: { pts: 12, tier: { 2: 5 } } },
];

function buildCitadels() {
  const out = CITADEL_GENERIC.map(c => ({ ...c, id: c.key }));
  // One per colour: 3 bonuses of that colour and 2 of the colour two steps round the wheel.
  COLORS.forEach((color, ci) => {
    out.push({ id: `col-${color}`, key: 'colour', color, name: `${COLOR_INFO[color].adj} Citadel`,
      req: { pts: 11, col: { [color]: 3, [COLORS[rel(ci, 1)]]: 2 } } });
  });
  return out;
}

export const CITADELS = buildCitadels();
