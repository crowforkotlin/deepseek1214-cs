import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,900)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => __cs.startNoLock());
const out = await page.evaluate(() => {
  const g = __cs.game; g.hud = null; const step = 1/45;
  for (let m = 0; m < 6; m++) {
    g.startMatch();
    let t = 0;
    while (g.phase !== 'matchEnd' && t < 2500) {
      g.update(step); t += step;
      if (g.phase === 'roundEnd' && g.roundEndTimer < 4.25) {
        const s = g.roundEndInfo;
        if (s.reason === 'time') {
          const side = g.attackingTeam();
          const alive = g.allAgents.filter(a => a.alive).map(a => ({ name: a.name, team: a.team, side: g.sideOf(a.team), x: +a.x.toFixed(1), z: +a.z.toFixed(1), hp: Math.round(a.hp), w: a.primary || a.pistol, st: a.ai && a.ai.state, planter: a.ai && a.ai.isPlanter, attackSite: a.ai && a.ai.attackSite, plantSpot: a.ai && a.ai.plantSpot, goal: a.ai && a.ai.goal, pathIdx: a.ai && a.ai.pathIdx, pathLen: a.ai && a.ai.path ? a.ai.path.length : -1, planting: a.ai && a.ai.planting, plantTimer: a.ai && a.ai.plantTimer, lastSeenT: a.ai && +(g.time - a.ai.lastSeenTime).toFixed(1), visT: a.ai && a.ai.visibleTargetId }));
          return { m, round: s.roundNumber, attackerTeam: side, alive, timerHistory: 'timeout', botAI: g.bots.filter(b=>b.team===side && b.alive).map(b => ({ name: b.name, side: g.sideOf(b.team), attackSite: b.ai.attackSite, isPlanter: b.ai.isPlanter, state: b.ai.state, planting: b.ai.planting, plantTimer: b.ai.plantTimer, plantSpot: b.ai.plantSpot, escortSpot: b.ai.escortSpot, goal: b.ai.goal, pathIdx: b.ai.pathIdx, path: b.ai.path, repathTimer: b.ai.repathTimer, stuckTimer: b.ai.stuckTimer, burstLeft: b.ai.burstLeft, reloading: b.ai.reloading, targetId: b.ai.targetId, lastSeenAge: +(g.time-b.ai.lastSeenTime).toFixed(1) })) };
        }
        g.skipRoundEnd();
      }
    }
  }
  return { none: true };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
