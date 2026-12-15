import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,800)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => __cs.startNoLock());
const out = await page.evaluate(() => {
  const g = __cs.game; g.hud = null; const step = 1/45; const log = [];
  g.startMatch(); g.timer = 0.001; g.update(0.02); g.update(0.02);
  const p = g.player; const b = g.agentById.b0; g.bots = [b];
  ['r0','r1','r2','r3'].forEach(id => { g.agentById[id].alive = false; }); g.agentById.r4.x = 40; g.agentById.r4.z = 6;
  p.x = 36; p.z = 48; // far away attacker idle
  b.alive = true; b.hp = 100; b.x = 12.9; b.z = 14.0; b.yaw = 0;
  b.ai.firstLive = false; b.ai.side = 'attack'; b.ai.attackSite = 'B'; b.ai.isPlanter = true; b.ai.plantSpot = { x: 13, z: 13 }; b.ai.finalGoal = { x: 13, z: 13 };
  b.ai.route = []; b.ai.routeIdx = 0; b.ai.state = 'hold'; b.ai.goal = { x: 13, z: 13 }; b.ai.holdYaw = 0;
  b.ai.path = __cs.Map.findPath(b.x, b.z, 13, 13, 0.42); b.ai.pathIdx = 0; b.ai.planting = false; b.ai.plantTimer = 0;
  log.push('path=' + JSON.stringify(b.ai.path) + ' siteAt=' + __cs.Map.siteAt(b.x, b.z));
  let t = 0;
  for (let i = 0; i < 90; i++) {
    g.update(step); t += step;
    if (i % 10 === 0) log.push(`t=${t.toFixed(2)} pos=${b.x.toFixed(2)},${b.z.toFixed(2)} st=${b.ai.state} planting=${b.ai.planting}/${b.ai.plantTimer.toFixed(2)} g=${b.ai.goal.x},${b.ai.goal.z} path=${b.ai.pathIdx}/${b.ai.path.length} route=${b.ai.routeIdx}/${b.ai.route.length} phase=${g.phase} stuck=${b.ai.stuckTimer.toFixed(2)}`);
    if (g.phase === 'planted') { log.push('PLANTED at ' + t.toFixed(2)); break; }
  }
  return log;
});
out.forEach(l => console.log(l));
await browser.close();
