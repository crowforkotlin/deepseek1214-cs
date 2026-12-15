import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,500)));
page.on('console', m => { if (m.type()==='error' && !m.text().includes('404')) console.log('[err]', m.text()); });
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.addStyleTag({ content: '*{animation-duration:0.001s !important; animation-delay:0s !important; transition:none !important;}' });
await page.evaluate(() => __cs.startNoLock());
await page.waitForTimeout(600);
await page.evaluate(() => __cs.game.openBuyMenu());
await page.waitForTimeout(900);
await page.screenshot({ path: 'test/s-buymenu.png' });
await page.evaluate(() => { __cs.game.closeBuyMenu(); __cs.skipBuy(); });
await page.waitForTimeout(1600);
// free camera-ish: teleport player positions for shots while live (bots may move)
const info = await page.evaluate(() => ({ calls: __cs.renderer.info.render.calls, tris: __cs.renderer.info.render.triangles, geos: __cs.renderer.info.memory.geometries }));
console.log('render info', info);
await page.screenshot({ path: 'test/s-live-tspawn.png' });
// teleport to mid looking at container
await page.evaluate(() => { __cs.teleport(36, 41, 0, 0); __cs.lookAt(36, 1.3, 30); });
await page.waitForTimeout(1200);
await page.screenshot({ path: 'test/s-mid.png' });
// A site from A short top looking at site
await page.evaluate(() => { __cs.teleport(52, 17, 0, 0); __cs.lookAt(58, 1.3, 8); });
await page.waitForTimeout(1200);
await page.screenshot({ path: 'test/s-asite.png' });
// B lane view
await page.evaluate(() => { __cs.teleport(10, 34, 0, 0); __cs.lookAt(10, 1.2, 20); });
await page.waitForTimeout(1200);
await page.screenshot({ path: 'test/s-blane.png' });
// A long view toward underpass
await page.evaluate(() => { __cs.teleport(60, 44, 0, 0); __cs.lookAt(61, 1.6, 22); });
await page.waitForTimeout(1200);
await page.screenshot({ path: 'test/s-along.png' });
await browser.close();
