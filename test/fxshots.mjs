import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 700)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.addStyleTag({ content: '*{animation-duration:0.001s !important; transition:none !important;}' });
const frames = async (n = 2) => { await page.evaluate((n) => new Promise(res => { let k = 0; const f = () => { if (++k >= n) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }), n); };
await page.evaluate(() => __cs.startNoLock());
await frames(2);
// helper inside page: manual sim including world/effects
await page.evaluate(() => {
  window.__simFx = (sec) => {
    const g = __cs.game, e = __cs.effects, w = __cs.world; const step = 1 / 50; let t = 0;
    while (t < sec) {
      g.update(step); w.update(step);
      const h = __cs.renderer.domElement.height; const sc = h / (2 * Math.tan((__cs.camera.fov * Math.PI / 180) / 2));
      e.update(step, sc); t += step;
      if (g.phase === 'roundEnd' || g.phase === 'matchEnd') break;
    }
  };
  window.__stage = () => {
    const g = __cs.game, p = g.player;
    __cs.setPaused(true); document.getElementById('pause-overlay').classList.add('hidden');
    document.getElementById('hud').style.opacity = '0';
    g.phase = 'live'; g.timer = 80;
    g.bots = [];
    p.alive = true; p.hp = 100; p.x = 57; p.z = 20; p.yaw = 0; __cs.lookAt(57, 1.2, 12); p.equipTimer = 0; p.fireTimer = 0; p.activeSlot = 'primary'; p.primary = 'vandal';
    __cs.viewmodel.setWeapon('vandal', { animate: false }); __cs.viewmodel.equipT = 1; __cs.viewmodel.applyRest();
    g.activeFires.length = 0; g.activeSmokes.length = 0; g.clearGrenades(); g.effects.reset();
  };
});
// 1. smoke
await page.evaluate(() => {
  __stage(); const g = __cs.game, p = g.player;
  g.spawnGrenade(p, 'smoke', { x: 57, y: 0.5, z: 12 }, { x: 0, y: 0, z: 0 });
  __simFx(2.3);
});
await frames(2); await page.screenshot({ path: 'test/fx-smoke.png' }); console.log('smoke');
// 2. molotov
await page.evaluate(() => {
  __cs.setPaused(false); __stage(); const g = __cs.game, p = g.player;
  g.spawnGrenade(p, 'molotov', { x: 57, y: 0.5, z: 13 }, { x: 0, y: 0, z: 0 });
  __simFx(2.4);
});
await frames(2); await page.screenshot({ path: 'test/fx-fire.png' }); console.log('fire');
// 3. HE explosion
await page.evaluate(() => {
  __cs.setPaused(false); __stage(); const g = __cs.game, p = g.player;
  g.spawnGrenade(p, 'he', { x: 57, y: 0.5, z: 12 }, { x: 0, y: 0, z: 0 });
  for (let i = 0; i < 100; i++) { // 1.66s just at fuse 1.65
    g.update(1/50); __cs.world.update(1/50);
    __cs.effects.update(1/50, __cs.renderer.domElement.height / (2 * Math.tan((__cs.camera.fov * Math.PI / 180) / 2)));
    if (g.grenades.length === 0) break;
  }
  // advance 2 more tiny effect steps for burst growth
  __cs.effects.update(0.02, 500);
});
await frames(1); await page.screenshot({ path: 'test/fx-he.png' }); console.log('he');
// 4. flash pop
await page.evaluate(() => {
  __cs.setPaused(false); __stage(); const g = __cs.game, p = g.player;
  g.spawnGrenade(p, 'flash', { x: 57, y: 0.5, z: 12 }, { x: 0, y: 0, z: 0 });
  for (let i = 0; i < 100; i++) { g.update(1/50); __cs.world.update(1/50); __cs.effects.update(1/50, 500); if (g.grenades.length === 0) break; }
});
await frames(1); await page.screenshot({ path: 'test/fx-flash.png' }); console.log('flash');
await browser.close();
