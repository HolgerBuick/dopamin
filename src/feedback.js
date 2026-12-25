// What the rules report (run.out) turned into sound, vibration and banners.
import { modeOf } from './content/modes.js';
import { text as fxText } from './fx.js';
import { fmt } from './util.js';

// ui: tr, audio, vib, banner, slowMo, meet, missionDone, journey; run and screen (getters)
export function createFeedback(ui) {
  const { tr, audio, vib, banner, slowMo, meet, missionDone } = ui;
  let warnAt = 0;
  const later = (ms, fn) => setTimeout(fn, ms);

  const on = {
    spark: (e) => { audio.sfx.spark(e.combo, e.gold); vib(e.gold ? [10, 30, 10] : 5); },
    near: () => { audio.sfx.near(); vib(18); },
    dash: () => { audio.sfx.dash(); vib(10); },
    smash: () => { audio.sfx.smash(); vib(12); },
    shield: () => { audio.sfx.shield(); vib([30, 30, 30]); },
    shieldUp: (e, run) => {
      audio.sfx.shieldUp();
      // the shield is back after a stretch on the last life without one (the heartbeat): tension, then relief
      if (run.player.lives === 1 && run.player.shield === 1 && run.mode !== 'tutorial') { banner(tr('clutch'), 'cyan', true); vib([20, 40, 60]); }
    },
    hit: () => { audio.sfx.hit(); vib(150); slowMo(0.35, 0.35); },
    od: () => { audio.sfx.od(); vib([40, 30, 40, 30, 120]); banner(tr('overdrive'), 'gold'); },
    odEnd: () => audio.sfx.odEnd(),
    levelup: () => { audio.sfx.levelUp(); vib(40); },
    milestone: (e, run) => {
      audio.sfx.milestone(); vib(e.first ? 30 : 12);
      if (e.first) banner(tr('milestones.' + e.n), 'gold');
      else fxText(run.fx, run.player.x, run.player.y - 40, tr('milestones.' + e.n), '#ffd23f', 18); // seen before in this run: small, at the figure
    },
    event: (e) => { audio.sfx.alarm(); banner(tr('events.' + e.id), e.id === 'goldrush' || e.id === 'bounty' ? 'gold' : 'red'); },
    bountyCaught: (e) => { audio.sfx.bounty(); vib([20, 30, 20, 30, 80]); banner(tr('bountyCaught', { n: fmt(e.pts) }), 'gold'); },
    bountyGone: () => { audio.sfx.comboLost(); banner(tr('bountyGone'), '', true); },
    timeUp: () => { audio.sfx.timeUp(); vib([60, 40, 120]); banner(tr('timeUp'), 'cyan'); },
    boss: (e) => {
      audio.sfx.bossIn(); vib([80, 60, 80, 60, 200]); meet(e.id);
      banner(tr('bossIn', { name: tr('bosses.' + e.id) }), 'red');
      later(1500, () => { if (ui.run?.boss && ui.screen === 'play') banner(tr('bossHint'), 'cyan'); });
    },
    bossHit: () => { audio.sfx.bossHit(); vib(40); },
    powerSpawn: (e) => { audio.sfx.powerSpawn(); meet(e.id); },
    bossCharge: () => { audio.sfx.charge(); vib(60); },
    bossBlink: () => { audio.sfx.blink(); vib(30); },
    split: () => audio.sfx.split(),
    dashRefund: () => audio.sfx.refund(),
    bossDown: (e, run) => { run.breakNow = true; slowMo(1, 0.15); audio.sfx.bossDown(); vib([60, 40, 60, 40, 60, 40, 250]); banner(tr('bossDown'), 'gold'); },
    bossGone: (e, run) => { const rush = modeOf(run).bossRush; audio.sfx.comboLost(); banner(tr(rush ? 'bossGoneRush' : 'bossGone'), rush ? 'red' : ''); },
    bossPerk: () => audio.sfx.levelUp(),
    star: (e, run) => {
      const { goalText, starStr } = ui.journey;
      audio.sfx.pick(e.n === 3 ? 'legendary' : 'epic'); vib([20, 30, 20, 30, 60]);
      banner(e.n < 3 ? `${starStr(e.n)} · ${goalText(run.stage, e.n)}` : starStr(3), 'gold');
    },
    win: () => { audio.sfx.record(); vib([40, 40, 40, 40, 160]); later(500, () => banner(tr('stageWon'), 'gold')); },
    revive: () => { slowMo(0.9, 0.25); audio.sfx.bossDown(); vib([60, 40, 60, 40, 200]); banner(tr('revive'), 'gold'); },
    mission: (e) => missionDone(e.mission),
    overtime: () => { audio.sfx.timeUp(); vib([80, 60, 80, 60, 200]); banner(tr('overtime'), 'red'); },
    zone: (e, run) => { run.breakNow = true; audio.sfx.zone(); vib([50, 40, 50, 40, 150]); banner(tr('zoneIn', { n: e.zone + 1, name: tr('zones.' + e.id) }), 'cyan'); },
    power: (e) => { audio.sfx.power(); vib([20, 30, 40]); banner(tr('powerups.' + e.id), 'gold', true); },
    powerEnd: () => audio.sfx.odEnd(),
    warn: () => { const now = performance.now(); if (now - warnAt > 150) { warnAt = now; audio.sfx.warn(); } },
    laser: () => audio.sfx.laser(),
    boom: () => audio.sfx.boom(),
    nova: () => { audio.sfx.nova(); vib(80); },
    comboLost: () => audio.sfx.comboLost(),
    death: () => { audio.sfx.death(); vib([100, 50, 300]); },
  };

  return function handle(run) {
    for (const e of run.out) on[e.type]?.(e, run);
    run.out.length = 0;
  };
}
