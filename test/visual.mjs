import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 700)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.addStyleTag({ content: `*{animation-duration:0.001s !important; animation-delay:0s !important; transition:none !important;} #hitmarker.show span{opacity:1 !important;}` });
const frames = async (n = 2) => { await page.evaluate((n) => new Promise(res => { let k = 0; const f = () => { if (++k >= n) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }), n); };
const shot = async (name) => { await page.screenshot({ path: `test/${name}.png` }); console.log('shot', name); };

await frames(3);
await shot('s2-start');

await page.evaluate(() => __cs.startNoLock());
await frames(2);
await page.evaluate(() => { const g = __cs.game; g.player.money = 5200; g.openBuyMenu(); g.buyCategory = 5; });
await frames(2);
await shot('s2-buymenu-gear');
await page.evaluate(() => { __cs.game.buyCategory = 3; });
await frames(2);
await shot('s2-buymenu-sniper');

// prepare live combat scene
await page.evaluate(() => {
  const g = __cs.game, p = g.player;
  g.closeBuyMenu();
  g.buyItem(p, 'armor'); g.buyItem(p, 'vandal'); g.buyItem(p, 'smoke'); g.buyItem(p, 'flash'); g.buyItem(p, 'kit');
  g.timer = 0.001;
  for (let i = 0; i < 4; i++) g.update(1 / 50);
});
await frames(2);
await page.evaluate(() => {
  const g = __cs.game, p = g.player, vm = __cs.viewmodel;
  __cs.setPaused(true);
  document.getElementById('pause-overlay').classList.add('hidden');
  g.phase = 'live'; g.timer = 77;
  p.alive = true; p.x = 57; p.z = 17.3; p.yaw = 0; p.pitch = 0; p.jumpY = 0; p.eyeHeight = 1.62; p.activeSlot = 'primary'; p.scoped = false; p.equipTimer = 0; p.fireTimer = 0;
  vm.setWeapon('vandal', { animate: false }); vm.equipT = 1; vm.applyRest();
  const r0 = g.agentById.r0, b0 = g.agentById.b0;
  r0.alive = true; r0.hp = 54; r0.armor = 0; r0.x = 57; r0.z = 11.4;
  r0.model.reset(57, 11.4, Math.PI); r0.model.setWeapon('viper'); r0.model.setHp(54);
  r0.model.root.position.set(57, 0, 11.4); r0.model.root.rotation.y = Math.PI + 0.12;
  r0.model.update(0.016, { x: 57, z: 11.4, yaw: Math.PI + 0.12, pitch: 0.03, speed: 0 });
  b0.alive = true; b0.x = 53.4; b0.z = 14.4; b0.hp = 86;
  b0.model.reset(53.4, 14.4, -0.35); b0.model.setWeapon('ranger'); b0.model.setHp(86);
  b0.model.update(0.016, { x: 53.4, z: 14.4, yaw: -0.35, pitch: 0.04, speed: 0 });
  __cs.lookAt(57, 1.22, 11.4);
  p.lastShotTime = g.time; p.recoilAccumPitch = 0; p.recoilAccumYaw = 0;
  g.onFireDown(); g.onFireUp();
  // force visible muzzle flash + hitmarker for the still frame
  vm.kick = 1; vm.kickRot = 1; vm.flash.visible = true; vm.flash.material.opacity = 1;
  vm.flash.position.copy(vm.weapon.userData.muzzle.position); vm.flash.scale.set(0.42, 0.42, 1); vm.flash.material.rotation = 0.7; vm.flashLife = 5;
  const hm = document.getElementById('hitmarker'); hm.classList.add('show');
});
await frames(2);
await shot('s2-combat');

// scoped sniper view
await page.evaluate(() => {
  const g = __cs.game, p = g.player, vm = __cs.viewmodel;
  document.getElementById('hitmarker').classList.remove('show');
  document.querySelectorAll('#hitmarker span').forEach(s => s.style.opacity = '0');
  p.primary = 'longbow'; p.ammo.primary = { mag: 5, reserve: 25 }; p.activeSlot = 'primary'; p.scoped = true; p.equipTimer = 0;
  vm.setWeapon('longbow', { animate: false }); vm.equipT = 1; vm.applyRest();
  __cs.teleport(61, 40, 0, 0); __cs.lookAt(58, 1.6, 12);
});
await frames(4);
await shot('s2-scope');

// defuse scene
await page.evaluate(() => {
  __cs.setPaused(false);
  const g = __cs.game, p = g.player;
  g.bots.length = 0;
  g.blueSide = 'defend'; g.halfSwapFlag = false; g.startRound();
  g.player.money = 1500; g.buyItem(p, 'kit'); g.buyItem(p, 'armor');
  g.timer = 0.001; g.update(0.02); g.update(0.02); g.update(0.02);
  const r0 = g.agentById.r0; r0.x = 15; r0.z = 13; g.plantBomb(r0, 'B');
  p.x = 15; p.z = 14.35; p.yaw = 0; __cs.lookAt(15, 0.25, 13); p.input.use = true;
  for (let i = 0; i < 118; i++) g.update(1 / 50);
  g.hud.bannerTimer = 0; g.hud.el.banner.classList.add('hidden');
  __cs.setPaused(true);
  document.getElementById('pause-overlay').classList.add('hidden');
});
await frames(3);
await shot('s2-defuse');

// spectate bot planting
await page.evaluate(() => {
  const g = __cs.game, p = g.player;
  p.alive = false; p.hp = 0; p.input.use = false;
  g.phase = 'live'; g.bomb.planted = false; g.world.bomb.visible = false;
  g.activeFires.length = 0; g.activeSmokes.length = 0;
  g.bots = g.bots.concat([g.agentById.r0]);
  const b0 = g.agentById.b0;
  b0.alive = true; b0.hp = 82; b0.x = 15; b0.z = 13; b0.ai.planting = true; b0.ai.plantTimer = 1.78; b0.ai.isPlanter = true; b0.ai.side = 'attack'; b0.ai.attackSite = 'B';
  b0.model.reset(15, 13, Math.PI); b0.model.setWeapon('vandal'); b0.model.setHp(82);
  b0.model.root.position.set(15, 0, 13); b0.model.root.rotation.y = Math.PI;
  b0.model.update(0.016, { x: 15, z: 13, yaw: Math.PI, pitch: -0.48, speed: 0, planting: true });
  p.spectateTarget = b0; p.spectateDelay = 0;
  g.time += 1;
});
await frames(3);
await shot('s2-spectate-plant');

// round end overlay
await page.evaluate(() => {
  __cs.setPaused(false);
  const g = __cs.game, p = g.player;
  g.bots.length = 0;
  g.startMatch();
  g.timer = 0.001; g.update(0.02); g.update(0.02);
  p.roundKillReward = 600; p.roundKills = 2; p.kills = 2; p.money += 600;
  g.endRound('blue', 'explosion');
});
await frames(2);
await shot('s2-roundend');

// match overlay
await page.evaluate(() => { const g = __cs.game; g.scores = { blue: 5, red: 3 }; g.finishMatch(); });
await frames(2);
await shot('s2-matchend');
await browser.close();
