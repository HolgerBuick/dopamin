// Looks for the player's core, bought with crystals. `glow` is an 'r,g,b' colour; `rainbow` cycles colours,
// `sparkle` leaves glitter in the trail. Text: skins.<id> in i18n.js.
export const SKINS = [
  { id: 'classic', cost: 0, core: '#ffffff', glow: '125,249,255' },
  { id: 'ember', cost: 150, core: '#fff1d6', glow: '255,140,40' },
  { id: 'toxic', cost: 250, core: '#f2ffe0', glow: '120,255,60' },
  { id: 'ghost', cost: 400, core: '#ffffff', glow: '210,210,255', sparkle: true },
  { id: 'royal', cost: 600, core: '#ffe680', glow: '170,90,255', sparkle: true },
  { id: 'rainbow', cost: 1000, core: '#ffffff', glow: '255,80,160', rainbow: true },
];
export const SKIN_BY_ID = Object.fromEntries(SKINS.map((s) => [s.id, s]));
