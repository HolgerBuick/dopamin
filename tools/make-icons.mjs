// Draws the app icons in code and saves them as PNG (Android/iOS need raster icons to install the app).
// Run: node tools/make-icons.mjs  (needs Playwright). The PNGs in icons/ are committed.
import { createRequire } from 'node:module';
import { writeFile, mkdir } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();

// scale < 1 leaves room around the picture: "maskable" icons get cut into circles or rounded squares.
const draw = (size, scale) => page.evaluate(([size, scale]) => {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'), m = size / 2, u = (size / 2) * scale;
  const bg = g.createRadialGradient(m, m * 0.9, 0, m, m, size * 0.75);
  bg.addColorStop(0, '#3a1250'); bg.addColorStop(1, '#0b0716');
  g.fillStyle = bg; g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = 'lighter';
  const glow = (x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${col},0.95)`); gr.addColorStop(0.35, `rgba(${col},0.35)`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  glow(m, m, u * 1.1, '255,61,139');
  glow(m, m, u * 0.7, '125,249,255');
  g.globalCompositeOperation = 'source-over';
  // ring
  g.lineWidth = u * 0.09; g.strokeStyle = '#ffd23f'; g.shadowColor = '#ff9d00'; g.shadowBlur = u * 0.2;
  g.beginPath(); g.arc(m, m, u * 0.62, -Math.PI * 0.15, Math.PI * 1.55); g.stroke();
  // core
  g.shadowColor = '#7df9ff'; g.shadowBlur = u * 0.3; g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(m, m, u * 0.26, 0, Math.PI * 2); g.fill();
  // sparks
  g.shadowColor = '#50ffc8'; g.fillStyle = '#b9ffe9';
  for (const [dx, dy, r] of [[0.62, -0.62, 0.11], [-0.7, 0.45, 0.08], [0.55, 0.62, 0.07]]) {
    const x = m + dx * u, y = m + dy * u, s = r * u;
    g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s * 0.7, y); g.lineTo(x, y + s); g.lineTo(x - s * 0.7, y); g.closePath(); g.fill();
  }
  return c.toDataURL('image/png').split(',')[1];
}, [size, scale]);

await mkdir('icons', { recursive: true });
for (const [name, size, scale] of [['icon-192', 192, 0.9], ['icon-512', 512, 0.9], ['maskable-512', 512, 0.68], ['apple-touch-icon', 180, 0.8]]) {
  await writeFile(`icons/${name}.png`, Buffer.from(await draw(size, scale), 'base64'));
  console.log('icons/' + name + '.png');
}
await browser.close();
