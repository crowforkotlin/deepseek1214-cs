import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,900)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => __cs.startNoLock());
const out = await page.evaluate(() => {
  const g = __cs.game; g.hud = null; const step = 1/45; const rows = [];
  for (let m = 0; m < 6; m++) {
    g.startMatch(); let t = 0;
    while (g.phase !== 'matchEnd' && g.roundNumber <= 4 && t < 2500) {
      // record plan at live start
      if (g.phase === 'buy' && g.timer > 14.9) {
        var plan = g.bots.filter(b => b.team === 'blue').map(b => ({ n: b.name, site: b.ai.attackSite, planter: b.ai.isPlanter, spot: b.ai.plantSpot, esc: b.ai.escortSpot }));
      }
      g.update(step); t += step;
      if (g.phase === 'roundEnd' && g.roundEndTimer < 4.25) {
        const s = g.roundEndInfo;
        const bots = g.bots.filter(b => b.team === 'blue');
        rows.push({ m, r: s.roundNumber, reason: s.reason, planted: g.bomb.planted, site: g.bomb.site, plan: plan.map(p => `${p.n}:${p.site}${p.planter?'*':''}`).join(' '), bots: bots.map(b => `${b.name}:${b.ai.attackSite}${b.ai.isPlanter?'*':''} ${b.alive?'ALIVE':'dead'} @${b.x.toFixed(0)},${b.z.toFixed(0)} st=${b.ai.state} plant=${b.ai.planting}/${b.ai.plantTimer.toFixed(1)} goal=${b.ai.goal?b.ai.goal.x.toFixed(0)+','+b.ai.goal.z.toFixed(0):'-'} spot=${b.ai.plantSpot?b.ai.plantSpot.x.toFixed(0)+','+b.ai.plantSpot.z.toFixed(0):'-'}`).join(' | ') });
        g.skipRoundEnd();
      }
    }
  }
  return rows;
});
for (const r of out) console.log(`M${r.m}R${r.r} ${r.reason} planted=${r.planted}/${r.site} :: ${r.bots}`);
await browser.close();
