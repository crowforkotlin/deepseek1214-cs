import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const browser = await chromium.launch({ executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'), headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
const errors = [];
page.on('pageerror', e => { errors.push(String(e)); console.log('[pageerror]', String(e).slice(0, 800)); });
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.evaluate(() => __cs.startNoLock());
const results = await page.evaluate(() => {
  const g = __cs.game; const realHud = g.hud; g.hud = null; const realBots = g.bots.slice();
  const R = [];
  const ok = (name, cond, detail = '') => R.push({ name, pass: !!cond, detail });
  const step = 1 / 50;
  const skipBuy = () => { if (g.phase === 'buy') g.timer = 0.001; };
  const adv = (sec, stop = null, perStep = null) => { let t = 0; while (t < sec - 1e-9) { g.update(step); t += step; if (perStep) perStep(); if (stop && stop()) break; } return t; };
  const fresh = (opts = {}) => {
    g.bots = realBots.slice();
    g.startMatch();
    if (opts.side) g.blueSide = opts.side;
    if (opts.round) g.roundNumber = opts.round;
    g.startRound();
    if (opts.noBots) { g.bots = []; } // freeze AI; agents stay alive so elimination checks behave
    skipBuy();
    g.update(step); // enter live
  };
  g.startMatch(); g.hud = null;

  // A. movement + spawn lock during buy
  {
    g.startMatch();
    const p = g.player;
    p.input.forward = true;
    adv(3);
    const zInBuy = p.z;
    ok('buy-phase spawn lock', zInBuy >= 44.35 && zInBuy <= 44.5, `z=${zInBuy.toFixed(2)}`);
    skipBuy(); g.update(step);
    adv(1.0);
    ok('movement after buy phase', p.z < 42.5, `z=${p.z.toFixed(2)}`);
    // wall collision: run forward into wall for 5s, ensure not inside solid
    p.input.forward = true; p.yaw = 0;
    adv(5);
    const c = __cs.Map.cellOf(p.x, p.z);
    ok('player never ends inside a wall', !__cs.Map.collidesCircle(p.x, p.z, 0.3), `pos ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
    p.input.forward = false;
  }

  // B. buying
  {
    g.startMatch();
    const p = g.player;
    p.money = 16000;
    ok('kit unavailable on attack', g.canBuy(p, 'kit').ok === false && /防守/.test(g.canBuy(p, 'kit').reason || ''), JSON.stringify(g.canBuy(p, 'kit')));
    ok('buy armor', g.buyItem(p, 'armor').ok && p.armor === 100 && p.money === 16000 - 650, `$${p.money}`);
    ok('buy viper', g.buyItem(p, 'viper').ok && p.primary === 'viper' && p.ammo.primary.mag === 30, `ammo ${JSON.stringify(p.ammo.primary)}`);
    ok('buy vandal replaces primary', g.buyItem(p, 'vandal').ok && p.primary === 'vandal' && p.ammo.primary.mag === 30, `primary ${p.primary}`);
    ok('cannot buy same weapon twice', g.buyItem(p, 'vandal').ok === false && g.canBuy(p, 'vandal').owned, '');
    ok('buy ranger', g.buyItem(p, 'ranger').ok && p.primary === 'ranger', '');
    ok('buy longbow', g.buyItem(p, 'longbow').ok && p.primary === 'longbow', '');
    ok('buy breacher', g.buyItem(p, 'breacher').ok && p.primary === 'breacher', '');
    ok('buy deagle', g.buyItem(p, 'deagle').ok && p.pistol === 'deagle' && p.ammo.pistol.mag === 7, '');
    ok('buy grenades', ['he','flash','smoke','molotov'].every(n => g.buyItem(p, n).ok) && p.nades.he === 1 && p.nades.molotov === 1, JSON.stringify(p.nades));
    ok('armor cannot be bought twice', g.buyItem(p, 'armor').ok === false, '');
    // menu functions
    g.buyCategory = 2; g.openBuyMenu();
    g.buyMenuMove(-1); g.buyMenuMove(1);
    ok('buy menu opens via openBuyMenu', g.buyMenuOpen === true, '');
    g.closeBuyMenu();
    // defending kit
    g.blueSide = 'defend'; g.startRound(); p.money = 2000;
    ok('kit available & bought on defend', g.buyItem(p, 'kit').ok && p.kit === true && p.money === 1600, '');
    g.blueSide = 'attack';
  }

  // C. shooting, recoil, armor, wall blocking
  {
    fresh({ noBots: true });
    const p = g.player; const r0 = g.agentById.r0;
    r0.alive = true; r0.hp = 100; r0.armor = 0; r0.x = 57; r0.z = 12;
    p.x = 57; p.z = 16; p.activeSlot = 'pistol'; p.pistol = 'p9'; p.equipTimer = 0; p.fireTimer = 0;
    __cs.lookAt(57, 1.15, 12);
    const feedBefore = g.player.roundKills;
    g.player.lastShotTime = -99;
    g.onFireDown(); g.onFireUp();
    ok('pistol hits enemy', r0.hp < 100 && r0.hp > 0, `hp=${r0.hp}`);
    ok('ammo decreases', p.ammo.pistol.mag === 11, `mag=${p.ammo.pistol.mag}`);
    ok('recoil kicks camera up', p.pitch > -0.117 + 0.005, `pitch=${p.pitch.toFixed(3)}`);
    // armor check via direct damage
    r0.hp = 100; r0.armor = 100;
    g.damageAgent(r0, 36, p, __cs.WEAPONS.vandal, { source: 'bullet' });
    ok('armor absorbs 25%', Math.abs(r0.hp - 73) < 0.01 && Math.abs(r0.armor - 91) < 0.01, `hp=${r0.hp} armor=${r0.armor}`);
    r0.hp = 100; r0.armor = 100;
    g.damageAgent(r0, 36 * 2.5, p, __cs.WEAPONS.vandal, { source: 'bullet', headshot: true });
    ok('headshot ignores armor', r0.hp === 10 && r0.armor === 100, `hp=${r0.hp} armor=${r0.armor}`);
    // kill reward & feed
    r0.hp = 10; r0.armor = 0;
    const moneyBefore = p.money; const killsBefore = p.kills;
    p.equipTimer = 0; p.fireTimer = 0; __cs.lookAt(57, 1.15, 12);
    g.onFireDown(); g.onFireUp();
    ok('kill grants reward and increments kills', !r0.alive && p.kills === killsBefore + 1 && p.money === moneyBefore + 300, `money ${moneyBefore}->${p.money}, kills ${p.kills}`);
    // wall blocks bullets: enemy behind T spawn north wall
    const r1 = g.agentById.r1;
    r1.alive = true; r1.hp = 100; r1.armor = 0; r1.x = 32; r1.z = 41;
    p.x = 32; p.z = 47; p.equipTimer = 0; p.fireTimer = 0; __cs.lookAt(32, 1.15, 41);
    g.onFireDown(); g.onFireUp();
    ok('walls block bullets', r1.hp === 100, `hp=${r1.hp}`);
    // all 7 weapon fire modes execute without error
    let firedAll = true;
    for (const w of ['viper', 'vandal', 'ranger', 'longbow', 'breacher', 'deagle']) {
      p.primary = w; p.ammo.primary = { mag: __cs.WEAPONS[w].mag, reserve: __cs.WEAPONS[w].reserve };
      g.selectPlayerSlot('primary', null, { force: true }); p.equipTimer = 0; p.fireTimer = 0; p.boltTimer = 0;
      g.onFireDown(); g.onFireUp();
      if (!(p.ammo.primary.mag === __cs.WEAPONS[w].mag - 1)) firedAll = false;
    }
    ok('all weapon classes fire', firedAll, '');
    // sniper scope toggle
    p.primary = 'longbow'; p.ammo.primary = { mag: 5, reserve: 25 }; g.selectPlayerSlot('primary', null, { force: true }); p.equipTimer = 0;
    g.togglePlayerScope();
    ok('sniper scope toggles', p.scoped === true, '');
    p.scoped = false;
    // knife
    r1.alive = true; r1.x = 57; r1.z = 15; r1.hp = 100; p.x = 57; p.z = 16; p.yaw = 0; g.selectPlayerSlot('knife', null, { force: true }); p.equipTimer = 0; p.fireTimer = 0;
    g.tryPlayerFire();
    ok('knife damages nearby enemy', r1.hp < 100, `hp=${r1.hp}`);
  }

  // D. plant & defuse
  {
    fresh({ noBots: true });
    const p = g.player;
    p.x = 57; p.z = 13; p.input.use = true;
    adv(3.2, () => g.phase === 'planted');
    ok('player can plant bomb by holding E in A site', g.phase === 'planted' && g.bomb.planted && g.bomb.site === 'A' && g.bomb.planterName === p.name, `phase=${g.phase} site=${g.bomb.site} timer=${g.bomb.timer.toFixed(2)}`);
    ok('bomb timer is 40s at plant', Math.abs(g.bomb.timer - 40) < 0.4, `timer=${g.bomb.timer.toFixed(2)}`);
    // explosion when timer runs out
    g.bots = [];
    adv(41, () => g.phase === 'roundEnd');
    ok('bomb explodes at 0 and attackers win', g.phase === 'roundEnd' && g.roundEndInfo.reason === 'explosion' && g.roundEndInfo.winnerTeam === 'blue', JSON.stringify({ phase: g.phase, reason: g.roundEndInfo && g.roundEndInfo.reason, winner: g.roundEndInfo && g.roundEndInfo.winnerTeam }));

    // defuse without kit (10s)
    fresh({ side: 'defend', noBots: true });
    const p2 = g.player; const r0 = g.agentById.r0;
    r0.x = 15; r0.z = 13; g.plantBomb(r0, 'B');
    ok('plantBomb switches phase', g.phase === 'planted' && g.bomb.site === 'B', '');
    p2.x = 15; p2.z = 14.2; p2.kit = false; p2.input.use = true;
    let tDef = adv(11, () => g.phase === 'roundEnd');
    ok('defuse without kit takes 10s and defenders win', g.phase === 'roundEnd' && g.roundEndInfo.reason === 'defuse' && g.roundEndInfo.winnerTeam === 'blue' && Math.abs(tDef - 10) < 0.15, `t=${tDef.toFixed(2)} reason=${g.roundEndInfo && g.roundEndInfo.reason} winner=${g.roundEndInfo && g.roundEndInfo.winnerTeam}`);
    // defuse with kit (5s)
    fresh({ side: 'defend', noBots: true });
    const p3 = g.player; const r1 = g.agentById.r1;
    r1.x = 15; r1.z = 13; g.plantBomb(r1, 'B');
    p3.x = 15; p3.z = 14.2; p3.kit = true; p3.input.use = true;
    let tKit = adv(7, () => g.phase === 'roundEnd');
    ok('defuse with kit takes 5s', g.phase === 'roundEnd' && g.roundEndInfo.reason === 'defuse' && Math.abs(tKit - 5) < 0.15, `t=${tKit.toFixed(2)}`);
    // releasing E resets defuse progress
    fresh({ side: 'defend', noBots: true });
    const p4 = g.player; const r2 = g.agentById.r2;
    r2.x = 15; r2.z = 13; g.plantBomb(r2, 'B');
    p4.x = 15; p4.z = 14.2; p4.kit = true; p4.input.use = true;
    adv(2.0); const mid = g.bomb.defuseProgress; p4.input.use = false; adv(0.3);
    ok('releasing E cancels and resets defuse', mid > 1.5 && g.bomb.defuseProgress === 0 && g.phase === 'planted', `mid=${mid.toFixed(2)} now=${g.bomb.defuseProgress}`);
  }

  // E. grenades
  {
    // HE
    fresh({ noBots: true });
    const p = g.player; const r0 = g.agentById.r0;
    r0.alive = true; r0.hp = 100; r0.armor = 0; r0.x = 57; r0.z = 14;
    p.x = 57; p.z = 22; p.eyeHeight = 1.62; p.yaw = 0;
    g.spawnGrenade(p, 'he', { x: 57, y: 0.5, z: 14 }, { x: 0, y: 0, z: 0 });
    adv(2.2);
    ok('HE grenade damages enemy in radius', r0.hp < 30 && r0.hp > 0, `hp=${r0.hp.toFixed(1)}`);
    // flash
    fresh({ noBots: true });
    const p2 = g.player; const r1 = g.agentById.r1;
    r1.alive = true; r1.hp = 100; r1.armor = 0; r1.x = 55; r1.z = 9; r1.yaw = Math.PI; // facing south toward grenade
    p2.x = 55; p2.z = 9.2; p2.yaw = Math.PI; // facing south toward grenade at z=12
    r1.ai.state = 'hold'; r1.ai.goal = { x: 55, z: 9 }; r1.ai.holdYaw = Math.PI; r1.ai.firstLive = false;
    g.bots = [];
    g.spawnGrenade(p2, 'flash', { x: 55, y: 0.3, z: 12 }, { x: 0, y: 0, z: 0 });
    adv(1.9);
    ok('player flash blinds enemy facing it', r1.ai.blindTimer > 1.0, `blind=${r1.ai.blindTimer.toFixed(2)}`);
    ok('own flash does not blind thrower/team', p2.flashAmount === 0, `amount=${p2.flashAmount.toFixed(2)}`);
    // red-owned flash blinds the player
    r1.ai.blindTimer = 0; g.clearGrenades();
    g.spawnGrenade(r1, 'flash', { x: 55, y: 0.3, z: 12 }, { x: 0, y: 0, z: 0 });
    adv(1.9);
    ok('enemy flash blinds player facing it', p2.flashAmount > 0.4 && p2.flashTimer > 0.5, `amount=${p2.flashAmount.toFixed(2)} timer=${p2.flashTimer.toFixed(2)}`);
  }

  // E2 smoke & molotov clean
  {
    fresh({ noBots: true });
    const p = g.player; const r0 = g.agentById.r0;
    // reviving only r0 and putting it in bots array for AI; other red bots stay dead; blue bots alive (not in bots array won't act)
    r0.alive = true; r0.hp = 100; r0.armor = 0; r0.x = 55; r0.z = 9; r0.yaw = Math.PI;
    r0.ai.goal = { x: 55, z: 9 }; r0.ai.path = []; r0.ai.pathIdx = 0; r0.ai.state = 'hold'; r0.ai.holdYaw = Math.PI; r0.ai.firstLive = false; r0.ai.scanPhase = 0;
    g.bots = [r0];
    p.x = 55; p.z = 13; // 4m south of enemy, visible line (verify no wall)
    g.activeSmokes.push({ x: 55, z: 11, radius: 3.4, age: 1.0, duration: 14 });
    adv(1.2);
    ok('smoke blocks bot line of sight', r0.ai.visibleTargetId === null, `visible=${r0.ai.visibleTargetId}`);
    g.activeSmokes.length = 0;
    let everSeen = false;
    adv(0.8, null, () => { if (r0.ai.visibleTargetId === 'player') everSeen = true; });
    ok('bot sees target once smoke clears', everSeen, `everSeen=${everSeen} visibleNow=${r0.ai.visibleTargetId}`);
    // molotov
    fresh({ noBots: true });
    const p2 = g.player; const r1 = g.agentById.r1;
    r1.alive = true; r1.hp = 100; r1.armor = 0; r1.x = 57; r1.z = 14; r1.ai.state = 'hold'; r1.ai.goal = { x: 57, z: 14 }; r1.ai.path = []; r1.ai.firstLive = false;
    // freeze r1's AI by not adding to bots array; fire damage still applies through allAgents
    g.bots = [];
    p2.x = 57; p2.z = 24;
    g.spawnGrenade(p2, 'molotov', { x: 57, y: 0.5, z: 14 }, { x: 0, y: 0, z: 0 });
    adv(2.2);
    const hpAfterIgnite = r1.hp;
    adv(2.0);
    ok('molotov creates fire and burns enemy over time', g.activeFires.length >= 0 && hpAfterIgnite < 100 && r1.hp < hpAfterIgnite, `after1=${hpAfterIgnite.toFixed(1)} after2=${r1.hp.toFixed(1)} fires=${g.activeFires.length}`);
    // player throwing a grenade from slot
    fresh({ noBots: true });
    const p3 = g.player;
    p3.nades.he = 1; g.selectPlayerSlot('grenade', 'he', { force: true }); p3.equipTimer = 0;
    const nBefore = g.grenades.length;
    g.onFireDown(); g.onFireUp();
    ok('player throws grenade and returns to gun', g.grenades.length === nBefore + 1 && p3.nades.he === 0 && p3.activeSlot === 'pistol', `slot=${p3.activeSlot} nades=${p3.nades.he}`);
  }

  // F. economy & round flow
  {
    g.startMatch();
    const p = g.player;
    // simulate round win via fake endRound
    skipBuy(); g.update(step);
    const money0 = p.money;
    g.endRound('blue', 'elimination');
    ok('win reward +3250', p.money === Math.min(16000, money0 + 3250) && g.scores.blue === 1, `money=${p.money}`);
    // skip through to next round
    adv(6.5);
    ok('next round starts automatically', g.phase === 'buy' && g.roundNumber === 2 && g.scores.blue === 1, `phase=${g.phase} round=${g.roundNumber}`);
    // lose 3 rounds in a row: check loss bonus ladder
    const incomes = [];
    for (let k = 0; k < 3; k++) {
      g.startRound(); skipBuy(); g.update(step); g.endRound('red', 'elimination'); incomes.push(p.roundIncomeSummary.reduce((s, l) => s + l.amount, 0));
      adv(6.5);
    }
    ok('loss bonus ladder 1400/1900/2400', incomes[0] === 1400 && incomes[1] === 1900 && incomes[2] === 2400, JSON.stringify(incomes));
    // half swap after round 4
    ok('side swaps after round 4', g.blueSide === 'defend' && g.roundNumber === 5, `side=${g.blueSide} round=${g.roundNumber}`);
    // money carried across half
    const moneyCarry = p.money;
    ok('money persists across rounds/half', moneyCarry > 800, `money=${moneyCarry}`);
  }

  g.hud = realHud;
  return R;
});
let pass = 0, fail = 0;
for (const r of results) { if (r.pass) pass++; else { fail++; } console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  [' + r.detail + ']' : ''}`); }
console.log(`\n${pass} passed, ${fail} failed; pageErrors=${errors.length}`);
await browser.close();
process.exit(fail || errors.length ? 1 : 0);
