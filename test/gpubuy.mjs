import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const exe = path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome');
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.waitForTimeout(2500);
const raf = async (label, ms = 2200) => {
  const r = await page.evaluate(async (ms) => {
    const t0 = performance.now(); let n = 0, start = 0, gaps = [];
    await new Promise(res => { function f(ts) { if (n > 0) gaps.push(ts - start); start = ts; n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
    gaps.sort((a,b)=>a-b);
    return { fps: +(n / ((performance.now() - t0) / 1000)).toFixed(1), med: +gaps[Math.floor(gaps.length/2)].toFixed(1), pr: +__cs.renderer.getPixelRatio().toFixed(2) };
  }, ms);
  console.log(label, JSON.stringify(r));
};
await raf('menu');
await page.evaluate(() => { __cs.startNoLock(); });
await page.waitForTimeout(500);
await raf('buy phase HUD');
await page.evaluate(() => { __cs.game.openBuyMenu(); __cs.game.buyCategory = 6; });
await page.waitForTimeout(400);
await raf('buy menu open');
await page.evaluate(() => { __cs.skipBuy(); });
await page.waitForTimeout(400);
await raf('live');
await browser.close();
