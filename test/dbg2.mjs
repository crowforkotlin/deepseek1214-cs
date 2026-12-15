import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,400)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => __cs.startNoLock());
await page.waitForTimeout(300);
await page.evaluate(() => __cs.game.openBuyMenu());
await page.waitForTimeout(500);
console.log(await page.evaluate(() => {
  const m = document.getElementById('buy-menu'); const f = m.querySelector('.buy-frame');
  const cs = getComputedStyle(f); const r = f.getBoundingClientRect();
  return { menuCls: m.className, frameRect: [r.x,r.y,r.width,r.height], opacity: cs.opacity, display: cs.display, vis: cs.visibility, bg: cs.backgroundColor, anim: cs.animationName, items: document.getElementById('buy-items').children.length, tabs: document.getElementById('buy-tabs').children.length, htmlLen: f.innerHTML.length };
}));
await page.screenshot({ path: 'test/shot-buymenu-dbg.png' });
await browser.close();
