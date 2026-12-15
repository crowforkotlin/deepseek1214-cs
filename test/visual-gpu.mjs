import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 700)));
page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') console.log('[console]', m.type(), m.text().slice(0, 200)); });
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.addStyleTag({ content: `*{animation-duration:0.001s !important; animation-delay:0s !important; transition:none !important;} #hitmarker.show span{opacity:1 !important;}` });
await page.evaluate(() => { const r = __cs.renderer; r.setPixelRatio = () => {}; });
const frames = async (n = 2) => { await page.evaluate((n) => new Promise(res => { let k = 0; const f = () => { if (++k >= n) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }), n); };
const shot = async (name) => { await page.screenshot({ path: `test/${name}.png` }); console.log('shot', name); };
await frames(4); await shot('g-start');
await page.evaluate(() => __cs.startNoLock());
await frames(2);
await page.evaluate(() => { const g = __cs.game; g.player.money = 7000; g.openBuyMenu(); g.buyCategory = 5; });
await frames(2); await shot('g-buy');
await page.evaluate(() => {
  const g = __cs.game, p = g.player, vm = __cs.viewmodel;
  g.closeBuyMenu(); g.buyItem(p, 'armor'); g.buyItem(p, 'vandal'); g.buyItem(p, 'kit'); g.buyItem(p, 'smoke'); g.buyItem(p, 'flash'); g.buyItem(p, 'he');
  g.timer = 0.001; for (let i = 0; i < 4; i++) g.update(1 / 50);
  __cs.setPaused(true); document.getElementById('pause-overlay').classList.add('hidden');
  p.x = 57; p.z = 17.3; p.yaw = 0; p.pitch = 0; p.jumpY = 0; p.eyeHeight = 1.62; p.activeSlot = 'primary'; p.scoped = false; p.equipTimer = 0; p.fireTimer = 0;
  vm.setWeapon('vandal', { animate: false }); vm.equipT = 1; vm.applyRest();
  g.hud.bannerTimer = 0; g.hud.el.banner.classList.add('hidden');
  const r0 = g.agentById.r0, b0 = g.agentById.b0;
  r0.alive = true; r0.hp = 54; r0.armor = 0; r0.x = 57; r0.z = 11.4; r0.model.reset(57, 11.4, Math.PI); r0.model.setWeapon('viper');
  r0.model.update(0.016, { x: 57, z: 11.4, yaw: Math.PI + 0.12, pitch: 0.03, speed: 0 });
  b0.alive = true; b0.x = 53.4; b0.z = 14.4; b0.hp = 86; b0.model.reset(53.4, 14.4, -0.35); b0.model.setWeapon('ranger'); b0.model.setHp(86);
  b0.model.update(0.016, { x: 53.4, z: 14.4, yaw: -0.35, pitch: 0.04, speed: 0 });
  __cs.lookAt(57, 1.22, 11.4);
  p.lastShotTime = g.time; p.recoilAccumPitch = 0; p.recoilAccumYaw = 0;
  g.onFireDown(); g.onFireUp();
  vm.kick = 1; vm.kickRot = 1; vm.flash.visible = true; vm.flash.material.opacity = 1; vm.flash.position.copy(vm.weapon.userData.muzzle.position); vm.flash.scale.set(0.42, 0.42, 1); vm.flash.material.rotation = 0.7; vm.flashLife = 5;
  document.getElementById('hitmarker').classList.add('show');
  g.hud.onKill({ killerName: '你', killerTeam: 'blue', victimName: '赤狐', victimTeam: 'red', weaponShort: 'Vandal', headshot: true, playerInvolved: true, playerKill: true, playerDeath: false, reward: 300 });
});
await frames(2); await shot('g-combat');
// mid warehouse view
await page.evaluate(() => { const g = __cs.game, p = g.player; document.getElementById('hitmarker').classList.remove('show'); document.querySelectorAll('#hitmarker span').forEach(s => s.style.opacity = '0'); p.x = 36; p.z = 37; __cs.lookAt(36, 1.35, 27); });
await frames(2); await shot('g-mid');
// B lane view
await page.evaluate(() => { const g = __cs.game, p = g.player; p.x = 10; p.z = 35; __cs.lookAt(10, 1.3, 19); });
await frames(2); await shot('g-blane');
// A long underpass
await page.evaluate(() => { const g = __cs.game, p = g.player; p.x = 61; p.z = 44; __cs.lookAt(60, 1.5, 22); });
await frames(2); await shot('g-along');
await browser.close();
