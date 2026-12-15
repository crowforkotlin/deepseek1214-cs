import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,700)));
page.on('console', m => { if (m.type()==='error' && !m.text().includes('404')) console.log('[err]', m.text().slice(0,300)); });
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => {
  window.__log = [];
  __cs.startNoLock();
  const h = __cs.hud, g = __cs.game;
  const push = (type, extra={}) => window.__log.push({ t: +g.time.toFixed(1), round: g.roundNumber, type, ...extra });
  const wrap = (name) => { const orig = h[name].bind(h); h[name] = (...a) => { push(name, { args: a.map(x => typeof x === 'object' ? JSON.parse(JSON.stringify(x, (k,v)=> k==='lines'? v : v)) : x) }); return orig(...a); }; };
  wrap('onBombPlanted'); wrap('onRoundEnd'); wrap('onMatchEnd'); wrap('onKill');
});
const t0 = Date.now();
for (let i = 0; i < 110; i++) {
  const s = await page.evaluate(() => __cs.simulate(1));
  if (i % 10 === 0) console.log(i, s.phase, 'timer', s.timer, 'alive', s.aliveBlue, s.aliveRed, 'bomb', JSON.stringify(s.bomb));
  if (s.phase === 'roundEnd') { console.log('roundEnd at sim', i, JSON.stringify(s.scores)); break; }
}
console.log('sim ms', Date.now() - t0);
const log = await page.evaluate(() => window.__log);
for (const e of log) console.log(JSON.stringify(e).slice(0, 320));
console.log(await page.evaluate(() => __cs.state().bots.map(b => ({ n: b.name, a: b.alive, hp: Math.round(b.hp), $: b.money, w: b.primary, st: b.state }))));
await browser.close();
