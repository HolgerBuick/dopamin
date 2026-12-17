// Every text in English and German. Both dictionaries must have the same keys (a test checks it).
export const en = {
  tagline: 'One finger. Pure adrenaline.',
  play: 'PLAY', shop: 'Upgrades', back: 'Back', best: 'Best', runs: 'Runs',
  howto: 'Drag anywhere to move. Grab the sparks, dodge the red. Close calls fill your adrenaline – when it is full: OVERDRIVE.',
  sound: 'Sound', music: 'Music', vibrate: 'Vibration',
  lv: 'LV', levelUp: 'LEVEL {n}!', choose: 'Pick a power', reroll: '🎲 Reroll ({n})',
  rarity: { common: 'Common', rare: 'Rare', epic: 'Epic' },
  near: 'CLOSE!', shield: 'SHIELD!', go: 'GO!',
  adrenaline: 'ADRENALINE', overdriveBar: 'OVERDRIVE – SMASH THEM!', overdrive: 'OVERDRIVE!',
  milestones: { 10: 'Nice!', 25: 'On fire!', 50: 'Unstoppable!', 100: 'GODLIKE!', 200: 'DOPAMINE OVERLOAD!' },
  events: { swarm: 'SWARM!', goldrush: 'GOLD RUSH!', lasers: 'LASER STORM!', rings: 'SHOCKWAVES!', cage: 'THE CAGE – HOLD STILL!' },
  paused: 'Paused', resume: 'Resume', menu: 'Menu',
  gameOver: 'GAME OVER', time: 'Time', level: 'Level', maxCombo: 'Best combo', nearMisses: 'Close calls', smashed: 'Smashed',
  newRecord: 'NEW RECORD!', again: 'AGAIN!', owned: 'Level {n}/{m}', maxed: 'MAX',
  perks: {
    magnet: ['Magnet', 'Sparks fly to you from further away'],
    value: ['Brilliance', 'Sparks are worth 25% more'],
    near: ['Daredevil', 'Close calls count from further away'],
    adren: ['Adrenaline junkie', 'Adrenaline fills 25% faster'],
    combo: ['Long fuse', 'Your combo lasts longer'],
    xp: ['Fast learner', '20% more experience'],
    shield: ['Shield', '+1 shield charge that recharges'],
    gold: ['Gold fever', 'More golden sparks'],
    od: ['Overload', 'Overdrive lasts 1.5 s longer'],
    heart: ['Second heart', '+1 life'],
    nova: ['Nova', 'Getting hit blasts away everything around you'],
    chain: ['Chain reaction', 'Close calls: triple combo, double adrenaline'],
    midas: ['Midas', 'Twice the gold, worth twice as much'],
    warp: ['Time warp', 'Longer slow motion on close calls, overdrive +2 s'],
    split: ['Mitosis', 'Sparks sometimes split in two'],
  },
  meta: {
    shield: ['Starting shield', 'Start every run with a shield that recharges'],
    magnet: ['Base magnet', '+15% magnet reach'],
    value: ['Spark value', '+12% points per spark'],
    adren: ['Heartbeat', '+10% adrenaline'],
    luck: ['Luck', 'Rare and epic powers more often'],
    reroll: ['Reroll', 'Reroll the power choice once per run'],
    heart: ['Extra heart', 'Start every run with an extra life'],
  },
};

export const de = {
  tagline: 'Ein Finger. Pures Adrenalin.',
  play: 'SPIELEN', shop: 'Upgrades', back: 'Zurück', best: 'Rekord', runs: 'Runden',
  howto: 'Ziehe irgendwo, um dich zu bewegen. Schnapp dir die Funken, weich dem Roten aus. Knappe Ausweicher füllen dein Adrenalin – ist es voll: OVERDRIVE.',
  sound: 'Sound', music: 'Musik', vibrate: 'Vibration',
  lv: 'LV', levelUp: 'LEVEL {n}!', choose: 'Wähle eine Kraft', reroll: '🎲 Neu würfeln ({n})',
  rarity: { common: 'Gewöhnlich', rare: 'Selten', epic: 'Episch' },
  near: 'KNAPP!', shield: 'SCHILD!', go: 'LOS!',
  adrenaline: 'ADRENALIN', overdriveBar: 'OVERDRIVE – ZERSCHMETTERE SIE!', overdrive: 'OVERDRIVE!',
  milestones: { 10: 'Nett!', 25: 'Heiß!', 50: 'Unaufhaltsam!', 100: 'GÖTTLICH!', 200: 'DOPAMIN-ÜBERDOSIS!' },
  events: { swarm: 'SCHWARM!', goldrush: 'GOLDRAUSCH!', lasers: 'LASERSTURM!', rings: 'SCHOCKWELLEN!', cage: 'DER KÄFIG – HALT STILL!' },
  paused: 'Pause', resume: 'Weiter', menu: 'Menü',
  gameOver: 'GAME OVER', time: 'Zeit', level: 'Level', maxCombo: 'Beste Combo', nearMisses: 'Knappe Ausweicher', smashed: 'Zerschmettert',
  newRecord: 'NEUER REKORD!', again: 'NOCHMAL!', owned: 'Stufe {n}/{m}', maxed: 'MAX',
  perks: {
    magnet: ['Magnet', 'Funken fliegen dir von weiter weg zu'],
    value: ['Glanz', 'Funken sind 25 % mehr wert'],
    near: ['Draufgänger', 'Knappe Ausweicher zählen schon von weiter weg'],
    adren: ['Adrenalinjunkie', 'Adrenalin füllt sich 25 % schneller'],
    combo: ['Lange Lunte', 'Deine Combo hält länger'],
    xp: ['Schnelldenker', '20 % mehr Erfahrung'],
    shield: ['Schild', '+1 Schildladung, lädt sich wieder auf'],
    gold: ['Goldfieber', 'Mehr goldene Funken'],
    od: ['Überladung', 'Overdrive hält 1,5 s länger'],
    heart: ['Zweites Herz', '+1 Leben'],
    nova: ['Nova', 'Ein Treffer sprengt alles um dich herum weg'],
    chain: ['Kettenreaktion', 'Knappe Ausweicher: dreifache Combo, doppeltes Adrenalin'],
    midas: ['Midas', 'Doppelt so viel Gold, doppelt so viel wert'],
    warp: ['Zeitkrümmung', 'Längere Zeitlupe bei knappen Ausweichern, Overdrive +2 s'],
    split: ['Zellteilung', 'Funken teilen sich manchmal'],
  },
  meta: {
    shield: ['Startschild', 'Jede Runde mit einem Schild beginnen, der sich auflädt'],
    magnet: ['Grundmagnet', '+15 % Magnetreichweite'],
    value: ['Funkenwert', '+12 % Punkte pro Funke'],
    adren: ['Herzschlag', '+10 % Adrenalin'],
    luck: ['Glück', 'Seltene und epische Kräfte öfter'],
    reroll: ['Neu würfeln', 'Kräfte-Auswahl einmal pro Runde neu würfeln'],
    heart: ['Extraherz', 'Jede Runde mit einem Extraleben beginnen'],
  },
};

const get = (dict, key) => key.split('.').reduce((o, k) => (o == null ? o : o[k]), dict);

export function makeTr(lang) {
  const dict = lang === 'de' ? de : en;
  return (key, vars) => {
    let v = get(dict, key) ?? get(en, key) ?? key;
    v = String(v);
    if (vars) for (const [k, x] of Object.entries(vars)) v = v.replace('{' + k + '}', x);
    return v;
  };
}
