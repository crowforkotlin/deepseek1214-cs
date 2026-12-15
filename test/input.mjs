import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
const errors = [];
page.on('pageerror', e => { errors.push(String(e)); console.log('[pageerror]', String(e).slice(0, 700)); });
const results = [];
const ok = (name, cond, detail = '') => { results.push({ name, pass: !!cond }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  [' + detail + ']' : ''}`); };
const frames = async (n = 2) => { await page.evaluate((n) => new Promise(res => { let k = 0; const f = () => { if (++k >= n) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }), n); };
const sim = async (sec) => page.evaluate((sec) => { const g = __cs.game; const st = 1 / 50; let t = 0; while (t < sec) { g.update(st); t += st; if (g.phase === 'roundEnd' || g.phase === 'matchEnd') break; } }, sec);

await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.addStyleTag({ content: '*{animation-duration:0.001s !important; transition:none !important;}' });
await page.click('#btn-start');
await frames(3);
ok('pointer lock requested on start', await page.evaluate(() => __cs.pointerLocked || __cs.game.player && __cs.started), '');

// Mouse look under pointer lock
const before = await page.evaluate(() => ({ yaw: __cs.game.player.yaw, pitch: __cs.game.player.pitch }));
await page.mouse.move(480, 300);
await page.mouse.move(580, 340, { steps: 4 });
await frames(2);
const after = await page.evaluate(() => ({ yaw: __cs.game.player.yaw, pitch: __cs.game.player.pitch }));
console.log(`mouse look: yaw ${before.yaw.toFixed(3)} -> ${after.yaw.toFixed(3)}, pitch ${before.pitch.toFixed(3)} -> ${after.pitch.toFixed(3)} (locked=${await page.evaluate(() => __cs.pointerLocked)})`);
ok('mouse look updates camera (pointer lock)', Math.abs(after.yaw - before.yaw) + Math.abs(after.pitch - before.pitch) > 0.005, `dyaw=${(after.yaw - before.yaw).toFixed(3)} dpitch=${(after.pitch - before.pitch).toFixed(3)}`);

// Give money + buy via keyboard: navigate to SMG, buy, to grenades, buy all 4
await page.evaluate(() => { __cs.game.player.money = 6000; });
await page.keyboard.press('KeyB');
await frames(1);
// cat starts rifles(2) -> Q to smg(1)
await page.keyboard.press('KeyQ');
await frames(1);
await page.keyboard.press('Digit1'); // viper 1500
await frames(1);
// cat smg(1) -> E x5 to nades(6)? categories: 0 pistol,1 smg,2 rifle,3 sniper,4 shotgun,5 gear,6 nades => E x5
for (let i = 0; i < 5; i++) await page.keyboard.press('KeyE');
await frames(1);
for (let i = 1; i <= 4; i++) { await page.keyboard.press('Digit' + i); await frames(1); }
const inv = await page.evaluate(() => ({ ...__cs.state(), cat: document.querySelector('.buy-tab.active').textContent }));
ok('keyboard-only purchase: viper + all 4 grenades', inv.primary === 'viper' && inv.nades.he === 1 && inv.nades.flash === 1 && inv.nades.smoke === 1 && inv.nades.molotov === 1, `primary=${inv.primary} nades=${JSON.stringify(inv.nades)} money=${inv.money}`);
await page.keyboard.press('KeyB');
await frames(1);
await page.evaluate(() => { __cs.game.timer = 0.02; });
await frames(4);
ok('phase live entered', await page.evaluate(() => __cs.game.phase === 'live'));

// Jump with Space
await page.keyboard.press('Space');
await sim(0.15);
const jumpY = await page.evaluate(() => __cs.game.player.jumpY);
ok('Space jumps', jumpY > 0.05, `jumpY=${jumpY.toFixed(2)}`);
await sim(0.8);

// Real mouse right-click scope with Longbow
await page.evaluate(() => { const g = __cs.game, p = g.player; p.primary = 'longbow'; p.ammo.primary = { mag: 5, reserve: 25 }; g.selectPlayerSlot('primary', null, { force: true }); p.equipTimer = 0; });
await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
await frames(2);
ok('right click toggles sniper scope', await page.evaluate(() => __cs.game.player.scoped === true));
await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
await frames(2);
ok('right click again unscopes', await page.evaluate(() => __cs.game.player.scoped === false));

// Reload with R
await page.evaluate(() => { const p = __cs.game.player; p.ammo.primary.mag = 2; p.equipTimer = 0; p.reloading = false; p.fireTimer = 0; });
await page.keyboard.press('KeyR');
await frames(2);
ok('R starts reload', await page.evaluate(() => __cs.game.player.reloading === true));
await sim(3.2);
ok('reload completes and refills magazine', await page.evaluate(() => { const p = __cs.game.player; return p.reloading === false && p.ammo.primary.mag === 5 && p.ammo.primary.reserve === 22; }), await page.evaluate(() => { const p = __cs.game.player; return `mag=${p.ammo.primary.mag} reserve=${p.ammo.primary.reserve}`; }));

// Select grenade with key 4 and throw with left click
await page.keyboard.press('Digit4'); await frames(2);
ok('digit 4 selects HE grenade', await page.evaluate(() => __cs.game.player.activeSlot === 'grenade' && __cs.game.player.activeNade === 'he'));
await page.evaluate(() => { __cs.game.player.equipTimer = 0; });
const nBefore = await page.evaluate(() => __cs.game.grenades.length);
await page.mouse.down(); await frames(1); await page.mouse.up(); await frames(2);
ok('left click throws grenade and returns to primary', await page.evaluate((n) => { const p = __cs.game.player; return __cs.game.grenades.length === n + 1 && p.nades.he === 0 && p.activeSlot === 'primary'; }, nBefore), await page.evaluate(() => { const p = __cs.game.player; return `slot=${p.activeSlot} nades=${JSON.stringify(p.nades)}`; }));

// Smoke grenade visual check + flash overlay through game
await page.evaluate(() => { const p = __cs.game.player; p.nades.smoke = 1; __cs.game.spawnGrenade(p, 'smoke', { x: p.x, y: 1, z: p.z - 4 }, { x: 0, y: 0, z: 0 }); });
await sim(2.0);
const smokeCheck = await page.evaluate(() => ({ active: __cs.game.activeSmokes.length, visuals: __cs.effects.smokeClouds.length }));
ok('player-thrown smoke creates cloud logic + visuals', smokeCheck.active === 1 && smokeCheck.visuals === 1, JSON.stringify(smokeCheck));
await page.evaluate(() => { const g = __cs.game, p = g.player; p.flashAmount = 1; p.flashTimer = 2.5; p.flashDuration = 2.5; });
await frames(2);
await page.evaluate(() => { __cs.setPaused(true); document.getElementById('pause-overlay').classList.add('hidden'); });
await frames(2);
const flashOp = await page.evaluate(() => parseFloat(document.getElementById('fx-flash').style.opacity));
ok('flashbang whites out screen overlay', flashOp > 0.7, `opacity=${flashOp}`);
await page.evaluate(() => { __cs.setPaused(false); const p = __cs.game.player; p.flashAmount = 0; p.flashTimer = 0; });

// Hold-to-plant with real E keydown (clean state, freeze bots)
await page.evaluate(() => {
  const g = __cs.game; g.bots = []; g.phase = 'live'; g.bomb.planted = false; g.activeFires.length = 0; g.activeSmokes.length = 0;
  const p = g.player; p.alive = true; p.hp = 100; p.x = 57; p.z = 13; p.yaw = 0; p.pitch = 0; p.action = null; p.activeSlot = 'primary'; p.primary = 'vandal'; p.equipTimer = 0;
  g.allAgents.forEach(a => { if (a.team === 'red') { a.alive = true; a.x = 36; a.z = 5; } });
});
await page.keyboard.down('KeyE');
await sim(1.2);
const midPlant = await page.evaluate(() => { const p = __cs.game.player; return { action: p.action && p.action.type, prog: p.action ? p.action.progress : 0, phase: __cs.game.phase }; });
ok('holding E at A site starts planting', midPlant.action === 'plant' && midPlant.prog > 0.8 && midPlant.phase === 'live', JSON.stringify(midPlant));
await sim(2.2);
const planted = await page.evaluate(() => ({ phase: __cs.game.phase, planted: __cs.game.bomb.planted, site: __cs.game.bomb.site, banner: !document.getElementById('bomb-banner').classList.contains('hidden') }));
await page.keyboard.up('KeyE');
ok('holding E to completion plants bomb', planted.phase === 'planted' && planted.planted && planted.site === 'A', JSON.stringify(planted));
await frames(2);
ok('bomb banner visible in DOM', await page.evaluate(() => !document.getElementById('bomb-banner').classList.contains('hidden') && /炸弹已安放/.test(document.getElementById('bomb-text').textContent)));
// bomb countdown display
const bt = await page.evaluate(() => document.getElementById('clock').textContent);
ok('clock switches to bomb countdown', /^0:(3[0-9]|40)$/.test(bt), bt);

// Crouch lowers camera eye height
await page.evaluate(() => { __cs.game.phase = 'live'; __cs.game.bomb.planted = false; });
await page.keyboard.down('KeyC');
await frames(8);
const cro = await page.evaluate(() => ({ eye: __cs.game.player.eyeHeight, crouch: __cs.game.player.crouchHeld }));
await page.keyboard.up('KeyC');
ok('holding C crouches (eye height lowers)', cro.crouch && cro.eye < 1.3, `eye=${cro.eye.toFixed(2)}`);
await frames(8);

const fail = results.filter(r => !r.pass).length;
console.log(`\n${results.length - fail} passed, ${fail} failed; pageErrors=${errors.length}`);
await browser.close();
process.exit(fail || errors.length ? 1 : 0);
