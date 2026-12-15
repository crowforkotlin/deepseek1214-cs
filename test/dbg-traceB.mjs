import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,900)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => __cs.startNoLock());
const out = await page.evaluate(() => {
  const g = __cs.game; g.hud = null; const step = 1/45; let trace = null;
  for (let m = 0; m < 8 && !trace; m++) {
    g.startMatch(); let t = 0, gotPlan = false, matchTrace = null, traceOn = false, acc = 0, liveT = 0;
    while (g.phase !== 'matchEnd' && t < 2500) {
      if (g.phase === 'buy' && !gotPlan) {
        const bs = g.bots.filter(b => b.team === 'blue');
        const nB = bs.filter(b => b.ai.attackSite === 'B').length;
        traceOn = (m >= 2 && g.roundNumber >= 2 && nB >= 3);
        matchTrace = [];
        gotPlan = true;
      }
      g.update(step); t += step;
      if (g.phase === 'live' || g.phase === 'planted') {
        liveT += step; acc += step;
        if (traceOn && acc >= 1.0) {
          acc = 0;
          const line = `t=${liveT.toFixed(0)} ${g.phase} bomb=${g.bomb.planted?g.bomb.site:'-'} | ` + g.allAgents.filter(a => a.alive && (a.team === 'red' || (a.team === 'blue' && a.ai && a.ai.attackSite === 'B'))).map(a => `${a.name}@${a.x.toFixed(0)},${a.z.toFixed(0)} hp${Math.round(a.hp)} ${a.ai.state}${a.ai.planting?'/P'+a.ai.plantTimer.toFixed(1):''}${a.ai.isPlanter?'*':''}${a.ai.visibleTargetId?'->'+a.ai.visibleTargetId:''}${a.ai.isBotDefuser?' DEF':''}`).join(' | ');
          matchTrace.push(line);
        }
      }
      if (g.phase === 'roundEnd' && g.roundEndTimer < 4.25) {
        if (traceOn) { matchTrace.push(`END reason=${g.roundEndInfo.reason} planted=${g.bomb.planted}/${g.bomb.site}`); trace = { m, r: g.roundEndInfo.roundNumber, trace: matchTrace.slice(0, 60) }; }
        gotPlan = false; g.skipRoundEnd();
      }
    }
  }
  return trace;
});
if (!out) console.log('no trace'); else { console.log('M', out.m, 'R', out.r); out.trace.forEach(l => console.log(l)); }
await browser.close();
