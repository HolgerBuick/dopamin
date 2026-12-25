// Play test with a human-like player (node only): the bot from bot.js, but it only reacts every DECIDE seconds,
// only sees a hazard REACT seconds after it came on the screen, and does not always find the dash in time.
// It prints what a run feels like: how long runs last, what hits the player and how much warning there was,
// how often something rewarding happens and how often a banner or card interrupts.
// Run: node tools/playtest.js [runs=30] [skill=normal|novice|good]
import { fileURLToPath } from 'node:url';
import { createRun, step } from '../src/game.js';
import { lexOf } from '../src/content/lexicon.js';
import { botStep } from './bot.js';
import { createBannerQueue } from '../src/banners.js';
import { TUNE } from '../src/config.js';

const SKILL = {
  novice: { decide: 0.22, react: 0.3, dash: 0.3 },
  normal: { decide: 0.16, react: 0.22, dash: 0.55 },
  good: { decide: 0.1, react: 0.16, dash: 0.8 },
};
// events that show a big banner (feedback.js); a repeated combo mark, a power-up and a lost bounty only show when
// no other banner is being read, and are not counted. They go through the game's own queue (src/banners.js).
const BANNER = ['od', 'milestone', 'event', 'bountyCaught', 'timeUp', 'boss', 'bossDown', 'bossGone', 'star', 'win', 'revive', 'mission', 'overtime', 'zone'];
// moments that feel like a reward
const REWARD = ['levelup', 'od', 'power', 'milestone', 'bossDown', 'bountyCaught'];

export function playtest({ seed = 1, skill = 'normal', meta = {}, mode = 'normal', maxTime = 600 } = {}) {
  const sk = SKILL[skill], dt = 1 / 60;
  const run = createRun({ seed, meta, mode });
  let rnd = seed * 9301 + 49297;
  const rand = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280);
  const seen = new Map(); // hazard → run time it came on the screen
  const out = { hits: [], banners: [], asked: 0, rewards: [], levelups: 0, levelTimes: [], quiet: [], time: 0, firstHit: null };
  let decideT = 0, wall = 0;
  const banners = createBannerQueue((b) => out.banners.push({ t: wall, type: b.txt }));
  while (!run.over && wall < maxTime) {
    for (const h of run.hazards) {
      if (seen.has(h)) continue;
      const on = h.kind !== 'body' || (h.x > -h.r && h.x < run.W + h.r && h.y > -h.r && h.y < run.H + h.r);
      // a mine's blast was announced by the mine itself (fuse and dashed circle)
      if (on) seen.set(h, seen.get(h.of) ?? wall);
    }
    if ((decideT -= dt) <= 0) {
      decideT = sk.decide;
      const all = run.hazards;
      run.hazards = all.filter((h) => seen.has(h) && wall - seen.get(h) >= sk.react);
      const cd = run.dashCd;
      if (rand() > sk.dash) run.dashCd = Math.max(cd, 0.01); // missed the moment for a dash
      botStep(run);
      if (run.dashCd === 0.01) run.dashCd = cd;
      run.hazards = all.concat(run.hazards.filter((h) => !all.includes(h)));
    }
    const p = run.player, before = p.shield + p.lives, hitBefore = new Set(run.hazards.filter((h) => h.hit));
    step(run, dt);
    wall += dt;
    banners.tick(wall);
    for (const e of run.out) {
      if (BANNER.includes(e.type) && !(e.type === 'milestone' && !e.big)) { out.asked++; banners.push({ txt: e.type }, wall); }
      if (REWARD.includes(e.type) || (e.type === 'spark' && e.gold)) out.rewards.push({ t: wall, type: e.type });
      if (e.type === 'levelup') { out.levelups++; out.levelTimes.push(wall); }
    }
    run.out.length = 0;
    if (run.quiet >= TUNE.quietPick && (!out.quiet.length || wall - out.quiet[out.quiet.length - 1] > 1)) out.quiet.push(wall); // quiet moments (power cards may open)
    if (p.shield + p.lives < before || run.over) {
      const h = run.hazards.find((x) => x.hit && !hitBefore.has(x)) || null;
      const warn = h && seen.has(h) ? wall - seen.get(h) : null;
      out.hits.push({ t: wall, what: h ? lexOf(h) : run.lastHit, warn, top: h ? h.y < 110 : false });
      out.firstHit ??= wall;
    }
  }
  out.time = wall;
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const N = +process.argv[2] || 30, skill = process.argv[3] || 'normal';
  const res = Array.from({ length: N }, (_, i) => playtest({ seed: 100 + i, skill }));
  const q = (arr, k) => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor((s.length - 1) * k)]; };
  const times = res.map((r) => r.time);
  console.log(`${N} runs, ${skill} player, no upgrades`);
  console.log(`run length s: min ${q(times, 0).toFixed(0)}  25% ${q(times, 0.25).toFixed(0)}  median ${q(times, 0.5).toFixed(0)}  75% ${q(times, 0.75).toFixed(0)}  max ${q(times, 1).toFixed(0)}`);
  console.log(`first hit s: median ${q(res.map((r) => r.firstHit ?? r.time), 0.5).toFixed(1)}`);
  const hits = res.flatMap((r) => r.hits);
  const by = {};
  for (const h of hits) by[h.what] = (by[h.what] || 0) + 1;
  console.log('hits by cause:', Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
  const warned = hits.filter((h) => h.warn != null).map((h) => h.warn);
  console.log(`warning before a hit s: 10% ${q(warned, 0.1).toFixed(2)}  median ${q(warned, 0.5).toFixed(2)}  · under 0.5 s: ${Math.round((warned.filter((w) => w < 0.5).length / warned.length) * 100)} %  · from under the HUD: ${hits.filter((h) => h.top).length}`);
  const mins = res.reduce((a, r) => a + r.time / 60, 0);
  const bannerCount = {};
  for (const b of res.flatMap((r) => r.banners)) bannerCount[b.type] = (bannerCount[b.type] || 0) + 1;
  console.log(`banners per minute: ${(res.reduce((a, r) => a + r.banners.length, 0) / mins).toFixed(1)} (${Object.entries(bannerCount).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / mins).toFixed(1)}`).join(', ')})`);
  // asked for while too many were waiting, or too late by their turn
  const asked = res.reduce((a, r) => a + r.asked, 0), shown = res.reduce((a, r) => a + r.banners.length, 0);
  console.log(`banners left out as the screen was busy: ${Math.round((1 - shown / Math.max(1, asked)) * 100)} %`);
  console.log(`level-ups per minute: ${(res.reduce((a, r) => a + r.levelups, 0) / mins).toFixed(1)}`);
  // the longest stretch without a reward moment, per run (from the start)
  const gaps = res.map((r) => { let last = 0, g = 0; for (const x of r.rewards) { g = Math.max(g, x.t - last); last = x.t; } return Math.max(g, r.time - last); });
  console.log(`longest wait for a reward s: median ${q(gaps, 0.5).toFixed(0)}  max ${q(gaps, 1).toFixed(0)}`);
  const firstR = res.map((r) => r.rewards[0]?.t ?? r.time);
  console.log(`first reward moment s: median ${q(firstR, 0.5).toFixed(1)}`);
}
