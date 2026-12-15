import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const exe = path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome');
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 500)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.waitForTimeout(1000);
const res = await page.evaluate(async () => {
  const r = __cs.renderer, g = __cs.game;
  __cs.startNoLock(); __cs.skipBuy();
  // warmup
  await new Promise(res => setTimeout(res, 1500));
  // instrument
  let renderMs = 0, renderN = 0, updateMs = 0, updateN = 0, rafDt = 0, rafN = 0;
  const origRender = r.render.bind(r), origUpdate = g.update.bind(g);
  r.render = (...a) => { const t0 = performance.now(); const out = origRender(...a); renderMs += performance.now() - t0; renderN++; return out; };
  g.update = (...a) => { const t0 = performance.now(); const out = origUpdate(...a); updateMs += performance.now() - t0; updateN++; return out; };
  const t0 = performance.now(); let last = t0;
  await new Promise(res => { function f(ts) { rafDt += ts - last; last = ts; rafN++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
  const wall = performance.now() - t0;
  const out = { fps: +(1000 / (rafDt / rafN)).toFixed(1), frameMs: +(rafDt / rafN).toFixed(1), renderMsPerCall: +(renderMs / Math.max(1, renderN)).toFixed(1), renderN, updateMsPerCall: +(updateMs / Math.max(1, updateN)).toFixed(2), updateN, pixelRatio: r.getPixelRatio(), size: [r.domElement.width, r.domElement.height], calls: r.info.render.calls, tris: r.info.render.triangles };
  return out;
});
console.log(JSON.stringify(res, null, 1));
// now test lowering pixel ratio drastically & disabling shadows via JS (requires materials update)
const res2 = await page.evaluate(async () => {
  const r = __cs.renderer; r.setPixelRatio(0.5); r.setSize(innerWidth, innerHeight);
  await new Promise(res => setTimeout(res, 500));
  const t0 = performance.now(); let n = 0, last = t0, dt = 0;
  await new Promise(res => { function f(ts) { dt += ts - last; last = ts; n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
  return { pr: r.getPixelRatio(), size: [r.domElement.width, r.domElement.height], fps: +(1000 / (dt / n)).toFixed(1) };
});
console.log('pr0.5', JSON.stringify(res2));
await browser.close();
