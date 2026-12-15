import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const exe = path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome');
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 400)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
const measure = async (label, fn) => {
  if (fn) await page.evaluate(fn);
  await page.waitForTimeout(500);
  const r = await page.evaluate(async () => {
    const t0 = performance.now(); let n = 0, start = 0, gaps = [];
    await new Promise(res => { function f(ts) { if (n > 0) gaps.push(ts - start); start = ts; n++; if (performance.now() - t0 < 2500) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
    gaps.sort((a,b)=>a-b);
    return { fps: +(n / ((performance.now() - t0) / 1000)).toFixed(1), med: +gaps[Math.floor(gaps.length/2)].toFixed(1), pr: +__cs.renderer.getPixelRatio().toFixed(2) };
  });
  console.log(label, JSON.stringify(r));
};
await page.evaluate(() => { const r = __cs.renderer; r.setPixelRatio = () => {}; __cs.startNoLock(); __cs.skipBuy(); });
await measure('live default pr1');
await measure('pointlights hidden', () => { __cs.camera.parent.traverse(o => { if (o.isPointLight) o.visible = false; }); });
await measure('+ HUD hidden', () => { document.getElementById('hud').style.display = 'none'; });
await measure('+ pixelratio .75', () => { const r = __cs.renderer; r.setPixelRatio(0.75); r.setSize(innerWidth, innerHeight); });
await measure('+ shadows off', () => { const r = __cs.renderer; r.shadowMap.enabled = false; __cs.camera.parent.traverse(o => { if (o.isMesh && o.material && !o.isPoints && !o.isSprite) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.isMeshLambertMaterial || m.isMeshStandardMaterial) m.needsUpdate = true; }); } }); });
await measure('+ sky hidden', () => { __cs.world.sky.visible = false; });
await browser.close();
