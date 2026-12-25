// Browser test on a phone-sized screen: daily reward, missions, play, overdrive, level-up, boss, game over,
// shop with upgrades and skins. Needs Playwright (`npm i -D playwright` or a global install).
// Run: npm run test:e2e   (SHOTS=<folder> also saves screenshots)
import { createRequire } from 'node:module';
import { serve } from '../tools/serve.js';
import { APP_FILES } from '../src/files.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 3123, shots = process.env.SHOTS;
const server = serve(PORT);
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, locale: 'de-DE', acceptDownloads: true });
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: `http://localhost:${PORT}` });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg); console.log('ok -', msg); };
const visible = (id) => page.evaluate((i) => !document.getElementById(i).classList.contains('hidden'), id);
const screen = () => page.evaluate(() => window.__dopamin.screen);
const crystals = () => page.evaluate(() => window.__dopamin.save.crystals);
const shot = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
const kill = () => page.evaluate(() => {
  const r = window.__dopamin.run, p = r.player;
  r.od = 0; p.inv = 0; p.shield = 0; p.lives = 1; p.dashGrace = 0; r.mods.nova = 0; r.boss = null;
  r.hazards = [{ kind: 'body', type: 'drifter', x: p.x, y: p.y, vx: 0, vy: 0, r: 20, ttl: 5 }];
});
const nav = (t) => page.click(`#nav [data-s="${t}"]`);
const refresh = async () => { await nav('today'); await nav('title'); }; // the play screen is drawn again
const pickCards = async () => { for (let i = 0; i < 6 && (await screen()) === 'levelup'; i++) { await page.waitForTimeout(400); await page.locator('.card').first().click(); } };

try {
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForTimeout(600);
  ok(await visible('title'), 'title screen');
  ok((await page.textContent('#playBtn')) === 'SPIELEN', 'German texts');
  ok(!(await visible('tStatus')) && !(await visible('nav')) && !(await visible('modes')) && !(await visible('tGift')), 'a new player sees only the play button');
  await shot('1-title-new');

  // a new player starts with the training: a coach card, step by step, then +50 crystals and the first real run
  await page.click('#playBtn');
  ok(await page.evaluate(() => window.__dopamin.run.mode === 'tutorial') && await visible('coach'), 'training for a new player');
  await page.waitForTimeout(200);
  ok((await page.textContent('#coachText')).includes('Finger') && (await page.textContent('#coachStep')) === '1/5', 'first step shown');
  for (let i = 0; i < 30; i++) { await page.mouse.move(i % 2 ? 60 : 330, 400 + (i % 3) * 40); await page.waitForTimeout(30); }
  await page.waitForTimeout(300);
  ok((await page.textContent('#coachStep')) === '2/5', 'moving finishes step 1');
  await page.waitForTimeout(600);
  await shot('0-training');
  await page.evaluate(() => { const r = window.__dopamin.run; r.sparksGot += 8; });
  await page.waitForTimeout(200);
  await page.evaluate(() => { const r = window.__dopamin.run; r.near += 3; });
  await page.waitForTimeout(200);
  ok((await page.textContent('#coachText')).includes('DASH'), 'dash step');
  await page.evaluate(() => { const r = window.__dopamin.run; r.dashes = (r.dashes || 0) + 2; });
  await page.waitForTimeout(200);
  const c0 = await crystals();
  await page.evaluate(() => { const r = window.__dopamin.run; r.smashed += 4; });
  await page.waitForTimeout(2200);
  ok((await crystals()) === c0 + 50, 'training done: +50 crystals');
  ok(await page.evaluate(() => window.__dopamin.save.tutorial && window.__dopamin.save.runs === 0), 'training does not count as a run');
  ok((await screen()) === 'play' && await page.evaluate(() => window.__dopamin.run.mode === 'normal'), 'straight into the first real run');
  await page.evaluate(() => { window.__dopamin.run.player.lives = 99; window.__dopamin.run.mods.xp = 0; });
  for (let i = 0; i < 40; i++) { await page.mouse.move(195 + Math.cos(i / 4) * 120, 450 + Math.sin(i / 4) * 150); await page.waitForTimeout(40); }
  await page.evaluate(() => {
    const r = window.__dopamin.run, p = r.player;
    r.adren = 0.99; r.combo = 30; r.comboT = 2;
    r.hazards.push({ kind: 'body', type: 'drifter', x: p.x - 120, y: p.y + 34, vx: 400, vy: 0, r: 12, ttl: 5 });
  });
  await page.waitForTimeout(800);
  ok((await page.evaluate(() => window.__dopamin.run.od)) > 0, 'close call → overdrive');
  await shot('2-overdrive');

  // a mission done during the run pays at once
  const before = await crystals();
  // (which missions are open depends on the date, and the overdrive above may have done one: take an open one)
  await page.evaluate(() => { window.__dopamin.run.missions.find((m) => !m.done).target = 0; });
  await page.waitForTimeout(200);
  ok((await crystals()) > before, 'mission reward paid');
  ok(await page.evaluate(() => window.__dopamin.save.missions.list.some((m) => m.done)), 'mission marked done');

  // (a quiet moment would open the cards for a new player: not yet – r.pickAt puts that off for a few seconds)
  await page.evaluate(() => { const r = window.__dopamin.run, p = r.player; r.pickAt = r.t; r.mods.xp = 1; r.xp = r.xpNext - 0.5; r.sparks.push({ x: p.x, y: p.y, vx: 0, vy: 0, gold: true, life: 5, rot: 0, born: 1 }); });
  await page.waitForTimeout(300);
  // the run goes on: the ⚡ button waits until the player wants to choose
  ok((await screen()) === 'play' && await visible('pickBtn'), 'level-up waits on the ⚡ button, the run goes on');
  await page.locator('#pickBtn').click({ force: true }); // it throbs
  ok(await visible('levelup') && (await page.locator('.card').count()) === 3, 'level-up with three cards');
  const tA = await page.evaluate(() => window.__dopamin.run.t);
  await page.waitForTimeout(600);
  ok((await page.evaluate(() => window.__dopamin.run.t)) === tA, 'the run stands still while the cards are open');
  ok((await page.locator('.card .new').count()) === 3, 'unknown powers are marked NEU');
  await page.waitForTimeout(400);
  await shot('3-levelup');
  await pickCards();
  ok((await screen()) === 'play', 'back in the run');
  // a new player: a waiting power opens by itself in a quiet moment (nothing dangerous near)
  await page.evaluate(() => { const r = window.__dopamin.run, p = r.player; r.hzT = r.evT = 1e9; r.od = 0; r.hazards = []; r.pickAt = -1e9; r.xp = r.xpNext - 0.5; r.sparks.push({ x: p.x, y: p.y, vx: 0, vy: 0, gold: true, life: 5, rot: 0, born: 1 }); });
  await page.waitForTimeout(1500);
  ok((await screen()) === 'levelup', 'a quiet moment opens the cards for a new player');
  await pickCards();
  await page.evaluate(() => { window.__dopamin.run.hzT = 1; window.__dopamin.run.evT = 10; });
  ok((await page.evaluate(() => window.__dopamin.save.seen.length)) >= 1, 'taken power is in the codex');
  await page.evaluate(() => { window.__dopamin.run.mods.xp = 0; });

  // boss
  await page.evaluate(() => { const r = window.__dopamin.run; r.od = 0; r.bossT = 0.01; });
  await page.waitForTimeout(4600);
  ok(await page.evaluate(() => window.__dopamin.run.boss?.phase === 'fight'), 'boss fights');
  ok(await page.evaluate(() => window.__dopamin.run.hazards.some((h) => h.type === 'bullet')), 'boss shoots');
  await shot('4-boss');
  await page.evaluate(() => { const r = window.__dopamin.run; r.boss.hp = 1; r.od = 2; const p = r.player; p.x = p.tx = r.boss.x; p.y = p.ty = r.boss.y + 30; });
  await page.waitForTimeout(600);
  await pickCards();
  ok(await page.evaluate(() => window.__dopamin.run.bossKills === 1), 'boss beaten');
  await shot('5-boss-down');

  await page.click('#pauseBtn');
  ok(await visible('pause'), 'pause');
  ok((await page.locator('#pPerks button').count()) >= 1, 'pause shows the powers of this run');
  await page.locator('#pPerks button').first().click();
  ok((await page.textContent('#pDesc')).includes(':'), 'tapping a power explains it');
  ok(await visible('pMissions') && (await page.locator('#pMissions li').count()) >= 1 && /\d+\/\d+/.test(await page.textContent('#pMissions')), 'pause shows the open missions and this run\'s progress');
  await page.click('#pSnd');
  ok(await page.evaluate(() => window.__dopamin.save.sound === false) && (await page.textContent('#pSnd')) === '🔇', 'sound off from the pause screen');
  await page.click('#pSnd');
  ok(await page.evaluate(() => window.__dopamin.save.sound), 'and on again');
  await shot('5b-pause');
  await page.click('#resumeBtn');
  ok(await page.evaluate(() => window.__dopamin.save.met.includes('warden') && window.__dopamin.save.met.includes('bullet')), 'boss and its bullets are met');

  await kill();
  await page.waitForTimeout(3800);
  ok(await visible('over'), 'game over screen');
  ok(await visible('oLearn') && (await page.textContent('#oLearn')).includes('Erwischt'), 'the over screen names what got you');
  ok((await page.textContent('#oTitle')).includes('REKORD'), 'first run is a record, the headline turns to say so');
  ok((await page.textContent('#oDone')).includes('Missionen'), 'missions done shown');
  ok((await page.textContent('#oDone')).includes('🏆'), 'first trophy shown on the over screen');
  ok(!(await visible('oMore')), 'the numbers are folded away');
  await page.click('#oMoreBtn');
  ok(await visible('oMore') && (await page.locator('#oStats dt').count()) >= 5, 'details open');
  await page.waitForSelector('#oLevel:not(.hidden)', { timeout: 8000 });
  ok((await page.textContent('#oXp')).includes('EP') && (await page.textContent('#oRank')).includes('Stufe'), 'XP and player level after the run');
  ok((await page.evaluate(() => window.__dopamin.save.pxp + window.__dopamin.save.plevel)) > 1, 'XP saved');
  await page.waitForTimeout(1500);
  await shot('6-over');

  // after the first run the hub opens: the tab bar, the journey, the gift for coming back
  await page.click('#menuBtn');
  await page.waitForTimeout(600);
  ok(await visible('nav') && await visible('modes') && (await page.textContent('#banner')).includes('Reise'), 'the hub opens after the first run, announced');
  ok((await page.textContent('#tRankTxt')).includes('Stufe'), 'player level on the title');
  ok(await visible('tGift') && await page.evaluate(() => !document.querySelector('#nav [data-s="today"] .dot').classList.contains('hidden')), 'the gift waits: a chip and a dot on today');
  await shot('1-title');
  await nav('today');
  ok((await page.locator('#missionList li').count()) === 3, 'three daily missions');
  ok((await page.locator('#giftCal .gday').count()) === 7 && (await page.locator('#giftCal .gday.now').count()) === 1, 'week calendar with today');
  await shot('1b-today');
  const cg = await crystals();
  await page.click('#giftBtn');
  ok((await crystals()) === cg + 10 && !(await visible('giftBtn')) && (await page.textContent('#giftText')).includes('abgeholt'), 'daily reward collected');
  await nav('title');
  ok(!(await visible('tGift')), 'the gift chip is gone');

  // shop: skins
  await page.evaluate(() => { window.__dopamin.save.crystals = 2000; });
  await nav('shop');
  await page.click('#tabStyle');
  ok(await page.locator('#stylePreview').isVisible(), 'style tab shows the live preview');
  await page.locator('#metaList .mrow').nth(6).locator('.t').click(); // the ice skin's row, not its button
  ok((await page.textContent('#pvLabel')).includes('Eis') && (await page.evaluate(() => window.__dopamin.save.skin)) !== 'ice', 'tapping a look tries it on without buying');
  await page.waitForTimeout(400); await shot('7a-tryon');
  ok(await page.evaluate(() => {
    const shop = document.getElementById('shop'), view = () => document.getElementById('stylePreview').getBoundingClientRect(), was = shop.scrollTop;
    shop.scrollTop = 0;
    const clear = view().bottom <= document.getElementById('metaList').getBoundingClientRect().top;
    shop.scrollTop = 1e4;
    const stays = view().top >= 0 && view().top < 80;
    shop.scrollTop = was;
    return clear && stays;
  }), 'the preview covers nothing at the top and stays in sight while scrolling');
  ok((await page.locator('#metaList .mrow').count()) === 26, 'twelve skins, eight trails, six death effects');
  ok((await page.locator('#metaList .mrow').nth(11).textContent()).includes('Stufe 30'), 'level skin locked with its level');
  await page.locator('#metaList .mrow').nth(5).locator('button').click();
  ok((await page.evaluate(() => window.__dopamin.save.skin)) === 'rainbow', 'skin bought and chosen');
  await shot('7-skins');
  await page.locator('#metaList .mrow').nth(22).locator('button').click();
  ok((await page.evaluate(() => window.__dopamin.save.death)) === 'confetti', 'death effect bought and chosen');
  ok((await page.locator('#metaList .mrow').nth(25).textContent()).includes('Stufe 15'), 'supernova is a level reward');
  ok((await page.locator('#metaList h3').count()) === 3, 'skins, trails and death sections');
  await page.click('#tabUp');
  ok((await page.locator('#metaList .mrow').count()) >= 7, 'upgrades tab');
  // the ascent: locked until every upgrade is at the top, then two taps
  ok(await page.locator('#metaList .mrow.ascent button').isDisabled(), 'ascent locked at first');
  const metaBefore = await page.evaluate(() => JSON.stringify(window.__dopamin.save.meta));
  await page.evaluate(async () => { const { META } = await import('./src/content/meta.js'); for (const u of META) window.__dopamin.save.meta[u.id] = u.max; });
  await page.click('#tabUp');
  await page.locator('#metaList .mrow.ascent button').click();
  ok((await page.textContent('#metaList .mrow.ascent button')).includes('Sicher'), 'ascent asks first');
  await page.locator('#metaList .mrow.ascent button').click();
  ok(await page.evaluate(() => window.__dopamin.save.prestige === 1 && Object.keys(window.__dopamin.save.meta).length === 0), 'ascended: upgrades start again');
  ok((await page.textContent('#banner')).includes('AUFSTIEG 1'), 'ascent celebrated');
  await shot('7b-ascent');
  await page.evaluate((m) => { window.__dopamin.save.meta = JSON.parse(m); window.__dopamin.save.prestige = 0; }, metaBefore);
  await nav('title');

  // the daily run and the blitz open after two runs, with an announcement
  ok(!(await visible('blitzBtn')), 'the blitz waits for the second run');
  await page.evaluate(() => { window.__dopamin.save.runs = 2; });
  await refresh();
  await page.waitForTimeout(600);
  ok(await visible('blitzBtn') && (await page.textContent('#banner')).includes('Tagesrunde'), 'daily run and blitz open, announced');
  await nav('today');
  ok(await visible('dailyCard'), 'the daily run on the today tab');
  await page.click('#dailyBtn');
  ok((await page.evaluate(() => window.__dopamin.run.mode)) === 'daily', 'daily run');
  ok((await page.evaluate(() => window.__dopamin.run.skin.id)) === 'rainbow', 'run uses the skin');
  await page.waitForTimeout(800);
  await shot('8-rainbow');

  // trophies and statistics
  await page.click('#pauseBtn');
  await page.click('#quitBtn');
  ok((await screen()) === 'title', 'back to the menu');
  await nav('today');
  const mBefore = await page.evaluate(() => window.__dopamin.save.missions.list.map((m) => m.id).join());
  const mList = await page.evaluate(() => JSON.stringify(window.__dopamin.save.missions.list));
  const swaps = await page.locator('#missionList .swap').count();
  ok(swaps >= 1, 'missions can be swapped');
  await page.locator('#missionList .swap').first().click();
  ok((await page.evaluate(() => window.__dopamin.save.missions.list.map((m) => m.id).join())) !== mBefore && (await page.locator('#missionList .swap').count()) === 0, 'one swap a day');
  // back to today's missions: a random new one could be done at once later and its banner would hide others
  await page.evaluate((l) => { window.__dopamin.save.missions.list = JSON.parse(l); }, mList);
  await nav('title');
  ok(!(await visible('muts')), 'mutators locked at first');
  ok(await page.evaluate(() => !document.querySelector('#nav [data-s="ach"] .dot').classList.contains('hidden')), 'new trophies: a dot on the tab');
  await nav('ach');
  ok(await page.evaluate(() => document.querySelector('#nav [data-s="ach"] .dot').classList.contains('hidden')), 'seen: the dot is gone');
  ok(await visible('ach'), 'trophy screen');
  ok((await page.locator('#achList .arow.done').count()) >= 2, 'first run and a skin unlocked');
  ok((await page.locator('#statList dt').count()) >= 10, 'statistics listed');
  ok(await page.evaluate(() => window.__dopamin.save.history.length >= 1 && document.getElementById('histCanvas').style.display === 'block'), 'last runs drawn');
  ok((await page.textContent('#histText')).includes('Schnitt'), 'average of the last runs');
  ok((await page.locator('#codexGrid .ctile').count()) >= 20 && (await page.locator('#codexGrid .ctile:not(.unseen)').count()) >= 1, 'codex lists all powers, the taken one known');
  await page.locator('#codexGrid .ctile:not(.unseen)').first().click();
  ok((await page.textContent('#codexDesc')).length > 5, 'codex shows what a power does');
  await shot('9-trophies');
  await page.locator('#codexGrid').scrollIntoViewIfNeeded();
  await shot('9b-codex');
  ok((await page.locator('#lexGrid .ctile').count()) >= 29 && (await page.locator('#lexGrid .ctile:not(.unseen)').count()) >= 3, 'encounters list what was met');
  await page.locator('#lexGrid .ctile:not(.unseen)').first().click();
  ok((await page.textContent('#lexDesc')).includes(':'), 'an encounter has a tip');
  await page.locator('#lexGrid').scrollIntoViewIfNeeded();
  await shot('9c-encounters');
  await nav('title');

  // calm effects in the settings, and mutators after a few runs
  await page.click('#setBtn');
  ok(await visible('settings') && !(await visible('nav')), 'settings');
  await shot('1c-settings');
  await page.click('#calmBtn');
  ok(await page.evaluate(() => window.__dopamin.save.calm) && (await page.textContent('#calmBtn')).includes('an'), 'calm effects on');
  await page.click('#calmBtn');
  await page.click('#setBack');
  await page.evaluate(() => { window.__dopamin.save.runs = 5; });
  await refresh();
  ok(await visible('muts') && !(await visible('mutBox')), 'mutators unlocked, folded away');
  await page.click('#mutToggle');
  ok((await page.locator('#mutChips button').count()) === 11, 'eleven mutator chips');
  await page.locator('#mutChips button').nth(2).click();
  await page.locator('#mutChips button').nth(3).click();
  ok((await page.textContent('#mutToggle')).includes('110'), 'bonus shown');
  await shot('10-mutators');
  await page.click('#playBtn');
  const r = await page.evaluate(() => ({ m: window.__dopamin.run.mutators, l: window.__dopamin.run.player.lives }));
  ok(r.m.join() === 'glass,dark' && r.l === 1, 'run with mutators');
  await page.waitForTimeout(1500);
  await shot('11-dark');
  await kill();
  await page.waitForTimeout(3800);
  ok((await page.textContent('#oStats')).includes('110'), 'mutator bonus on the over screen');
  ok((await page.textContent('#oChestTxt')).includes('🎁'), 'chest progress on the over screen');
  ok((await page.textContent('#oWhy')).includes('Mutatoren +110 %'), 'where the crystals come from');

  // record chase: passing the record during a run
  await page.evaluate(() => { window.__dopamin.save.mutators = []; });
  await page.click('#againBtn');
  await page.evaluate(() => { const r = window.__dopamin.run; r.player.lives = 99; r.score = window.__dopamin.save.best.score + 1; });
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.__dopamin.run.recordHit), 'new record noticed during the run');
  await kill();
  await page.waitForTimeout(3800);

  // the chest
  await page.click('#menuBtn');
  await page.evaluate(() => { window.__dopamin.save.chest = 610; }); // two full chests
  await refresh();
  ok(await visible('tChestBtn') && (await page.textContent('#tChestBtn')).includes('2'), 'two full chests offered on the title screen');
  await page.locator('#tChestBtn').click({ force: true }); // it throbs, so it never stands still
  ok(await visible('chest'), 'chest screen');
  const pre = await page.evaluate(() => ({ c: window.__dopamin.save.crystals, s: window.__dopamin.save.skins.length + window.__dopamin.save.trails.length + window.__dopamin.save.deaths.length }));
  for (let i = 0; i < 3; i++) { await page.locator('#chestBox').click({ force: true }); await page.waitForTimeout(250); }
  await page.waitForTimeout(700);
  const after = await page.evaluate(() => ({ c: window.__dopamin.save.crystals, s: window.__dopamin.save.skins.length + window.__dopamin.save.trails.length + window.__dopamin.save.deaths.length, n: window.__dopamin.save.stats.chests, left: window.__dopamin.save.chest }));
  ok(after.n === 1 && after.left === 310 && (after.c > pre.c || after.s > pre.s), 'chest opened and paid ' + JSON.stringify({ pre, after }));
  ok((await page.textContent('#chestText')).length > 2 && (await visible('chestBack')), 'reward shown');
  ok(await visible('chestNext') && (await page.textContent('#chestNext')).includes('1'), 'the next chest is offered right away');
  await shot('12-chest');
  await page.locator('#chestNext').click({ force: true }); // it throbs
  for (let i = 0; i < 3; i++) { await page.locator('#chestBox').click({ force: true }); await page.waitForTimeout(250); }
  await page.waitForTimeout(700);
  ok((await page.evaluate(() => window.__dopamin.save.chest)) === 10 && !(await visible('chestNext')), 'second chest opened, no more waiting');
  await page.click('#chestBack');
  ok((await screen()) === 'title' && !(await visible('tChestBtn')), 'back, chest gone');

  // trails in the shop
  await page.evaluate(() => { window.__dopamin.save.crystals = 2000; window.__dopamin.save.trails = ['glow']; window.__dopamin.save.trail = 'glow'; });
  await nav('shop');
  await page.click('#tabStyle');
  ok((await page.locator('#metaList h3').count()) === 3, 'skins, trails and death sections (again)');
  await page.locator('#metaList .mrow').nth(13).locator('button').click();
  ok((await page.evaluate(() => window.__dopamin.save.trail)) === 'comet', 'trail bought and chosen');
  await shot('13-trails');

  // daily run twice: the second time the first one is a ghost to beat
  await nav('today');
  await page.click('#dailyBtn');
  await page.evaluate(() => { window.__dopamin.run.player.lives = 99; window.__dopamin.run.score = 50; });
  await page.waitForTimeout(2500);
  await kill();
  await page.waitForTimeout(3800);
  ok(await page.evaluate(() => window.__dopamin.save.daily.ghost?.track.length > 10), 'daily ghost saved');
  await page.click('#againBtn');
  ok(await page.evaluate(() => !!window.__dopamin.run.ghost?.track), 'ghost in the next daily run');
  ok((await page.evaluate(() => window.__dopamin.run.trailStyle)) === 'comet', 'run uses the trail');
  await page.evaluate(() => { window.__dopamin.run.player.lives = 99; });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const r = window.__dopamin.run; r.score = window.__dopamin.save.daily.best + 10; r.player.tx = 60; r.player.ty = 300; });
  await page.waitForTimeout(500);
  await shot('14-ghost');
  await kill();
  await page.waitForTimeout(3800);
  ok((await page.evaluate(() => window.__dopamin.save.stats.ghosts)) === 1, 'ghost beaten counted');
  // zones, power-ups, new hazards
  await page.click('#menuBtn');
  ok((await screen()) === 'today', 'after a daily run the menu goes back to today');
  await nav('title');
  await page.click('#playBtn');
  await page.evaluate(() => { const r = window.__dopamin.run; r.player.lives = 99; r.zoneT = 0.05; window.__sfx = []; });
  await page.waitForTimeout(1100); // the zone banner waits until the start banner has been read
  ok(await page.evaluate(() => window.__dopamin.run.zone === 1), 'zone 2 reached');
  ok((await page.textContent('#banner')).includes('ZONE 2'), 'zone banner');
  await page.evaluate(() => {
    const r = window.__dopamin.run, p = r.player;
    p.x = p.tx = 195; p.y = p.ty = 500; r.hzT = 1e9;
    r.pickups.push({ id: 'double', x: 300, y: 300, life: 9, max: 9, born: 1 }, { id: 'magnet', x: 90, y: 330, life: 9, max: 9, born: 1 });
  });
  await page.evaluate(async () => { const g = await import('/src/game.js'); const r = window.__dopamin.run; g.spawnHazard(r, 'orbiter'); g.spawnHazard(r, 'bouncer'); r.hazards.forEach((h) => {
      if (h.orbit) Object.assign(h.orbit, { cx: 230, cy: 160, vx: 0, vy: 0 });
      else Object.assign(h, { x: 60, y: 700, vx: 90, vy: -40, entered: true });
    }); });
  await page.waitForTimeout(2200);
  await shot('15-zone-power');
  await page.evaluate(async () => { const g = await import('/src/game.js'); const r = window.__dopamin.run; r.t = Math.max(r.t, 40); g.startEvent(r, 'meteors'); });
  await page.waitForTimeout(1300);
  ok(await page.evaluate(() => window.__dopamin.run.hazards.some((h) => h.type === 'meteor')), 'meteor shower');
  await shot('15b-meteors');
  await page.evaluate(() => { const r = window.__dopamin.run, q = r.pickups.find((x) => x.id === 'double'); r.player.x = r.player.tx = q.x; r.player.y = r.player.ty = q.y; });
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.__dopamin.run.buffs.double > 0), 'power-up taken');
  await kill();
  await page.waitForTimeout(3800);
  ok((await page.textContent('#oStats')).includes('Inferno'), 'zone on the over screen');
  // sharing after a run: QR code, link with the score, copy, picture
  await page.click('#oShareBtn');
  ok(await visible('share'), 'share screen');
  const link = await page.textContent('#shareLink');
  const score = await page.evaluate(() => window.__dopamin.run.result.score);
  ok(link.includes(`?c=${Math.round(score)}&m=n`), 'link carries the score ' + link);
  ok(await page.evaluate(() => { const c = document.getElementById('qrCanvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 100) dark++; return c.width > 100 && dark > 500; }), 'QR code drawn');
  await shot('16-share');
  await page.click('#shareCopy');
  ok((await page.evaluate(() => navigator.clipboard.readText())).includes(link), 'link copied');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#shareImg')]);
  ok(dl.suggestedFilename() === 'dopamin.png', 'picture saved');
  if (shots) await dl.saveAs(`${shots}/17-card.png`);
  ok((await page.evaluate(() => window.__dopamin.save.stats.shares)) === 2 && (await page.evaluate(() => window.__dopamin.save.ach.includes('share1'))), 'shares counted, trophy');
  await page.click('#shareBack');
  ok((await screen()) === 'over', 'back to the result');

  // a friend opens a challenge link
  await page.goto(`http://localhost:${PORT}/?c=4321&m=n`);
  await page.waitForTimeout(600);
  ok(await visible('challenge'), 'challenge shown on the title screen');
  ok((await page.textContent('#chalText')).includes('4321'), 'challenge score');
  ok(!(await page.evaluate(() => location.search)), 'address cleaned');
  await shot('18-challenge');
  await page.click('#chalGo');
  ok(await page.evaluate(() => window.__dopamin.run.recordTarget === 4321 && window.__dopamin.run.challenge.score === 4321), 'challenge run');
  await page.evaluate(() => { const r = window.__dopamin.run; r.player.lives = 99; r.score = 5000; });
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.__dopamin.run.recordHit), 'challenge beaten during the run');
  await kill();
  await page.waitForTimeout(3800);
  ok((await page.textContent('#oStory')).includes('geschafft'), 'challenge result on the over screen');
  await page.click('#menuBtn');
  ok(!(await visible('challenge')), 'beaten challenge gone');

  // weekly challenge: same mutators and world for everybody, a reward once, the score curve after the run
  await nav('today');
  ok(await visible('weekly') && (await page.locator('#wMuts .chip').count()) === 2, 'weekly challenge on the title');
  await shot('21-weekly');
  const wk = await page.evaluate(async () => (await import('/src/content/weekly.js')).weeklyChallenge((await import('/src/content/weekly.js')).weekKey()));
  await page.click('#weeklyBtn');
  ok(await page.evaluate((w) => { const r = window.__dopamin.run; return r.mode === 'weekly' && r.mutators.join() === w.mutators.join() && r.recordTarget === w.target; }, wk), 'weekly run with its mutators and target');
  await page.evaluate(() => { const r = window.__dopamin.run; r.player.lives = 99; r.mods.dark = 0; });
  await page.waitForTimeout(2500);
  const pre2 = await page.evaluate(() => ({ c: window.__dopamin.save.crystals, chest: window.__dopamin.save.chest }));
  await page.evaluate((t) => { window.__dopamin.run.score = t + 100; }, wk.target);
  await page.waitForTimeout(300);
  ok((await page.textContent('#banner')).includes('WOCHENZIEL'), 'weekly goal reached live');
  await page.waitForTimeout(2600);
  await kill();
  await page.waitForTimeout(500);
  await shot('22-death-confetti');
  await page.waitForTimeout(3400);
  ok((await page.textContent('#oStory')).includes('Wochen-Challenge geschafft'), 'weekly done on the over screen');
  ok(await page.evaluate((p) => { const s = window.__dopamin.save; return s.weekly.done && s.stats.weeklies === 1 && s.chest >= p.chest + 300 && s.ach.includes('weekly1'); }, pre2), 'weekly reward and trophy');
  ok(await visible('oCurveBox'), 'score curve after the run');
  await page.click('#oMoreBtn');
  await page.waitForTimeout(1200);
  await shot('23-weekly-over');
  await page.click('#oShareBtn');
  ok((await page.textContent('#shareLink')).includes('m=w&w=' + wk.week), 'weekly challenge link');
  await page.click('#shareBack');
  await page.click('#menuBtn');
  ok((await page.textContent('#wGoal')).includes('geschafft'), 'weekly card says done');
  await nav('title');

  // boss rush: locked below its level, then a boss at once, the prism's sweeping beams, a free power after a boss
  await page.evaluate(() => { window.__dopamin.save.plevel = 1; });
  await page.click('#rushBtn');
  ok((await screen()) === 'title' && (await page.textContent('#banner')).includes('🔒'), 'boss rush locked at first');
  await page.evaluate(() => { window.__dopamin.save.plevel = 3; });
  await refresh();
  ok(!(await page.textContent('#tRush')).includes('🔒'), 'boss rush open at level 3');
  await shot('19-title-rush');
  await page.click('#rushBtn');
  ok(await page.evaluate(() => window.__dopamin.run.mode === 'rush' && window.__dopamin.run.mutators.length === 0), 'boss rush started');
  await page.evaluate(() => { const r = window.__dopamin.run; r.player.lives = 99; r.bossN = 4; r.player.x = r.player.tx = 300; r.player.y = r.player.ty = 650; });
  await page.waitForTimeout(3600);
  ok(await page.evaluate(() => window.__dopamin.run.boss?.def.id === 'prism'), 'the prism comes at once');
  await page.waitForTimeout(1200);
  await page.evaluate(async () => {
    const { PATTERNS } = await import('/src/content/bosses.js');
    const r = window.__dopamin.run, b = r.boss; b.patT = 1e9; r.hazards = []; r.hzT = 1e9;
    PATTERNS.sweep(r, b, r.rng, { add: (h) => r.hazards.push(h), bullet() {}, later() {} });
  });
  await page.waitForTimeout(1500);
  ok(await page.evaluate(() => window.__dopamin.run.hazards.filter((h) => h.pivot).length === 2), 'sweeping beams');
  await shot('20-prism');
  await page.evaluate(() => { const r = window.__dopamin.run; r.boss.hp = 1; r.od = 2; const p = r.player; p.x = p.tx = r.boss.x; p.y = p.ty = r.boss.y + 30; });
  await page.waitForTimeout(900);
  ok(await visible('levelup') && (await page.textContent('#luTitle')).includes('GRATIS'), 'a free power after the boss');
  await pickCards();
  await kill();
  await page.waitForTimeout(3800);
  ok((await page.textContent('#oStats')).includes('Boss-Ansturm'), 'boss rush on the over screen');
  ok(await page.evaluate(() => window.__dopamin.save.best.rushBosses === 1 && window.__dopamin.save.best.rush > 0), 'boss rush record saved');
  await page.click('#oShareBtn');
  ok((await page.textContent('#shareLink')).includes('m=r'), 'boss rush challenge link');
  // blitz: 60 seconds, a timer in the HUD, its own record
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForTimeout(400);
  const normalBest = await page.evaluate(() => window.__dopamin.save.best.score);
  await page.click('#blitzBtn');
  ok((await page.evaluate(() => window.__dopamin.run.mode)) === 'blitz' && (await page.evaluate(() => window.__dopamin.run.limit)) === 60, 'blitz starts');
  await page.waitForTimeout(1500);
  await shot('19b-blitz');
  await page.evaluate(() => { const r = window.__dopamin.run; r.player.inv = 1e9; r.score = 7777; r.t0 = r.t - 59.5; });
  await page.waitForTimeout(3500);
  ok(await visible('over') && (await page.textContent('#oTitle')).includes('ZEIT UM'), 'blitz ends with the time');
  ok(await page.evaluate((nb) => window.__dopamin.save.best.blitz >= 7777 && window.__dopamin.save.best.score === nb, normalBest), 'blitz has its own record');
  await page.click('#oShareBtn');
  ok((await page.textContent('#shareLink')).includes('m=b'), 'blitz challenge link');
  // the journey: stage grid, a stage with its goal in the HUD, stars, the next stage
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForTimeout(400);
  await page.click('#journeyBtn');
  ok(await visible('journey') && (await page.locator('#jGrid .jtile').count()) === 10, 'journey: ten stages in the chapter');
  ok((await page.locator('#jGrid .jtile:not(.locked)').count()) === 1, 'only the first stage is open');
  await shot('25-journey');
  await page.locator('#jGrid .jtile').first().click();
  ok(await page.evaluate(() => window.__dopamin.run.mode === 'journey' && window.__dopamin.run.stage.id === '1-1'), 'stage 1-1 started');
  await page.evaluate(() => { const r = window.__dopamin.run; r.player.lives = 99; r.t = 16; });
  await page.waitForTimeout(1100);
  ok(await page.evaluate(() => window.__dopamin.run.stars === 1) && (await page.textContent('#banner')).includes('★'), 'first star live');
  await shot('26-stage');
  await page.evaluate(() => { window.__dopamin.run.t = 41; });
  await page.waitForTimeout(4000);
  ok(await visible('over') && (await page.locator('#oStarRow .on').count()) === 3, 'three stars on the over screen');
  ok(await visible('nextBtn') && (await page.textContent('#oStageTxt')).includes('GESCHAFFT'), 'stage cleared, next stage offered');
  ok(await page.evaluate(() => window.__dopamin.save.journey.stars['1-1'] === 3), 'stars saved');
  await page.waitForTimeout(800);
  await shot('27-stage-won');
  await page.click('#nextBtn');
  ok(await page.evaluate(() => window.__dopamin.run.stage.id === '1-2'), 'next stage');
  await kill();
  await page.waitForTimeout(3800);
  await page.click('#menuBtn');
  ok(await visible('journey') && (await page.locator('#jGrid .jtile:not(.locked)').count()) === 2, 'back on the journey, stage 2 open');
  await page.click('#jBack');

  // phoenix and start power from the shop's upgrades
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForTimeout(400);
  await page.evaluate(() => { const s = window.__dopamin.save; s.meta.phoenix = 1; s.meta.starter = 1; });
  await page.click('#playBtn');
  await page.waitForTimeout(400);
  ok(await visible('levelup') && (await page.textContent('#luTitle')).includes('STARTKRAFT'), 'start power picked first');
  await pickCards();
  await kill();
  await page.waitForTimeout(400);
  ok((await screen()) === 'play' && (await page.textContent('#banner')).includes('PHÖNIX'), 'phoenix rises');
  await shot('24-phoenix');
  await page.waitForTimeout(2800);
  // a run just short of the record says how close it was
  await page.evaluate(() => {
    const d = window.__dopamin, s = d.save;
    d.run.score = 4000; s.best.score = 4600;
    // a best combo, and two very short runs before this one (a tip then)
    d.run.maxCombo = 77; s.best.combo = 20; s.runs = Math.max(s.runs, 3);
    s.history.push({ s: 100, m: 'normal', t: 5, d: '' }, { s: 100, m: 'normal', t: 6, d: '' });
  });
  await kill();
  await page.waitForTimeout(3800);
  ok(await visible('over') && await page.evaluate(() => window.__dopamin.save.stats.revives === 1), 'then the run ends, revival counted');
  ok((await page.textContent('#oStory')).includes('knapp'), 'so close to the record');
  ok((await page.textContent('#oStory')).includes('Combo 77') && (await page.textContent('#oTitle')).includes('STARKE'), 'a personal best is named, the headline too');
  ok((await page.textContent('#oLearn')).includes('💡'), 'short runs in a row: a tip');
  await page.waitForTimeout(1500);
  await shot('24b-near');
  // language switch (the page reloads in the other language)
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForTimeout(500);
  // the phone's back button: pauses a run, closes a screen
  await page.click('#playBtn');
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.__dopamin.run.player.lives = 99; });
  await page.goBack(); // a choice card stays open (the start power)
  await page.waitForTimeout(300);
  ok((await screen()) === 'levelup', 'back does not skip a choice');
  await pickCards();
  await page.goBack();
  await page.waitForTimeout(300);
  ok((await screen()) === 'pause', 'back pauses the run');
  // a first meeting: the card goes to the half the player is not in, and fades when the player is under it
  await page.click('#resumeBtn');
  await page.evaluate(() => { const r = window.__dopamin.run, s = window.__dopamin.save; s.met = s.met.filter((x) => x !== 'splitter'); r.player.y = r.player.ty = r.H * 0.75; r.player.inv = 99;
    r.hazards.push({ kind: 'body', type: 'splitter', x: 60, y: 200, vx: 0, vy: 0, r: 16, ttl: 20, entered: true, burstIn: 9, burst0: 9 }); });
  await page.waitForTimeout(400);
  ok(await visible('meet') && await page.evaluate(() => document.getElementById('meet').classList.contains('top')), 'encounter card at the top while the player is low');
  await page.evaluate(() => { const r = window.__dopamin.run, b = document.getElementById('meet').getBoundingClientRect(); r.player.x = r.player.tx = (b.left + b.right) / 2; r.player.y = r.player.ty = (b.top + b.bottom) / 2; });
  await page.waitForTimeout(200);
  ok(await page.evaluate(() => document.getElementById('meet').classList.contains('faded')), 'and see-through with the player under it');
  // ending a run from the pause screen keeps what it earned
  await page.evaluate(() => { window.__dopamin.run.t = 30; });
  const runs0 = await page.evaluate(() => window.__dopamin.save.runs);
  await page.click('#pauseBtn');
  await page.click('#quitBtn');
  ok(!(await visible('pause')), 'the pause screen is gone at once');
  await page.evaluate(() => { document.getElementById('quitBtn').click(); document.getElementById('quitBtn').click(); }); // more taps book nothing
  await page.waitForTimeout(1000);
  ok((await screen()) === 'over' && (await page.textContent('#oTitle')).includes('BEENDET') && (await page.evaluate(() => window.__dopamin.save.runs)) === runs0 + 1, 'an ended run counts, with its rewards');
  await page.click('#menuBtn');
  ok(await visible('tGoal') && /💎|kaufbar/.test(await page.textContent('#tGoal')), 'the next thing to save for on the title');
  await page.locator('#tGoal').click({ force: true });
  ok((await screen()) === 'shop', 'it opens the shop');
  await page.goBack();
  await page.waitForTimeout(300);
  ok((await screen()) === 'title', 'back closes the shop');
  // a waiting power: the ⚡ button, the next zone opens the cards, "later" goes back to the run
  await page.click('#playBtn');
  await page.waitForTimeout(300);
  if ((await screen()) === 'levelup') ok(!(await visible('laterBtn')), 'the start power cannot wait');
  await pickCards();
  const give = () => page.evaluate(() => { const r = window.__dopamin.run, p = r.player; p.lives = 99; r.xp = r.xpNext - 0.5; r.sparks.push({ x: p.x, y: p.y, vx: 0, vy: 0, gold: true, life: 5, rot: 0, born: 1 }); });
  await give();
  await page.waitForTimeout(300);
  ok((await screen()) === 'play', 'a level-up does not stop the run');
  await page.evaluate(() => { window.__dopamin.run.zoneT = 0; });
  await page.waitForTimeout(300);
  ok((await screen()) === 'levelup', 'the next zone is a natural break: the choice opens');
  const tB = await page.evaluate(() => window.__dopamin.run.t);
  await page.waitForTimeout(500);
  ok((await page.evaluate(() => window.__dopamin.run.t)) === tB, 'and the run stands still');
  // "later": back to the run without a choice, the ⚡ button keeps waiting; the world starts slowly
  ok(await visible('laterBtn'), 'a waiting power can be put off');
  await page.click('#laterBtn');
  await page.waitForTimeout(150);
  const dSlow = (await page.evaluate(() => window.__dopamin.run.t)) - tB;
  await page.waitForTimeout(900);
  const tC = await page.evaluate(() => window.__dopamin.run.t);
  await page.waitForTimeout(150);
  const dFull = (await page.evaluate(() => window.__dopamin.run.t)) - tC;
  ok((await screen()) === 'play' && await visible('pickBtn'), 'later: the run goes on, ⚡ still waits');
  ok(dSlow < dFull * 0.7, `the run starts again softly (${dSlow.toFixed(3)} < ${dFull.toFixed(3)})`);
  await page.locator('#pickBtn').click({ force: true });
  ok((await screen()) === 'levelup', 'and ⚡ opens the cards again');
  await pickCards();
  // a power that completes a pair says which legendary it opens; taking it announces the legendary
  await page.evaluate(async () => {
    const { PERKS } = await import('./src/content/perks.js');
    const r = window.__dopamin.run, p = r.player;
    for (const k of PERKS) if (k.id !== 'value' && k.id !== 'cascade') r.perks[k.id] = k.max; // only 'value' is left to offer
    delete r.perks.value; // (an earlier random card may have been it: then it would open nothing)
    r.xp = r.xpNext - 0.5; r.sparks.push({ x: p.x, y: p.y, vx: 0, vy: 0, gold: true, life: 5, rot: 0, born: 1 });
  });
  await page.waitForTimeout(300);
  await page.locator('#pickBtn').click({ force: true });
  ok((await page.locator('.card.key').count()) === 1 && (await page.textContent('.card.key')).includes('öffnet'), 'a card that opens a legendary says so');
  await shot('3b-key-card');
  await page.waitForTimeout(400);
  await page.locator('.card.key').click();
  await page.waitForTimeout(1300);
  ok((await page.textContent('#banner')).includes('LEGENDÄR'), 'the legendary is announced');
  await page.click('#pauseBtn'); await page.click('#quitBtn');
  await page.waitForTimeout(1000);
  if ((await screen()) === 'over') await page.click('#menuBtn');
  await page.click('#setBtn');
  // back up the progress as a code, change it, restore it from the code
  await page.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); });
  await page.click('#backupBtn');
  await page.waitForTimeout(200);
  const code = await page.evaluate(() => navigator.clipboard.readText());
  const keep = await page.evaluate(() => ({ c: window.__dopamin.save.crystals, r: window.__dopamin.save.runs }));
  ok(code.startsWith('DOPAMIN1:') && (await page.textContent('#banner')).includes('KOPIERT'), 'backup code copied');
  await page.evaluate(() => { const s = window.__dopamin.save; s.crystals = 1; s.runs = 99; localStorage.setItem('dopamin.v2', JSON.stringify(s)); });
  const answer = (d) => d.accept(d.type() === 'prompt' ? code : undefined); // the code, then "yes, replace"
  page.on('dialog', answer);
  await page.click('#restoreBtn');
  await page.waitForTimeout(1200);
  page.off('dialog', answer);
  ok(await page.evaluate((k) => window.__dopamin.save.crystals === k.c && window.__dopamin.save.runs === k.r, keep), 'restored from the code');
  await page.click('#setBtn');
  ok((await page.textContent('#sensBtn')).includes('normal'), 'control button');
  await page.click('#sensBtn');
  ok((await page.textContent('#sensBtn')).includes('schnell') && (await page.evaluate(() => window.__dopamin.save.sens)) === 1.8, 'control faster');
  await page.click('#sensBtn'); await page.click('#sensBtn');
  ok((await page.evaluate(() => window.__dopamin.save.sens)) === 1.35, 'and round to normal');
  ok((await page.textContent('#langBtn')).includes('English'), 'language button');
  await page.click('#langBtn');
  await page.waitForTimeout(800);
  await page.click('#setBtn');
  ok((await page.textContent('#playBtn')) === 'PLAY' && (await page.textContent('#langBtn')).includes('Language'), 'switched to English');
  await page.click('#langBtn');
  await page.waitForTimeout(800);
  ok((await page.textContent('#playBtn')) === 'SPIELEN', 'and back to German');
  ok(errors.length === 0, 'no browser errors ' + JSON.stringify(errors));

  // offline play after a single visit: the service worker was told every file of the game
  const fresh = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const once = await fresh.newPage(), offErrors = [];
  once.on('pageerror', (e) => offErrors.push(e.message));
  once.on('requestfailed', (r) => offErrors.push('failed ' + r.url()));
  await once.goto(`http://localhost:${PORT}/`);
  const cached = () => once.evaluate(async (files) => (await Promise.all(files.map((f) => caches.match(f)))).filter(Boolean).length, APP_FILES);
  for (let i = 0; i < 80 && (await cached()) < APP_FILES.length; i++) await once.waitForTimeout(100);
  ok((await cached()) === APP_FILES.length, 'every file of the game is kept after the first visit');
  await fresh.setOffline(true);
  await once.reload();
  await once.waitForTimeout(1500);
  ok(await once.evaluate(() => window.__dopamin?.screen === 'title'), 'starts offline');
  ok(offErrors.length === 0, 'works offline after the first visit');
  await fresh.close();
  console.log('e2e passed');
} finally {
  await browser.close();
  server.close();
}
