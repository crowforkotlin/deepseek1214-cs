import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const exe = path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome');
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const rafFps = async (label) => {
  const r = await page.evaluate(async () => {
    const t0 = performance.now(); let n = 0, start = 0, gaps = [];
    await new Promise(res => { function f(ts) { if (n > 0) gaps.push(ts - start); start = ts; n++; if (performance.now() - t0 < 2500) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
    gaps.sort((a,b)=>a-b);
    return { fps: +(n / ((performance.now() - t0) / 1000)).toFixed(1), medianGap: +gaps[Math.floor(gaps.length/2)].toFixed(1), p90: +gaps[Math.floor(gaps.length*0.9)].toFixed(1) };
  });
  console.log(label, JSON.stringify(r));
};
await page.goto('data:text/html,<body style="background:#111"><canvas id=c width=1440 height=900></canvas></body>');
await rafFps('blank rAF');
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.waitForTimeout(800);
await rafFps('menu (3D render)');
// override adaptive to not trigger: monkeypatch setPixelRatio before start
await page.evaluate(() => { const r = __cs.renderer; const orig = r.setPixelRatio.bind(r); r.setPixelRatio = (v) => orig(v); __cs.startNoLock(); __cs.skipBuy(); });
await page.waitForTimeout(400);
await rafFps('live pr=1');
// pause -> renders only (no updates)
await page.evaluate(() => { __cs.setPaused(true); document.getElementById('pause-overlay').classList.add('hidden'); });
await rafFps('paused (renders only)');
await page.evaluate(() => { __cs.setPaused(false); });
// hide HUD
await page.evaluate(() => { document.getElementById('hud').style.display = 'none'; });
await rafFps('live HUD hidden');
// hide canvas / skip render? monkeypatch renderer.render to noop
await page.evaluate(() => { window.__origRender = __cs.renderer.render; __cs.renderer.render = () => {}; });
await rafFps('live render disabled');
await browser.close();
