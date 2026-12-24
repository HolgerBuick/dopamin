// Powers offered on level-up during a run (pick 1 of 3). `mod(m)` changes the run's numbers (see BASE in
// config.js) once per level taken; `gain(run)` runs once when picked. Texts: perks.<id> in i18n.js.
export const PERKS = [
  { id: 'magnet', rarity: 'common', max: 5, icon: '🧲', mod: (m) => { m.magnet *= 1.3; } },
  { id: 'value', rarity: 'common', max: 8, icon: '💎', mod: (m) => { m.value *= 1.25; } },
  { id: 'near', rarity: 'common', max: 5, icon: '😬', mod: (m) => { m.near += 8; } },
  { id: 'adren', rarity: 'common', max: 5, icon: '💉', mod: (m) => { m.adren *= 1.25; } },
  { id: 'combo', rarity: 'common', max: 5, icon: '⛓️', mod: (m) => { m.comboWin += 0.6; } },
  { id: 'xp', rarity: 'common', max: 5, icon: '📈', mod: (m) => { m.xp *= 1.2; } },
  { id: 'dash', rarity: 'common', max: 3, icon: '💨', mod: (m) => { m.dashCd *= 0.75; } },
  { id: 'shield', rarity: 'rare', max: 3, icon: '🛡️', mod: (m) => { m.shieldMax += 1; }, gain: (run) => { run.player.shield++; } },
  { id: 'gold', rarity: 'rare', max: 4, icon: '🌟', mod: (m) => { m.gold += 0.04; } },
  { id: 'od', rarity: 'rare', max: 4, icon: '⚡', mod: (m) => { m.odTime += 1.5; } },
  { id: 'slowfield', rarity: 'rare', max: 1, icon: '⏱️', mod: (m) => { m.fieldSlow = Math.max(m.fieldSlow, 0.35); m.fieldR = Math.max(m.fieldR, 110); } },
  { id: 'lucky', rarity: 'rare', max: 2, icon: '🍀', mod: (m) => { m.powerRate *= 1.35; m.powerTime *= 1.2; } },
  { id: 'heart', rarity: 'rare', max: 2, icon: '❤️', mod: () => {}, gain: (run) => { run.player.lives++; } },
  { id: 'nova', rarity: 'epic', max: 1, icon: '💥', mod: (m) => { m.nova = 1; } },
  { id: 'chain', rarity: 'epic', max: 1, icon: '🔗', mod: (m) => { m.chain = 1; } },
  { id: 'midas', rarity: 'epic', max: 1, icon: '👑', mod: (m) => { m.gold *= 2; m.goldMult *= 2; } },
  { id: 'warp', rarity: 'epic', max: 1, icon: '⏳', mod: (m) => { m.warp = 1; m.odTime += 2; } },
  { id: 'split', rarity: 'epic', max: 1, icon: '✨', mod: (m) => { m.split = 1; } },
  { id: 'orbit', rarity: 'epic', max: 1, icon: '🛰️', mod: (m) => { m.orbits = Math.max(m.orbits, 1); } },
  { id: 'hunter', rarity: 'epic', max: 1, icon: '🎯', mod: (m) => { m.hunter = 1; } },
  // Legendary: only offered when the perks in `needs` are taken – and then always among the three choices.
  { id: 'supernova', rarity: 'legendary', max: 1, icon: '☀️', needs: ['nova', 'od'], mod: (m) => { m.superNova = 1; m.odTime += 2; } },
  { id: 'goldenTouch', rarity: 'legendary', max: 1, icon: '🤑', needs: ['midas', 'magnet'], mod: (m) => { m.goldenTouch = 1; } },
  { id: 'phantom', rarity: 'legendary', max: 1, icon: '👻', needs: ['dash', 'warp'], mod: (m) => { m.dashCd *= 0.5; m.phantom = 1; } },
  { id: 'unbroken', rarity: 'legendary', max: 1, icon: '🔗', needs: ['chain', 'combo'], mod: (m) => { m.comboKeep = 0.5; } },
  { id: 'sentinel', rarity: 'legendary', max: 1, icon: '🪐', needs: ['orbit', 'shield'], mod: (m) => { m.orbits = 3; m.orbitCd = 1.6; } },
  { id: 'stasis', rarity: 'legendary', max: 1, icon: '🧊', needs: ['slowfield', 'near'], mod: (m) => { m.fieldSlow = 0.65; m.fieldR = 150; } },
  { id: 'jackpot', rarity: 'legendary', max: 1, icon: '🎰', needs: ['lucky', 'gold'], mod: (m) => { m.jackpot = 1; } },
  { id: 'slipstream', rarity: 'legendary', max: 1, icon: '🌬️', needs: ['dash', 'near'], mod: (m) => { m.dashRefund = 1; } },
  { id: 'meltdown', rarity: 'legendary', max: 1, icon: '🌋', needs: ['od', 'adren'], mod: (m) => { m.odBlast = 1; m.odTime += 1; } },
  { id: 'heist', rarity: 'legendary', max: 1, icon: '🏦', needs: ['hunter', 'midas'], mod: (m) => { m.heist = 1; } },
  { id: 'cascade', rarity: 'legendary', max: 1, icon: '🌊', needs: ['split', 'value'], mod: (m) => { m.cascade = 1; } },
  { id: 'aegis', rarity: 'legendary', max: 1, icon: '🏛️', needs: ['shield', 'heart'], mod: (m) => { m.shieldMax += 1; m.shieldRegen *= 0.5; }, gain: (run) => { run.player.shield++; } },
];

export const PERK_BY_ID = Object.fromEntries(PERKS.map((p) => [p.id, p]));
export const RARITY_WEIGHT = { common: 60, rare: 28, epic: 6, legendary: 0 };
