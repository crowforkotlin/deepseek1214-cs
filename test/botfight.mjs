import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,800)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => __cs.startNoLock());
const out = await page.evaluate(() => {
  const g = __cs.game; const realHud = g.hud; g.hud = null; const realBots = g.bots.slice(); const step = 1/45; const res = [];
  function trial(weaponId, playerArmor, strafe, crouch, dist) {
    g.bots = realBots.slice(); g.startMatch(); g.timer = 0.001; g.update(0.02); g.update(0.02);
    const p = g.player; const r0 = g.agentById.r0;
    // freeze all other bots: only r0 acts
    g.bots = [r0];
    ['b0','b1','b2','b3'].forEach(id => { g.agentById[id].alive = false; g.agentById[id].model.root.visible = false; });
    r0.alive = true; r0.hp = 100; r0.armor = 100; r0.primary = weaponId === 'p9' ? null : weaponId; r0.pistol = weaponId === 'p9' ? 'p9' : 'p9';
    r0.money = 0; r0.ammo.primary = weaponId === 'p9' ? null : { mag: __cs.WEAPONS[weaponId].mag, reserve: 90 }; r0.ammo.pistol = { mag: 12, reserve: 48 };
    r0.model.setWeapon(weaponId); r0.ammo = weaponId === 'p9' ? { primary: null, pistol: { mag: 12, reserve: 48 } } : { primary: { mag: __cs.WEAPONS[weaponId].mag, reserve: 90 }, pistol: { mag: 12, reserve: 48 } };
    r0.x = 32.5; r0.z = 48; r0.yaw = Math.atan2(-(41.5 - 32.5), -(48 - 48)); // face player
    r0.ai.firstLive = false; r0.ai.state = 'hold'; r0.ai.goal = { x: 32.5, z: 48 }; r0.ai.path = []; r0.ai.holdYaw = r0.yaw; r0.ai.scanPhase = 0; r0.ai.reactionTimer = 0; r0.ai.nadeCooldown = 99; r0.nades = {he:0,flash:0,smoke:0,molotov:0};
    r0.ai.attackSite = 'A'; r0.ai.side = 'defend';
    p.alive = true; p.hp = 100; p.armor = playerArmor; p.x = 41.5; p.z = 48; p.eyeHeight = 1.62; p.jumpY = 0; p.input.forward = p.input.back = p.input.left = p.input.right = false; p.input.crouch = !!crouch; p.vx = 0; p.vz = 0; p.speed = 0; p.armor = playerArmor;
    let t = 0, firstShot = -1, firstDmg = -1, deadT = -1, shotsAtKill = 0, strafeDir = 0, strafeT = 0;
    const los = __cs.Map.losClear(r0.x, 1.5, r0.z, p.x, 1.2, p.z);
    while (t < 12 && p.alive) {
      if (strafe) { strafeT -= step; if (strafeT <= 0) { strafeT = 0.35 + Math.random() * 0.3; strafeDir = strafeDir === 1 ? -1 : 1; p.input.right = strafeDir === 1; p.input.left = strafeDir === -1; p.input.forward = false; } }
      const hpBefore = p.hp;
      g.update(step); t += step;
      if (firstShot < 0 && r0.roundShots > 0) firstShot = t;
      if (firstDmg < 0 && p.hp < hpBefore) firstDmg = t;
    }
    if (!p.alive) { deadT = t; shotsAtKill = r0.roundShots; }
    return { weaponId, armor: playerArmor, strafe: !!strafe, crouch: !!crouch, los, firstShot: firstShot < 0 ? null : +firstShot.toFixed(2), firstDmg: firstDmg < 0 ? null : +firstDmg.toFixed(2), deadT: deadT < 0 ? null : +deadT.toFixed(2), hpLeft: Math.round(p.hp), shotsAtKill, botShotsTotal: r0.roundShots };
  }
  for (const w of ['p9', 'viper', 'ranger', 'vandal', 'longbow', 'breacher', 'deagle']) res.push(trial(w, 100, false, false));
  res.push(trial('ranger', 100, true, false));
  res.push(trial('ranger', 100, true, true));
  res.push(trial('vandal', 100, true, false));
  res.push(trial('viper', 100, true, false));
  res.push(trial('longbow', 100, true, false));
  res.push(trial('p9', 0, false, false));
  g.hud = realHud;
  return res;
});
for (const r of out) console.log(JSON.stringify(r));
await browser.close();
