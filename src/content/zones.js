// The run moves through zones: every TUNE.zoneEvery seconds the screen is swept clean, the colours change, the
// music starts a new song and the mix of hazards shifts. After the last zone they come round again.
// bg / grid: 'r,g,b' colours of the background and its grid; weights: factors on HAZARDS weights.
// Text: zones.<id> in i18n.js.
export const ZONES = [
  { id: 'neon', bg: '11,7,22', grid: '140,90,255', weights: {} },
  { id: 'inferno', bg: '26,8,6', grid: '255,110,40', weights: { chaser: 2, bouncer: 1.6 } },
  { id: 'abyss', bg: '3,10,28', grid: '40,170,255', weights: { laser: 1.8, ring: 1.6, drifter: 0.7, mine: 1.8 } },
  { id: 'toxic', bg: '5,20,10', grid: '110,255,90', weights: { orbiter: 2.2, chaser: 1.4, snake: 2, splitter: 1.8 } },
  { id: 'void', bg: '18,4,22', grid: '255,60,200', weights: { giant: 2, bouncer: 2, orbiter: 1.5, splitter: 1.5 } },
  { id: 'storm', bg: '6,12,26', grid: '190,215,255', weights: { laser: 1.6, bouncer: 1.8, chaser: 1.5, ring: 1.3, wall: 2.5 } },
];
export const zoneOf = (i) => ZONES[i % ZONES.length];
