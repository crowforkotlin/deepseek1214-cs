import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,900)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => __cs.startNoLock());
const out = await page.evaluate(() => {
  const g = __cs.game; g.hud = null; const step = 1/45; let result = null;
  for (let m = 0; m < 6 && !result; m++) {
    g.startMatch(); let t = 0, gotPlan = false, traceOn = false, trace = [], acc = 0, liveT = 0, planStr = '', kills = [];
    const origKill = g.kill.bind(g);
    while (g.phase !== 'matchEnd' && t < 2500 && !result) {
      if (g.phase === 'buy' && !gotPlan) {
        const bs = g.bots.filter(b => b.team === 'blue');
        const nB = bs.filter(b => b.ai.attackSite === 'B').length;
        traceOn = (g.roundNumber >= 2 && nB >= 2 && !(bs.some(b=>b.ai.isPlanter && b.ai.attackSite==='A') && false));
        planStr = bs.map(b => b.name + ':' + b.ai.attackSite + (b.ai.isPlanter ? '*' : '') + '@' + b.ai.plantSpot.x + ',' + b.ai.plantSpot.z).join(' ');
        trace = []; kills = []; gotPlan = true; liveT = 0;
      }
      g.kill = function(v, k, w, h, s) { if (traceOn && (v.ai?.attackSite === 'B' || k?.ai?.attackSite === 'B' || v.team==='red')) kills.push(`[t${liveT.toFixed(0)}] ${k?k.name:'?'}(${k?k.team:'-'}) killed ${v.name}(${v.team}) with ${w?w.short:s} ${h?'HS':''}`); return origKill(v, k, w, h, s); };
      g.update(step); t += step;
      if (g.phase === 'live' || g.phase === 'planted') {
        liveT += step; acc += step;
        if (traceOn && acc >= 1.0) { acc = 0; trace.push(`t=${liveT.toFixed(0)} ${g.phase} ${g.bomb.planted?g.bomb.site:'-'} | ` + g.allAgents.filter(a => a.alive && (a.team === 'red' || (a.team === 'blue' && a.ai && a.ai.attackSite === 'B'))).map(a => `${a.name}@${a.x.toFixed(0)},${a.z.toFixed(0)} hp${Math.round(a.hp)} ${a.ai.state}${a.ai.planting?'/P'+a.ai.plantTimer.toFixed(1):''}${a.ai.isPlanter?'*':''}${a.ai.visibleTargetId?'->'+a.ai.visibleTargetId:''}`).join(' | ')); }
      }
      if (g.phase === 'roundEnd' && g.roundEndTimer < 4.25) {
        if (traceOn && g.roundEndInfo.reason !== 'time') {
          const plantedB = g.bomb.planted && g.bomb.site === 'B';
          const planHasA = g.bots.filter(b => b.team === 'blue').some(b => b.ai.attackSite === 'A');
          if (!plantedB && planHasA) result = { m, r: g.roundEndInfo.roundNumber, planStr, reason: g.roundEndInfo.reason, plantedSite: g.bomb.site, kills, trace: trace.slice(0, 45) };
        }
        gotPlan = false; g.skipRoundEnd();
      }
    }
    g.kill = origKill;
  }
  return result;
});
if (!out) console.log('no failure trace found'); else { console.log('M', out.m, 'R', out.r, 'plan:', out.planStr, 'reason', out.reason, 'planted', out.plantedSite); console.log(out.kills.join('\n')); out.trace.forEach(l => console.log(l)); }
await browser.close();
