import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
const errors = [];
page.on('pageerror', e => { errors.push(String(e)); console.log('[pageerror]', String(e).slice(0, 700)); });
page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) console.log('[console.error]', m.text().slice(0, 300)); });
const results = [];
const ok = (name, cond, detail = '') => { results.push({ name, pass: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  [' + detail + ']' : ''}`); };
const wait = (ms) => page.waitForTimeout(ms);
const frames = async (n = 2) => { await page.evaluate((n) => new Promise(res => { let k = 0; const f = () => { if (++k >= n) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }), n); };

await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.addStyleTag({ content: '*{animation-duration:0.001s !important; animation-delay:0s !important; transition:none !important;}' });
await wait(400);
ok('start overlay visible at load', await page.isVisible('#start-overlay'));
ok('HUD hidden at load', await page.evaluate(() => document.getElementById('hud').classList.contains('hidden')));

// 1. click start button (real user flow)
await page.click('#btn-start');
await wait(500);
let st = await page.evaluate(() => ({ ...__cs.state(), locked: __cs.pointerLocked, overlayHidden: document.getElementById('start-overlay').classList.contains('hidden'), hudHidden: document.getElementById('hud').classList.contains('hidden') }));
ok('clicking start enters buy phase', st.phase === 'buy' && st.round === 1 && st.started, `phase=${st.phase} locked=${st.locked}`);
ok('HUD shown, start overlay hidden', st.overlayHidden && !st.hudHidden);

// 2. buy menu via keyboard
await page.keyboard.press('KeyB');
await frames(2);
ok('B opens buy menu', await page.evaluate(() => __cs.game.buyMenuOpen && !document.getElementById('buy-menu').classList.contains('hidden')));
let cat = await page.evaluate(() => document.querySelector('.buy-tab.active') ? document.querySelector('.buy-tab.active').textContent : '');
ok('default buy category is rifles', /步枪/.test(cat), cat);
await page.keyboard.press('KeyE'); await page.keyboard.press('KeyE'); await page.keyboard.press('KeyE');
await frames(1);
cat = await page.evaluate(() => document.querySelector('.buy-tab.active').textContent);
ok('E cycles buy category to gear', /护甲/.test(cat), cat);
await page.keyboard.press('Digit1'); // armor 650
await frames(2);
st = await page.evaluate(() => ({ ...__cs.state(), notice: document.getElementById('buy-notice').textContent, noticeHidden: document.getElementById('buy-notice').classList.contains('hidden'), moneyText: document.getElementById('buy-money').textContent, status: document.querySelector('.buy-item .buy-status').textContent }));
ok('Digit1 buys armor through menu', st.armor === 100 && st.money === 150, `armor=${st.armor} money=${st.money}`);
ok('buy menu reflects purchase', st.moneyText === '$150' && /已拥有/.test(st.status) && /已购买/.test(st.notice), `${st.moneyText} / ${st.status} / ${st.notice}`);
// give money and buy rifle via keyboard
await page.evaluate(() => { __cs.game.player.money = 6000; });
await page.keyboard.press('KeyQ'); await page.keyboard.press('KeyQ'); await page.keyboard.press('KeyQ'); // back to rifles
await frames(1);
await page.keyboard.press('Digit1'); // Vandal 2700
await frames(2);
st = await page.evaluate(() => ({ ...__cs.state(), wname: document.getElementById('weapon-name').textContent, slotActive: document.querySelector('.slot-chip.active') ? document.querySelector('.slot-chip.active').textContent : '' }));
ok('buying rifle equips Vandal', st.primary === 'vandal' && st.money === 3300 && /Vandal/.test(st.wname), `primary=${st.primary} money=${st.money} label=${st.wname}`);
await page.keyboard.press('KeyB');
await frames(2);
ok('B closes buy menu', await page.evaluate(() => !__cs.game.buyMenuOpen && document.getElementById('buy-menu').classList.contains('hidden')));
// slots
await page.keyboard.press('Digit2'); await frames(2);
ok('2 selects pistol', await page.evaluate(() => __cs.game.player.activeSlot === 'pistol' && /P9/.test(document.getElementById('weapon-name').textContent)));
await page.keyboard.press('Digit3'); await frames(2);
ok('3 selects knife', await page.evaluate(() => __cs.game.player.activeSlot === 'knife' && /匕首/.test(document.getElementById('weapon-name').textContent)));
await page.keyboard.press('Digit1'); await frames(2);
ok('1 selects primary', await page.evaluate(() => __cs.game.player.activeSlot === 'primary' && /Vandal/.test(document.getElementById('weapon-name').textContent)));

// 3. buy phase ends -> live
await page.evaluate(() => { __cs.game.timer = 0.02; });
await frames(4);
st = await page.evaluate(() => ({ phase: __cs.game.phase, barrier: __cs.world.barrierGroup.visible }));
ok('buy timer expiry enters live and removes barrier', st.phase === 'live' && st.barrier === false, `phase=${st.phase} barrier=${st.barrier}`);

// 4. movement with real keys
const z0 = await page.evaluate(() => __cs.game.player.z);
await page.keyboard.down('KeyW');
await frames(6);
await page.keyboard.up('KeyW');
const z1 = await page.evaluate(() => __cs.game.player.z);
ok('holding W moves player forward', z1 < z0 - 0.4, `z ${z0.toFixed(2)} -> ${z1.toFixed(2)}`);

// 5. firing with real mouse button
await page.evaluate(() => { const p = __cs.game.player; p.equipTimer = 0; p.fireTimer = 0; p.ammo.primary.mag = 30; });
await page.mouse.down(); await frames(2); await page.mouse.up(); await frames(2);
st = await page.evaluate(() => ({ mag: __cs.game.player.ammo.primary.mag, ammoText: document.getElementById('ammo-mag').textContent, fired: __cs.game.player.roundShots }));
ok('left click fires weapon and HUD ammo updates', st.mag < 30 && st.fired >= 1 && st.ammoText === String(st.mag), `mag=${st.mag} dom=${st.ammoText} shots=${st.fired}`);

// 6. round end overlay via game API then skip via E
await page.evaluate(() => { __cs.game.endRound('blue', 'explosion'); });
await frames(2);
ok('round end overlay visible', await page.evaluate(() => !document.getElementById('round-overlay').classList.contains('hidden') && document.getElementById('round-result-title').textContent === '回合胜利'));
ok('round end shows income breakdown', await page.evaluate(() => document.querySelectorAll('#round-income-list .income-line').length >= 1 && document.getElementById('round-income-total').textContent === '+$3,250'));
await page.evaluate(() => __cs.simulate(1.5));
await page.keyboard.press('KeyE');
await frames(3);
st = await page.evaluate(() => ({ phase: __cs.game.phase, round: __cs.game.roundNumber, overlayHidden: document.getElementById('round-overlay').classList.contains('hidden') }));
ok('E skips round end into next round buy phase', st.phase === 'buy' && st.round === 2 && st.overlayHidden, `phase=${st.phase} round=${st.round}`);

// 7. pause via pointer lock loss
await page.evaluate(() => document.exitPointerLock());
await wait(400); await frames(2);
let pz = await page.evaluate(() => ({ paused: __cs.paused, overlay: !document.getElementById('pause-overlay').classList.contains('hidden') }));
ok('losing pointer lock pauses and shows overlay', pz.paused && pz.overlay, JSON.stringify(pz));
await page.click('#pause-overlay');
await wait(600); await frames(3);
pz = await page.evaluate(() => ({ paused: __cs.paused, overlay: !document.getElementById('pause-overlay').classList.contains('hidden'), locked: __cs.pointerLocked }));
ok('clicking pause overlay resumes', pz.paused === false && pz.overlay === false, JSON.stringify(pz));

// 8. spectate after player death
await page.evaluate(() => {
  const g = __cs.game; g.player.money = 5000;
  g.buyItem(g.player, 'armor'); // ok in buy
  g.timer = 0.02;
});
await frames(4);
await page.evaluate(() => {
  const g = __cs.game; const p = g.player;
  // put player in open A site, let an enemy kill them through game damage pipeline
  p.x = 57; p.z = 16;
  const r0 = g.agentById.r0; r0.x = 57; r0.z = 12; r0.yaw = 0;
  g.damageAgent(p, 500, r0, __cs.WEAPONS.vandal, { source: 'bullet' });
});
await frames(2);
st = await page.evaluate(() => ({ alive: __cs.game.player.alive, phase: __cs.game.phase, specBarBefore: !document.getElementById('spectate-bar').classList.contains('hidden'), target: __cs.game.player.spectateTarget ? __cs.game.player.spectateTarget.name : null }));
ok('player death handled and round continues', st.alive === false && (st.phase === 'live' || st.phase === 'planted'), JSON.stringify(st));
await page.evaluate(() => __cs.simulate(1.3));
await frames(2);
st = await page.evaluate(() => ({ target: __cs.game.player.spectateTarget ? __cs.game.player.spectateTarget.name : null, specBar: !document.getElementById('spectate-bar').classList.contains('hidden'), text: document.getElementById('spectate-bar').textContent, camY: __cs.camera.position.y, px: __cs.game.player.x, pz: __cs.game.player.z }));
ok('spectate camera activates after death', st.target !== null && st.specBar && st.camY > 1.8, JSON.stringify(st));
const firstTarget = st.target;
await page.mouse.down(); await page.mouse.up(); await frames(2);
st = await page.evaluate(() => __cs.game.player.spectateTarget ? __cs.game.player.spectateTarget.name : null);
ok('left click switches spectated teammate', st !== firstTarget, `${firstTarget} -> ${st}`);

// 9. finish round -> next round, and match end via score
await page.evaluate(() => { __cs.game.endRound('red', 'time'); });
await frames(2);
await page.evaluate(() => __cs.simulate(1.5));
await page.keyboard.press('Space');
await frames(3);
st = await page.evaluate(() => ({ phase: __cs.game.phase, round: __cs.game.roundNumber }));
ok('space skips to round 3', st.phase === 'buy' && st.round === 3, JSON.stringify(st));
// simulate 4 rounds to test half-swap & match end UI
await page.evaluate(() => {
  const g = __cs.game;
  for (let i = 0; i < 6 && g.phase !== 'matchEnd'; i++) {
    g.timer = 0.02; g.update(0.05); g.update(0.05);
    g.endRound(g.scores.blue >= g.scores.red ? 'blue' : 'blue', 'explosion');
    g.roundEndTimer = 0.01; g.update(0.05);
    g.roundEndTimer = 0.01; g.update(0.05);
  }
});
await frames(3);
st = await page.evaluate(() => ({ phase: __cs.game.phase, scores: __cs.game.scores, matchOverlay: !document.getElementById('match-overlay').classList.contains('hidden'), title: document.getElementById('match-title').textContent, reason: document.getElementById('match-reason').textContent }));
ok('reaching 5 points shows match overlay', st.phase === 'matchEnd' && st.matchOverlay && st.scores.blue === 5, JSON.stringify(st));
await page.keyboard.press('Enter');
await frames(3);
st = await page.evaluate(() => ({ phase: __cs.game.phase, round: __cs.game.roundNumber, scores: __cs.game.scores, matchOverlay: !document.getElementById('match-overlay').classList.contains('hidden'), money: __cs.game.player.money }));
ok('Enter restarts match cleanly', st.phase === 'buy' && st.round === 1 && st.scores.blue === 0 && st.scores.red === 0 && !st.matchOverlay && st.money === 800, JSON.stringify(st));

// 10. mute toggle M
await page.keyboard.press('KeyM'); await frames(1);
ok('M toggles audio mute', await page.evaluate(() => __cs.game.audio.muted === true));

const fail = results.filter(r => !r.pass).length;
console.log(`\n${results.length - fail} passed, ${fail} failed; pageErrors=${errors.length}`);
await browser.close();
process.exit(fail || errors.length ? 1 : 0);
