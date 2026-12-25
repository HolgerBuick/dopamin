// Everything a player meets in runs: hazards, boss bullets, bosses and power-ups. The first time one shows up, a
// small card says what it is and how to deal with it (ui/meet.js); the trophy screen lists them all, and the
// over screen names what got you. Text: lex.<id> = [name, tip] in i18n.js.
export const LEXICON = [
  { id: 'drifter', icon: '🔴', kind: 'hazard' }, { id: 'chaser', icon: '🔺', kind: 'hazard' }, { id: 'zigzag', icon: '🪀', kind: 'hazard' },
  { id: 'laser', icon: '📏', kind: 'hazard' }, { id: 'ring', icon: '⭕', kind: 'hazard' },
  { id: 'bouncer', icon: '🟧', kind: 'hazard' }, { id: 'swarm', icon: '🐝', kind: 'hazard' },
  { id: 'meteor', icon: '☄️', kind: 'hazard' }, { id: 'mine', icon: '💣', kind: 'hazard' },
  { id: 'giant', icon: '🟣', kind: 'hazard' }, { id: 'splitter', icon: '💠', kind: 'hazard' }, { id: 'wall', icon: '🧱', kind: 'hazard' },
  { id: 'orbiter', icon: '🌀', kind: 'hazard' }, { id: 'snake', icon: '🐍', kind: 'hazard' },
  { id: 'bounty', icon: '💰', kind: 'hazard' }, { id: 'bullet', icon: '🔸', kind: 'hazard' },
  { id: 'seeker', icon: '🎯', kind: 'hazard' },
  { id: 'warden', icon: '🛡️', kind: 'boss' }, { id: 'spinner', icon: '🌪️', kind: 'boss' },
  { id: 'hydra', icon: '🐉', kind: 'boss' }, { id: 'weaver', icon: '🕸️', kind: 'boss' },
  { id: 'prism', icon: '🔷', kind: 'boss' }, { id: 'queen', icon: '👑', kind: 'boss' },
  { id: 'tempest', icon: '⛈️', kind: 'boss' }, { id: 'eclipse', icon: '🌑', kind: 'boss' },
  { id: 'magnet', icon: '🧲', kind: 'power' }, { id: 'slow', icon: '⏳', kind: 'power' },
  { id: 'double', icon: '⭐', kind: 'power' }, { id: 'bubble', icon: '🫧', kind: 'power' },
  { id: 'bomb', icon: '💥', kind: 'power' }, { id: 'ghost', icon: '👻', kind: 'power' },
  { id: 'rain', icon: '🌧️', kind: 'power' },
];
export const LEX_BY_ID = Object.fromEntries(LEXICON.map((x) => [x.id, x]));
// the entry a hazard on the field belongs to
export const lexOf = (h) => (h.bounty ? 'bounty' : LEX_BY_ID[h.type] ? h.type : 'drifter');
// not announced: the training already shows it
export const NO_HINT = ['drifter'];
