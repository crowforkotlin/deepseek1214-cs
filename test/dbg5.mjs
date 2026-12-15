import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,600)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.addStyleTag({ content: '*{animation-duration:0.001s !important; transition:none !important;}' });
await page.evaluate(() => __cs.startNoLock());
await page.waitForTimeout(400);
for (const w of ['p9','vandal','longbow','viper','knife']) {
  const r = await page.evaluate((w) => {
    const vm = __cs.viewmodel; const T = __cs.THREE; const g = __cs.game; const p = g.player;
    if (w !== 'p9' && w !== 'knife') { p.primary = w; p.ammo.primary = {mag: __cs.WEAPONS[w].mag, reserve: 90}; g.selectPlayerSlot('primary', null, {force:true}); }
    else if (w==='p9') { g.selectPlayerSlot('pistol', null, {force:true}); }
    else { g.selectPlayerSlot('knife', null, {force:true}); }
    vm.equipT = 1; vm.reloadT = -1; vm.boltT = -1; vm.swingT = -1; vm.applyRest();
    vm.rig.updateMatrixWorld(true);
    const pts = {center:[0,0.02,-0.25], muzzle:[0,0.03,-0.9], rear:[0,0,0.3], grip:[0,-0.1,0.08]};
    const out = {};
    for (const [k, arr] of Object.entries(pts)) { const v = new T.Vector3(...arr); vm.rig.localToWorld(v); const world=v.clone(); v.project(vm.camera); out[k] = [Math.round((v.x*0.5+0.5)*1440), Math.round((1-(v.y*0.5+0.5))*900), +world.z.toFixed(2)]; }
    return { rest: vm.rest, out, rigPos: vm.rig.position.toArray() };
  }, w);
  console.log(w, JSON.stringify(r));
}
await page.evaluate(() => { document.getElementById('hud').style.display='none'; });
await page.evaluate(() => { const vm=__cs.viewmodel, T=__cs.THREE, g=__cs.game, p=g.player; p.primary='vandal'; p.ammo.primary={mag:30,reserve:90}; g.selectPlayerSlot('primary',null,{force:true}); vm.equipT=1; vm.applyRest(); document.getElementById('fx-vignette').style.display='none'; });
await page.waitForTimeout(900);
await page.screenshot({ path: 'test/vm-vandal-clean.png' });
await browser.close();
