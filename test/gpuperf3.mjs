import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const exe = path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome');
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 400)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
const raf = async (label, ms = 2500) => {
  const r = await page.evaluate(async (ms) => {
    const t0 = performance.now(); let n = 0, start = 0, gaps = [];
    await new Promise(res => { function f(ts) { if (n > 0) gaps.push(ts - start); start = ts; n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
    gaps.sort((a,b)=>a-b);
    return { fps: +(n / ((performance.now() - t0) / 1000)).toFixed(1), med: +gaps[Math.floor(gaps.length/2)].toFixed(1), p10: +gaps[Math.floor(gaps.length*0.1)].toFixed(1), pr: +__cs.renderer.getPixelRatio().toFixed(2) };
  }, ms);
  console.log(label, JSON.stringify(r));
};
await page.waitForTimeout(500);
await raf('menu');
await page.evaluate(() => { __cs.startNoLock(); __cs.skipBuy(); });
await raf('live t0-2.5');
await raf('live t2.5-5');
await raf('live t5-7.5');
await page.evaluate(() => { const g = __cs.game; __cs.teleport(57, 17, 0, 0); __cs.lookAt(57, 1.3, 11); });
await raf('live A site');
// instrument light count
console.log(await page.evaluate(() => { let pl = 0, dl = 0; __cs.camera.parent.traverse(o => { if (o.isPointLight && o.visible) pl++; if (o.isDirectionalLight) dl++; }); return { pointLights: pl, dirLights: dl, pr: __cs.renderer.getPixelRatio(), size: [__cs.renderer.domElement.width, __cs.renderer.domElement.height] }; }));
await browser.close();
