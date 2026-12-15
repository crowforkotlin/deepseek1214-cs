import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 500)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.addStyleTag({ content: '*{animation-duration:0.001s !important; transition:none !important;} .dmg-arc{opacity:1 !important; animation:none !important;} #hitmarker.show span{opacity:1 !important;}' });
const frames = async (n = 2) => { await page.evaluate((n) => new Promise(res => { let k = 0; const f = () => { if (++k >= n) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }), n); };
await page.evaluate(() => __cs.startNoLock());
await frames(2);
await page.evaluate(() => {
  const g = __cs.game, p = g.player, h = __cs.hud;
  g.buyItem(p, 'armor'); g.buyItem(p, 'vandal'); g.buyItem(p, 'he'); g.buyItem(p, 'flash');
  g.timer = 0.001; for (let i = 0; i < 4; i++) g.update(1 / 50);
  __cs.setPaused(true); document.getElementById('pause-overlay').classList.add('hidden');
  p.x = 54; p.z = 16.5; __cs.lookAt(58, 1.3, 11);
  h.bannerTimer = 0; h.el.banner.classList.add('hidden');
  // enter a planted-ish look? keep live
  const fakeEnemy = { killerName: '你', killerTeam: 'blue', victimName: '赤狐', victimTeam: 'red', weaponShort: 'Vandal', headshot: true, playerInvolved: true, playerKill: true, playerDeath: false, reward: 300 };
  h.onKill(fakeEnemy);
  h.onKill({ killerName: '夜枭', killerTeam: 'blue', victimName: '铁砧', victimTeam: 'red', weaponShort: 'Ranger', headshot: false, playerInvolved: false, playerKill: false, playerDeath: false, reward: 0 });
  h.onKill({ killerName: '赤狐', killerTeam: 'red', victimName: '磐石', victimTeam: 'blue', weaponShort: 'Viper', headshot: false, playerInvolved: false, playerKill: false, playerDeath: false, reward: 0 });
  p.hp = 34; p.armor = 52;
  h.onPlayerDamaged(24, 52, 10, 'bullet'); // from front-left
  h.onPlayerDamaged(18, 62, 21, 'bullet'); // from right-behind
  h.onHitmarker(false, false);
  document.querySelectorAll('#hitmarker span').forEach(s => s.style.opacity = '1');
});
await frames(2);
await page.screenshot({ path: 'test/hud-kill-dmg.png' });
await browser.close();
