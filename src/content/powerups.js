// Power-ups lie on the field now and then (TUNE.powerEvery); touching one starts it. `time` > 0: it lasts that
// many seconds (longer with the upgrade 'power'), read in game.js as run.buffs[id]; time 0: it happens at once.
// Text: powerups.<id> in i18n.js.
export const POWERUPS = [
  { id: 'magnet', icon: '🧲', color: '255,80,140', time: 7, weight: 1 },    // pulls every spark on the screen
  { id: 'slow', icon: '⏳', color: '120,200,255', time: 5, weight: 1 },     // the world at half speed
  { id: 'double', icon: '⭐', color: '255,210,63', time: 8, weight: 1 },    // double points
  { id: 'bubble', icon: '🫧', color: '125,249,255', time: 0, weight: 0.8 }, // one extra shield
  { id: 'bomb', icon: '💥', color: '255,140,40', time: 0, weight: 0.7 },    // blasts everything near away
  { id: 'ghost', icon: '👻', color: '200,190,255', time: 5, weight: 0.7 },  // you pass through everything (close calls)
  { id: 'rain', icon: '🌧️', color: '255,210,63', time: 0, weight: 0.8 },   // golden sparks rain down
];
export const POWER_BY_ID = Object.fromEntries(POWERUPS.map((p) => [p.id, p]));
