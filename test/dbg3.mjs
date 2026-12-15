import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => __cs.startNoLock());
await page.waitForTimeout(300);
await page.evaluate(() => __cs.game.openBuyMenu());
for (const wait of [100, 400, 1000, 2000]) {
  await page.waitForTimeout(wait);
  console.log(wait, await page.evaluate(() => { const f = document.querySelector('.buy-frame'); const a = f.getAnimations(); return { op: getComputedStyle(f).opacity, anims: a.map(x => ({t: x.currentTime, state: x.playState, name: x.animationName})), hidden: document.getElementById('buy-menu').className }; }));
}
const fps = await page.evaluate(() => new Promise(res => { let n=0; const t0=performance.now(); function f(){ n++; if (performance.now()-t0 < 1000) requestAnimationFrame(f); else res(n); } requestAnimationFrame(f); }));
console.log('fps', fps);
await browser.close();
