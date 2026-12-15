import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,800)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => __cs.startNoLock());
const out = await page.evaluate(() => {
  const g = __cs.game; g.hud = null; const realBots = g.bots.slice(); const step = 1/45; const log = [];
  g.startMatch(); g.timer = 0.001; g.update(0.02); g.update(0.02);
  const p = g.player; const r0 = g.agentById.r0; g.bots = [r0];
  r0.alive = true; r0.hp = 100; r0.armor = 100; r0.primary = null; r0.pistol = 'p9'; r0.ammo = { primary: null, pistol: { mag: 12, reserve: 48 } };
  r0.x = 32.5; r0.z = 48; const yaw = Math.atan2(-(41.5 - 32.5), 0);
  r0.yaw = yaw; r0.ai.firstLive = false; r0.ai.state = 'hold'; r0.ai.goal = { x: 32.5, z: 48 }; r0.ai.path = []; r0.ai.holdYaw = yaw; r0.ai.scanPhase = 0; r0.ai.reactionTimer = 0; r0.ai.nadeCooldown = 99; r0.nades = {he:0,flash:0,smoke:0,molotov:0};
  p.alive = true; p.hp = 100; p.armor = 100; p.x = 41.5; p.z = 48; p.eyeHeight = 1.62; p.input.forward=p.input.back=p.input.left=p.input.right=false;
  let t = 0;
  while (t < 14) {
    g.update(step); t += step;
    if (Math.round(t / step) % 45 === 0) log.push(`t=${t.toFixed(1)} hp=${p.hp.toFixed(0)} r0@${r0.x.toFixed(1)},${r0.z.toFixed(1)} yaw=${r0.yaw.toFixed(2)} ammo=${r0.ammo.pistol.mag}/${r0.ammo.pistol.reserve} reload=${r0.ai.reloading}/${r0.ai.reloadTimer.toFixed(2)} shots=${r0.roundShots} vis=${r0.ai.visibleTargetId} burst=${r0.ai.burstLeft} cd=${r0.ai.burstCooldown.toFixed(2)} ft=${r0.ai.fireTimer.toFixed(2)} state=${r0.ai.state} phase=${g.phase} pAlive=${p.alive}`);
  }
  return log;
});
out.forEach(l => console.log(l));
await browser.close();
