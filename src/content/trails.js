// What the player leaves behind while moving, bought with crystals (shop → Style). Drawn by `style` in
// render.js (playerGlow) in the colour of the skin. Text: trails.<id> in i18n.js.
export const TRAILS = [
  { id: 'glow', cost: 0, icon: '✨' },
  { id: 'comet', cost: 300, icon: '☄️' },
  { id: 'pixel', cost: 450, icon: '👾' },
  { id: 'bolt', cost: 700, icon: '⚡' },
  { id: 'stars', cost: 900, icon: '⭐' },
];
export const TRAIL_BY_ID = Object.fromEntries(TRAILS.map((t) => [t.id, t]));
