import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,900)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => __cs.startNoLock());
const out = await page.evaluate(() => {
  const g = __cs.game; g.hud = null; const step = 1/45; const rows = []; const origStart = g.startRound.bind(g); let plan = '';
  g.startRound = (...a) => { const r = origStart(...a); plan = ''; return r; };
  for (let m = 0; m < 24; m++) {
    g.startMatch(); let t = 0, gotPlan = false;
    while (g.phase !== 'matchEnd' && t < 2500) {
      if (g.phase === 'buy' && !gotPlan) { plan = g.bots.filter(b => b.team === 'blue').map(b => b.ai.attackSite + (b.ai.isPlanter ? '*' : '')).join(''); gotPlan = true; }
      if (g.phase === 'live' && g.roundNumber === 5) { /* sides swapped; skip rest */ break; }
      g.update(step); t += step;
      if (g.phase === 'roundEnd' && g.roundEndTimer < 4.25) {
        const s = g.roundEndInfo;
        rows.push({ plan, reason: s.reason, planted: g.bomb.planted, site: g.bomb.site, blueAlive: g.aliveCount('blue'), redAlive: g.aliveCount('red') });
        gotPlan = false; g.skipRoundEnd();
      }
    }
  }
  return rows;
});
const agg = {};
for (const r of out) { const k = r.plan; agg[k] ||= { n: 0, plantA: 0, plantB: 0, none: 0, blueWin: 0 }; agg[k].n++; if (r.planted) agg[k]['plant'+r.site]++; else agg[k].none++; if (r.reason==='defuse'||r.reason==='time') {} if (['elimination','explosion'].includes(r.reason) && r.site ? r.site==='A' : false) {} }
console.log(agg);
console.log('total rounds', out.length, 'outcomes', out.reduce((a,r)=>{const k=r.planted?r.site+':'+r.reason:r.reason; a[k]=(a[k]||0)+1; return a;},{}));
console.log('table', JSON.stringify(agg));
await browser.close();
