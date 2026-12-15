import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const exe = path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome');
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
const measure = async (label, fn) => {
  if (fn) await page.evaluate(fn);
  await page.waitForTimeout(400);
  const r = await page.evaluate(async () => {
    const t0 = performance.now(); let n = 0, start = 0, gaps = [];
    await new Promise(res => { function f(ts) { if (n > 0) gaps.push(ts - start); start = ts; n++; if (performance.now() - t0 < 2500) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
    gaps.sort((a,b)=>a-b);
    return { fps: +(n / ((performance.now() - t0) / 1000)).toFixed(1), med: +gaps[Math.floor(gaps.length/2)].toFixed(1) };
  });
  console.log(label, JSON.stringify(r));
};
await page.evaluate(() => { __cs.startNoLock(); __cs.skipBuy(); });
await measure('live default');
await measure('all pointlights hidden', () => { __cs.camera.parent.traverse(o => { if (o.isPointLight) o.visible = false; }); });
await measure('+ shadows disabled', () => { const r = __cs.renderer; r.shadowMap.enabled = false; __cs.camera.parent.traverse(o => { if (o.isMesh && o.material && !o.isPoints && !o.isSprite) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); } }); });
await measure('+ antialias irrelevant; sky hidden', () => { __cs.world.sky.visible = false; });
await measure('+ dust hidden', () => { __cs.camera.parent.traverse(o => { if (o.isPoints) o.visible = false; }); });
await measure('pixelratio 0.5', () => { const r = __cs.renderer; r.setPixelRatio(0.5); r.setSize(innerWidth, innerHeight); });
await browser.close();
