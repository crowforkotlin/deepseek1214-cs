import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,400)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.addStyleTag({ content: '*{animation-duration:0.001s !important; transition:none !important;}' });
await page.evaluate(() => __cs.startNoLock());
await page.waitForTimeout(500);
await page.evaluate(() => { __cs.skipBuy(); __cs.teleport(36, 46, 0, 0); __cs.lookAt(36, 1.4, 34); });
await page.waitForTimeout(1200);
for (const [w, slot] of [['p9','pistol'],['deagle','pistol'],['viper','primary'],['vandal','primary'],['ranger','primary'],['longbow','primary'],['breacher','primary'],['knife','knife']]) {
  await page.evaluate(({w, slot}) => {
    const p = __cs.game.player; const vm = __cs.viewmodel;
    if (slot==='primary') { p.primary = w; p.ammo.primary = {mag: __cs.WEAPONS[w].mag, reserve: __cs.WEAPONS[w].reserve}; }
    else if (slot==='pistol') p.pistol = w;
    __cs.game.selectPlayerSlot(slot, null, {force:true});
    vm.equipT = 1; vm.reloadT = -1; vm.boltT = -1; vm.swingT = -1; vm.kick = 0; vm.kickRot = 0; vm.applyRest();
  }, {w, slot});
  await page.waitForTimeout(700);
  await page.evaluate(() => { const vm = __cs.viewmodel; vm.equipT = 1; vm.applyRest(); });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `test/vm-${w}.png` });
}
await browser.close();
