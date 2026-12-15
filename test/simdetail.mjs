import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,900)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => __cs.startNoLock());
const res = await page.evaluate(() => {
  const g = __cs.game; const step = 1/45; let t = 0; const out = [];
  // run until first planted
  while (t < 120 && g.phase !== 'planted') { g.update(step); t += step; }
  out.push({ ev: 'planted', time: g.time, site: g.bomb.site, by: g.bomb.planterName, x: g.bomb.x, z: g.bomb.z });
  let lastKill = 0, acc = 0;
  while (g.phase === 'planted' && t < 180) {
    g.update(step); t += step; acc += step;
    if (acc >= 0.6) {
      acc = 0;
      const alive = g.allAgents.filter(a => a.alive).map(a => `${a.name}(${a.team})@${a.x.toFixed(0)},${a.z.toFixed(0)} hp${Math.round(a.hp)} ${a.isPlayer ? 'player' : (a.ai.isBotDefuser ? 'DEFUSER ' : '') + a.ai.state + (a.ai.planting ? '/planting' : '') + (a.ai.defusing ? '/defusing' : '')}`);
      out.push({ t: +g.time.toFixed(1), bombT: +g.bomb.timer.toFixed(1), def: g.bomb.defuserId ? `${g.bomb.defuserId}:${g.bomb.defuseProgress.toFixed(1)}/${g.bomb.defuseTotal}` : '-', alive });
    }
  }
  out.push({ ev: 'end', phase: g.phase, reason: g.lastRoundSummary && g.lastRoundSummary.reason, title: g.lastRoundSummary && g.lastRoundSummary.reasonTitle, time: g.time });
  return out;
});
for (const r of res) { if (r.ev) console.log(JSON.stringify(r)); else console.log(`t=${r.t} bombT=${r.bombT} def=${r.def} | ${r.alive.join(' | ')}`); }
await browser.close();
