// The game modes: what differs between them, in one place. The rules (game.js), the start of a run (main.js), the
// over screen, the share screen and challenge links all read this table instead of asking `mode === …`.
//
//   overtime   – gets harder without end after TUNE.overtimeAt (every mode a run can go on for ever in)
//   calmStart  – hazards come less often and aim less for the first TUNE.openTime seconds
//   record     – the field of save.best its score record is kept in (null: no score record)
//   trend      – counted for 'getting better', 'stuck' tips and the run's personal bests of time/level/zone
//   mutators   – the player's chosen mutators apply
//   menu       – the screen "menu" goes back to after the run
//   banner     – text and tone at the start of a run (null: the screen says it itself)
//   share      – the text the share screen puts next to the link
//   link / chal – letter in a challenge link and the text shown to who opens it
//   sparkEvery, powerEvery – factors on how often sparks and power-ups come
//   zoneEvery, bountyEvery – seconds per zone; a bounty this often (0: only with the perk 'hunter')
//   bossRush   – one boss after another: a free power after each, an escape hurts
//   setup(run) – what the mode changes when a run is created
import { TUNE } from '../config.js';

const off = Infinity;
const base = {
  overtime: false, calmStart: false, record: null, trend: true, mutators: false, menu: 'title',
  banner: null, share: 'shareTextRun', link: 'n', chal: 'chalText', sparkEvery: 1, powerEvery: 1,
  zoneEvery: TUNE.zoneEvery, bountyEvery: 0, bossRush: false, setup: () => {},
};
const mode = (m) => Object.freeze({ ...base, ...m });

export const MODES = {
  normal: mode({ overtime: true, calmStart: true, record: 'score', mutators: true, banner: ['go', 'cyan'] }),
  // the same world for everybody today (the seed); its record is today's, kept in save.daily
  daily: mode({ overtime: true, calmStart: true, record: 'score', menu: 'today', banner: ['daily', 'cyan'], share: 'shareTextDaily', link: 'd', chal: 'chalTextDaily' }),
  // the weekly challenge: two set mutators, the same world all week (content/weekly.js)
  weekly: mode({ overtime: true, calmStart: true, record: 'score', menu: 'today', banner: ['weeklyTitle', 'cyan'], share: 'shareTextWeekly', link: 'w', chal: 'chalTextWeekly' }),
  // boss rush: one boss after another, a free power after each, no zones or events; a boss that escapes hurts
  rush: mode({
    overtime: true, record: 'rush', bossRush: true, banner: ['rushGo', 'red'], share: 'shareTextRush', link: 'r', chal: 'chalTextRush',
    setup: (run) => { run.bossT = TUNE.rushFirst; run.evT = run.zoneT = off; },
  }),
  // 60 s score attack from a hot start: more sparks and power-ups, short zones, bounties
  blitz: mode({
    record: 'blitz', trend: false, banner: ['blitzGo', 'gold'], share: 'shareTextBlitz', link: 'b', chal: 'chalTextBlitz',
    sparkEvery: 0.55, powerEvery: 0.4, zoneEvery: TUNE.blitzZone, bountyEvery: TUNE.blitzBounty,
    setup: (run) => {
      run.limit = TUNE.blitzTime; run.t = run.t0 = TUNE.blitzT0; run.paceT = run.t + TUNE.paceStep; run.trackT = run.t;
      run.zoneT = TUNE.blitzZone; run.bossT = off; run.powT = 2; run.evT = 8; run.bountyT = 5;
    },
  }),
  // a journey stage (content/journey.js sets it up: goal, zone, hazards, bosses)
  journey: mode({ menu: 'journey' }),
  // the training (content/tutorial.js) sends everything itself: nothing comes on its own, no levels
  tutorial: mode({
    setup: (run) => {
      run.pendingLevels = run.startPicks = run.revives = 0; run.xpNext = Infinity; run.missions = [];
      run.evT = run.zoneT = run.bossT = run.powT = run.hzT = off;
    },
  }),
};

export const modeOf = (run) => MODES[run?.mode] || MODES.normal;
