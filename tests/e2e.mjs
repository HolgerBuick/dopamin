// Browser test on a phone-sized screen: play, overdrive, level up, die, see the results, open the shop.
// Needs Playwright (`npm i -D playwright` or a global install). Run: npm run test:e2e
// SHOTS=<folder> also saves screenshots.
import { createRequire } from 'node:module';
import { serve } from '../deploy/serve.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const PORT = 3123, shots = process.env.SHOTS;
const server = serve(PORT);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 800 }, hasTouch: true, locale: 'de-DE' });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg); console.log('ok -', msg); };
const visible = (id) => page.evaluate((i) => !document.getElementById(i).classList.contains('hidden'), id);
const screen = () => page.evaluate(() => window.__dopamin.screen);
const shot = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

try {
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForTimeout(600);
  ok(await visible('title'), 'title screen');
  ok((await page.textContent('#playBtn')) === 'SPIELEN', 'German texts');
  await shot('1-title');

  await page.click('#playBtn');
  ok((await screen()) === 'play', 'run started');
  await page.evaluate(() => { window.__dopamin.run.player.lives = 99; });
  for (let i = 0; i < 60; i++) {
    await page.mouse.move(195 + Math.cos(i / 4) * 120, 450 + Math.sin(i / 4) * 150);
    await page.waitForTimeout(50);
  }
  await shot('2-play');
  await page.evaluate(() => {
    const r = window.__dopamin.run, p = r.player;
    r.adren = 0.99; r.combo = 30; r.comboT = 2;
    r.hazards.push({ kind: 'body', type: 'drifter', x: p.x - 120, y: p.y + 34, vx: 400, vy: 0, r: 12, ttl: 5 });
  });
  await page.waitForTimeout(800);
  ok((await page.evaluate(() => window.__dopamin.run.od)) > 0, 'close call fills adrenaline → overdrive');
  await shot('3-overdrive');

  await page.evaluate(() => {
    const r = window.__dopamin.run, p = r.player;
    r.xp = r.xpNext - 0.5;
    r.sparks.push({ x: p.x, y: p.y, vx: 0, vy: 0, gold: true, life: 5, rot: 0, born: 1 });
  });
  await page.waitForTimeout(300);
  ok(await visible('levelup'), 'level-up cards');
  ok((await page.locator('.card').count()) === 3, 'three choices');
  await page.waitForTimeout(500);
  await shot('4-levelup');
  for (let i = 0; i < 5 && (await screen()) === 'levelup'; i++) { await page.locator('.card').first().click(); await page.waitForTimeout(450); }
  ok((await screen()) === 'play', 'back in the run');

  await page.click('#pauseBtn');
  ok(await visible('pause'), 'pause');
  await page.click('#resumeBtn');

  await page.evaluate(() => {
    const r = window.__dopamin.run, p = r.player;
    r.od = 0; p.inv = 0; p.shield = 0; p.lives = 1; r.mods.nova = 0;
    r.hazards.push({ kind: 'body', type: 'drifter', x: p.x, y: p.y, vx: 0, vy: 0, r: 20, ttl: 5 });
  });
  await page.waitForTimeout(3800);
  ok(await visible('over'), 'game over screen');
  ok(await visible('oRecord'), 'first run is a record');
  ok((await page.evaluate(() => window.__dopamin.save.crystals)) > 0, 'crystals earned');
  await shot('5-over');

  await page.click('#menuBtn');
  await page.click('#shopBtn');
  ok(await visible('shop'), 'shop');
  await shot('6-shop');
  await page.click('#shopBack');
  await page.click('#playBtn');
  ok((await screen()) === 'play', 'second run');
  ok(errors.length === 0, 'no browser errors ' + JSON.stringify(errors));
  console.log('e2e passed');
} finally {
  await browser.close();
  server.close();
}
