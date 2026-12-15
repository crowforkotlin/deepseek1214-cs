import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 760 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,600)));
page.on('console', m => { if (m.type() !== 'log') console.log('['+m.type()+']', m.text().slice(0,300)); });
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => __cs.startNoLock());
await page.waitForTimeout(400);
console.log(await page.evaluate(() => {
  const vm = __cs.viewmodel; const T = __cs.THREE;
  const rig = vm.rig; rig.updateMatrixWorld(true);
  const cam = vm.camera;
  const p = new T.Vector3(0, 0.03, -0.09); rig.localToWorld(p); const orig = p.clone(); p.project(cam);
  return { currentId: vm.currentId, weaponVisible: vm.weapon && vm.weapon.visible, rigPos: rig.position.toArray(), rigScale: rig.scale.toArray(), weaponChildren: vm.weapon ? vm.weapon.children.length : -1, worldPos: orig.toArray(), ndc: p.toArray(), camPos: cam.position.toArray(), camRot: cam.rotation.toArray(), rigInScene: !!rig.parent, weaponParent: vm.weapon && vm.weapon.parent === rig, sceneChildren: vm.scene.children.length, autoClear: __cs.renderer.autoClear };
}));
await browser.close();
