// What the player leaves behind while moving, bought with crystals (shop → Style). Drawn by `style` in
// render.js (playerGlow) in the colour of the skin. Text: trails.<id> in i18n.js.
// With `level` instead of a price the trail is a reward of that player level (content/ranks.js).
export const TRAILS = [
  { id: 'glow', cost: 0, icon: '✨' },
  { id: 'comet', cost: 300, icon: '☄️' },
  { id: 'pixel', cost: 450, icon: '👾' },
  { id: 'bolt', cost: 700, icon: '⚡' },
  { id: 'stars', cost: 900, icon: '⭐' },
  { id: 'ribbon', cost: 1100, icon: '🎀' },
  { id: 'bubbles', cost: 1300, icon: '🫧' },
  { id: 'flame', level: 5, icon: '🔥' },
];
export const TRAIL_BY_ID = Object.fromEntries(TRAILS.map((t) => [t.id, t]));
