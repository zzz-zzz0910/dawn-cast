// Dawn Cast — the lake's inhabitants, the tackle shop's shelves, and small
// numeric helpers shared by the scene painter and the game logic.

export const W = 1280;
export const H = 800;
export const WATER_Y = 512;          // the surface line, in canvas pixels
export const DOCK_X = 268;           // where the angler stands
export const DAY_SECONDS = 150;      // one dawn-to-dusk day of real time
export const GOAL_COINS = 600;       // lifetime earnings that make a legend

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);

// A tiny seeded RNG so ?seed= renders the same lake every time (screenshots).
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// depth: how far out (0 shore .. 1 deep) the species prefers to bite.
// dusk: 0 = any hour, 1 = only near last light. price is coins per kilo.
export const SPECIES = [
  { id: 'minnow', name: 'Reed Minnow',  rarity: 'common',    depth: 0.05, dusk: 0.0,
    kg: [0.08, 0.35], price: 14,  strength: 0.25, body: '#9fd8c9', belly: '#e8f6ee', fin: '#5da88f', stripe: '#6fbfa6' },
  { id: 'perch',  name: 'Sunperch',     rarity: 'common',    depth: 0.25, dusk: 0.0,
    kg: [0.3, 1.1],   price: 22,  strength: 0.4,  body: '#f2b04e', belly: '#ffe3ae', fin: '#d97f2e', stripe: '#b85c1e' },
  { id: 'trout',  name: 'Amber Trout',  rarity: 'uncommon',  depth: 0.45, dusk: 0.2,
    kg: [0.6, 2.4],   price: 38,  strength: 0.6,  body: '#c97b4a', belly: '#f6ddba', fin: '#8f4f28', stripe: '#7c3f1d' },
  { id: 'carp',   name: 'Mist Carp',    rarity: 'uncommon',  depth: 0.55, dusk: 0.1,
    kg: [1.2, 4.5],   price: 30,  strength: 0.75, body: '#8fa3b8', belly: '#dfe9f2', fin: '#5d748c', stripe: '#71879e' },
  { id: 'pike',   name: 'Violet Pike',  rarity: 'rare',      depth: 0.7,  dusk: 0.4,
    kg: [1.5, 5.5],   price: 64,  strength: 1.0,  body: '#7a5fa8', belly: '#d9c8f2', fin: '#4e3678', stripe: '#5d4390' },
  { id: 'eel',    name: 'Moon Eel',     rarity: 'rare',      depth: 0.8,  dusk: 1.0,
    kg: [0.8, 3.0],   price: 92,  strength: 0.9,  body: '#3d4a7a', belly: '#aebfe8', fin: '#232c52', stripe: '#8fa5dd' },
  { id: 'koi',    name: 'Golden Koi',   rarity: 'epic',      depth: 0.9,  dusk: 0.5,
    kg: [1.0, 3.8],   price: 150, strength: 1.15, body: '#ffc93c', belly: '#fff0bd', fin: '#e08a00', stripe: '#d97a06' },
  { id: 'king',   name: 'The Old King', rarity: 'legendary', depth: 1.0,  dusk: 0.8,
    kg: [6.0, 12.0],  price: 220, strength: 1.5,  body: '#b8433a', belly: '#f2c9a0', fin: '#6e2019', stripe: '#e8b34b' },
];

export const RARITY_COLOR = {
  common: '#b8c9bd', uncommon: '#7fd08c', rare: '#6db3f2',
  epic: '#c792ff', legendary: '#ffb03a',
};

// Each shelf: levels bought in order. effect(level) is read by the logic.
export const SHOP = [
  { id: 'rod', name: 'Rod', icon: 'rod',
    levels: [
      { name: 'Bamboo Rod',    price: 0,   note: 'the family bamboo' },
      { name: 'Willow Rod',    price: 60,  note: 'reels 25% faster, line holds more' },
      { name: 'Carbon Rod',    price: 160, note: 'reels 55% faster, far stronger line' },
      { name: 'Moonwood Rod',  price: 380, note: 'reels twice as fast, near-unbreakable' },
    ] },
  { id: 'bait', name: 'Bait', icon: 'bait',
    levels: [
      { name: 'Bread Crumbs',  price: 0,   note: 'the minnows approve' },
      { name: 'Garden Worms',  price: 45,  note: 'bites come sooner' },
      { name: 'Honey Dough',   price: 130, note: 'sooner still, rarer visitors' },
      { name: 'Starlight Lure', price: 320, note: 'the deep ones cannot resist' },
    ] },
  { id: 'lantern', name: 'Lantern', icon: 'lantern',
    levels: [
      { name: 'No Lantern',    price: 0,   note: 'home at dusk' },
      { name: 'Paper Lantern', price: 50,  note: '+35s of evening light' },
      { name: 'Brass Lantern', price: 140, note: '+75s, moon eels stir' },
      { name: 'Firefly Jar',   price: 300, note: '+120s under the stars' },
    ] },
];

export const rodStats = (lvl) => ({
  reel: [1, 1.25, 1.55, 2.0][lvl],
  tensionCap: [100, 118, 140, 170][lvl],
});
export const baitStats = (lvl) => ({
  biteSpeed: [1, 1.35, 1.8, 2.4][lvl],
  rarityBoost: [0, 0.35, 0.8, 1.4][lvl],
});
export const lanternSeconds = (lvl) => [0, 35, 75, 120][lvl];

// Pick what bites: depth of the cast and the hour bend the odds.
export function rollSpecies(rng, depth01, dayT, baitLvl) {
  const boost = baitStats(baitLvl).rarityBoost;
  let total = 0;
  const weights = SPECIES.map((sp) => {
    const depthFit = Math.exp(-Math.pow((depth01 - sp.depth) * 2.1, 2));
    const duskFit = sp.dusk === 0 ? 1 : 0.12 + Math.pow(clamp((dayT - 0.55) / 0.45, 0, 1), 1.5) * sp.dusk * 2.2;
    const base = { common: 46, uncommon: 26, rare: 11, epic: 4.2, legendary: 1.1 }[sp.rarity];
    const w = base * (0.15 + depthFit) * duskFit * (1 + boost * (sp.rarity === 'common' ? 0 : 0.9));
    total += w;
    return w;
  });
  let r = rng() * total;
  for (let i = 0; i < SPECIES.length; i++) {
    r -= weights[i];
    if (r <= 0) return SPECIES[i];
  }
  return SPECIES[0];
}

export function rollWeight(rng, sp) {
  const t = Math.pow(rng(), 1.6);           // most fish modest, a few whoppers
  return lerp(sp.kg[0], sp.kg[1], t);
}

export const fishValue = (sp, kg) => Math.max(1, Math.round(sp.price * kg));
export const fmtKg = (kg) => (kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(2)} kg`);
