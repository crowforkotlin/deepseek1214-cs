import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,900)));
page.on('console', m => { if (m.type()==='error' && !m.text().includes('404')) console.log('[err]', m.text().slice(0,300)); });
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => {
  __cs.startNoLock();
  const h = __cs.hud, g = __cs.game;
  window.__log = [];
  const push = (type, d={}) => window.__log.push({ t: +g.time.toFixed(1), round: g.roundNumber, type, ...d });
  const origRoundEnd = h.onRoundEnd.bind(h);
  h.onRoundEnd = (s) => { push('roundEnd', { winner: s.winnerTeam, reason: s.reason, reasonTitle: s.reasonTitle, score: [s.scoreBlue, s.scoreRed], playerWon: s.playerWon, side: s.playerSide, lines: s.lines, totalIncome: s.totalIncome, money: g.player.money }); return origRoundEnd(s); };
  const origPlant = h.onBombPlanted.bind(h);
  h.onBombPlanted = (site, agent) => { push('plant', { site, by: agent.name, team: agent.team, kit: agent.kit }); return origPlant(site, agent); };
  const origMatch = h.onMatchEnd.bind(h);
  h.onMatchEnd = (info) => { push('matchEnd', info); return origMatch(info); };
  const origKill = h.onKill.bind(h);
  let kc = 0;
  h.onKill = (e) => { kc++; return origKill(e); };
  window.__runMatch = (maxT=2500) => {
    const step = 1/45; let t = 0; let guard = 0;
    const botStats = {};
    while (t < maxT && g.phase !== 'matchEnd' && guard < 200000) {
      g.update(step); t += step; guard++;
      if (g.phase === 'roundEnd' && g.roundEndTimer < 4.25) g.skipRoundEnd();
    }
    return { phase: g.phase, simSeconds: +t.toFixed(1), scores: g.scores, round: g.roundNumber, time: g.time, blueSide: g.blueSide };
  };
});
await page.evaluate(() => { window.__res = window.__runMatch(3000); });
const res = await page.evaluate(() => window.__res);
console.log('RESULT', JSON.stringify(res));
const log = await page.evaluate(() => window.__log);
for (const e of log) {
  if (e.type === 'plant') console.log(`[R${e.round} t${e.t}] PLANT ${e.site} by ${e.by} (${e.team})`);
  else if (e.type === 'roundEnd') console.log(`[R${e.round} t${e.t}] ROUND END winner=${e.winner} reason=${e.reason} (${e.reasonTitle}) score=${e.score} playerSide=${e.side} playerWon=${e.playerWon} lines=${e.lines.map(l=>l.label+':'+l.amount).join(', ')} money=${e.money}`);
  else if (e.type === 'matchEnd') console.log(`MATCH END`, JSON.stringify(e));
}
// defense/attack buys snapshot
console.log('final', await page.evaluate(() => { const g=__cs.game; return { phase:g.phase, scores:g.scores, round:g.roundNumber, blueSide:g.blueSide, money: g.allAgents.map(a=>[a.name,a.team,a.money,a.kills,a.deaths]) }; }));
await page.screenshot({ path: 'test/s-match-end.png' });
await browser.close();
