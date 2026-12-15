import { chromium } from 'playwright-core';
import os from 'node:os';
import path from 'node:path';
const exe = path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome');
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', m => { if (m.type() === 'error') console.log('[console err]', m.text()); });
page.on('pageerror', e => { console.log('[pageerror]', e.stack || e); });
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.waitForTimeout(800);
await page.click('#btn-start');
await page.waitForTimeout(1200);
console.log('state after click:', await page.evaluate(() => { const s = __cs.state(); return { phase: s.phase, started: s.started, paused: s.paused, locked: __cs.pointerLocked, round: s.round, timer: s.timer }; }));
await page.screenshot({ path: 'test/shot-buyphase.png' });
// open buy menu
await page.keyboard.press('KeyB');
await page.waitForTimeout(300);
await page.screenshot({ path: 'test/shot-buymenu.png' });
// buy rifle? money 800 not enough. buy armor: need category gear index 5: Q/E cycles; default category 2 rifles. Navigate Q x? from 2 to 5: E 3 times
await page.keyboard.press('KeyE'); await page.keyboard.press('KeyE'); await page.keyboard.press('KeyE');
await page.waitForTimeout(150);
await page.keyboard.press('Digit1'); // buy armor 650
await page.waitForTimeout(200);
await page.screenshot({ path: 'test/shot-buymenu2.png' });
console.log('after buy armor:', await page.evaluate(() => { const s = __cs.state(); return { money: s.money, armor: s.armor, notice: __cs.game.buyNotice }; }));
await page.keyboard.press('KeyB');
await page.waitForTimeout(200);
// skip buy and wait live
await page.evaluate(() => __cs.skipBuy());
await page.waitForTimeout(900);
console.log('state live:', await page.evaluate(() => { const s = __cs.state(); return { phase: s.phase, timer: s.timer, bots: s.bots.map(b => [b.name, b.primary, b.money, b.state]) }; }));
await page.screenshot({ path: 'test/shot-live.png' });
await browser.close();
