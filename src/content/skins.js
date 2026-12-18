// Looks for the player's core, bought with crystals. `glow` is an 'r,g,b' colour; `rainbow` cycles colours,
// `sparkle` leaves glitter in the trail. Text: skins.<id> in i18n.js.
// With `level` instead of a price the skin is a reward of that player level (content/ranks.js).
export const SKINS = [
  { id: 'classic', cost: 0, core: '#ffffff', glow: '125,249,255' },
  { id: 'ember', cost: 150, core: '#fff1d6', glow: '255,140,40' },
  { id: 'toxic', cost: 250, core: '#f2ffe0', glow: '120,255,60' },
  { id: 'ghost', cost: 400, core: '#ffffff', glow: '210,210,255', sparkle: true },
  { id: 'royal', cost: 600, core: '#ffe680', glow: '170,90,255', sparkle: true },
  { id: 'rainbow', cost: 1000, core: '#ffffff', glow: '255,80,160', rainbow: true },
  { id: 'ice', cost: 1200, core: '#eafcff', glow: '150,230,255', sparkle: true },
  { id: 'sunset', cost: 1500, core: '#fff0e0', glow: '255,100,80' },
  { id: 'void', cost: 2000, core: '#1a0030', glow: '200,60,255', sparkle: true }, // a dark core in a violet glow
  { id: 'nova', level: 10, core: '#ffffff', glow: '255,255,255', sparkle: true },
  { id: 'plasma', level: 20, core: '#d8f4ff', glow: '60,120,255', sparkle: true },
  { id: 'legend', level: 30, core: '#fff3b0', glow: '255,190,40', sparkle: true },
];
export const SKIN_BY_ID = Object.fromEntries(SKINS.map((s) => [s.id, s]));
