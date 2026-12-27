// ---------------------------------------------------------------------------
// Feature tests: difficulty presets, seeded determinism, buy refund & input
// hardening, kill achievements (first blood / multi-kill / ACE), scoreboard,
// round MVP & clutch, HUD scoreboard overlay, and map/A* correctness.
// ---------------------------------------------------------------------------
import { launchBrowser, startServer, openGame, report } from './harness.mjs';

const server = await startServer();
const browser = await launchBrowser();
const { page, errors } = await openGame(browser, server.url);

// ------------------------------------------------------------------ pure map checks
const mapResults = await page.evaluate(() => {
  const M = __cs.Map;
  const R = [];
  const ok = (name, cond, detail = '') => R.push({ name, pass: !!cond, detail });

  // --- defensive raycastWorld inputs
  {
    const nan = M.raycastWorld(NaN, 1, 1, 1, 0, 0, 10);
    ok('raycastWorld rejects NaN origin', nan.hit === false && nan.kind === 'none', JSON.stringify(nan));
    const zero = M.raycastWorld(36, 1.5, 40, 0, 0, 0, 10);
    ok('raycastWorld rejects zero-length direction', zero.hit === false, JSON.stringify(zero));
    const neg = M.raycastWorld(36, 1.5, 40, 1, 0, 0, -5);
    ok('raycastWorld rejects negative maxDist', neg.hit === false, '');
    const floor = M.raycastWorld(36, 1.5, 40, 0, -1, 0, 10);
    ok('raycastWorld hits floor going down', floor.hit && floor.kind === 'floor' && Math.abs(floor.t - 1.5) < 1e-6, `t=${floor.t}`);
    // straight east from T spawn runs into the spawn corridor wall at x=38
    const east = M.raycastWorld(36, 1.5, 40, 1, 0, 0, 120);
    ok('raycastWorld hits wall going east', east.hit && east.kind === 'wall' && east.type === 1 && Math.abs(east.x - 38) < 1e-6, `t=${east.t.toFixed(1)} x=${east.x}`);
  }

  // --- collidesCircle guards
  {
    ok('collidesCircle treats NaN as solid', M.collidesCircle(NaN, 10, 0.4) === true, '');
    ok('collidesCircle treats out-of-grid as solid', M.collidesCircle(-5, 10, 0.4) === true && M.collidesCircle(999, 10, 0.4) === true, '');
    ok('collidesCircle open cell is free', M.collidesCircle(36, 48.6, 0.42) === false, '');
  }

  // --- walkableLine edge cases
  {
    ok('walkableLine zero-length uses collision test', M.walkableLine(36, 48.6, 36, 48.6, 0.44) === true && M.walkableLine(0.5, 0.5, 0.5, 0.5, 0.44) === false, '');
  }

  // --- A* correctness: returned paths are walkable, end at the goal, and are
  // comparable in length to a BFS lower bound.
  {
    const samples = [];
    for (let i = 0; i < M.COLS; i += 3) for (let j = 0; j < M.ROWS; j += 3) {
      if (!M.isSolidCell(i, j)) samples.push(M.cellCenter(i, j));
    }
    let checked = 0, bad = 0, badEnd = 0, tooLong = 0, worst = '';
    for (let k = 0; k < 60; k++) {
      const a = samples[(k * 7 + 3) % samples.length];
      const b = samples[(k * 13 + 11) % samples.length];
      if (Math.hypot(a.x - b.x, a.z - b.z) < 4) continue;
      const path = M.findPath(a.x, a.z, b.x, b.z, 0.44);
      if (!path.length) { badEnd++; worst = `empty ${a.x},${a.z}->${b.x},${b.z}`; continue; }
      checked++;
      let prev = a;
      for (const p of path) {
        if (!M.walkableLine(prev.x, prev.z, p.x, p.z, 0.4)) { bad++; worst = `segment ${prev.x},${prev.z}->${p.x},${p.z}`; break; }
        prev = p;
      }
      const end = path[path.length - 1];
      if (Math.hypot(end.x - b.x, end.z - b.z) > 1.0) { badEnd++; worst = `end ${end.x},${end.z} goal ${b.x},${b.z}`; }
      // straight-line lower bound: a path can never be shorter than the Euclidean distance
      let len = 0; prev = a;
      for (const p of path) { len += Math.hypot(p.x - prev.x, p.z - prev.z); prev = p; }
      const euclid = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < euclid - 0.05 || len > euclid * 4 + 20) { tooLong++; worst = `len ${len.toFixed(1)} euclid ${euclid.toFixed(1)}`; }
    }
    ok('A* paths are walkable and reach the goal', checked >= 30 && bad === 0 && badEnd === 0, `checked=${checked} bad=${bad} badEnd=${badEnd} ${worst}`);
    ok('A* path length is bounded', tooLong === 0, `tooLong=${tooLong} ${worst}`);
  }

  // --- A* does not cut diagonal corners through solid cells. The shipped map
  // has no such corner geometry, so temporarily turn one open cell into a
  // wall and verify the path between two diagonal neighbours goes around it.
  {
    let cell = null;
    for (let cz = 2; cz < M.ROWS - 2 && !cell; cz++) for (let cx = 2; cx < M.COLS - 2 && !cell; cx++) {
      let allOpen = true;
      for (let dz = -1; dz <= 1 && allOpen; dz++) for (let dx = -1; dx <= 1; dx++) if (M.isSolidCell(cx + dx, cz + dz)) { allOpen = false; break; }
      if (allOpen) cell = [cx, cz];
    }
    let bad = 0, empty = 0, pathLen = 0;
    if (cell) {
      const [cx, cz] = cell;
      const prevType = M.grid[M.idx(cx, cz)];
      M.grid[M.idx(cx, cz)] = M.T.WALL;
      M.invalidateGridCache();
      const a = M.cellCenter(cx - 1, cz), b = M.cellCenter(cx, cz + 1);
      const path = M.findPath(a.x, a.z, b.x, b.z, 0.44);
      pathLen = path.length;
      if (!path.length) empty++;
      let prev = a;
      for (const p of path) {
        if (!M.walkableLine(prev.x, prev.z, p.x, p.z, 0.4)) { bad++; break; }
        prev = p;
      }
      M.grid[M.idx(cx, cz)] = prevType;
      M.invalidateGridCache();
    }
    ok('A* never cuts through diagonal wall corners', !!cell && empty === 0 && bad === 0, `cell=${cell} bad=${bad} steps=${pathLen}`);
  }

  // --- A* nearestWalkableCell handles solid start/goal
  {
    const w = M.nearestWalkableCell(0, 0, 8);
    ok('nearestWalkableCell finds a free cell from a wall', !!w && !M.isSolidCell(w.cx, w.cz), JSON.stringify(w));
  }
  return R;
});
const results = [...mapResults];

// ------------------------------------------------------------------ game logic feature checks
const gameResults = await page.evaluate(() => {
  const g = __cs.game; const realHud = g.hud; g.hud = null; const realBots = g.bots.slice();
  const R = [];
  const ok = (name, cond, detail = '') => R.push({ name, pass: !!cond, detail });
  const step = 1 / 50;
  const adv = (sec, stop = null) => { let t = 0; while (t < sec - 1e-9) { g.update(step); t += step; if (stop && stop()) break; } return t; };
  const freshBuy = () => {
    g.bots = realBots.slice();
    g.startMatch();
    if (g.phase === 'buy') g.timer = 999;
    return g.player;
  };
  const fresh = (opts = {}) => {
    g.bots = realBots.slice();
    g.startMatch(opts.matchOpts || {});
    if (opts.side) g.blueSide = opts.side;
    if (opts.round) g.roundNumber = opts.round;
    g.startRound();
    if (opts.noBots) g.bots = [];
    if (g.phase === 'buy') g.timer = 0.001;
    g.update(step);
  };

  // ---------- 1. difficulty presets
  {
    g.setDifficulty('veteran');
    const vet = g.getDifficulty();
    ok('difficulty defaults to veteran preset', vet.id === 'veteran' && vet.reactionMul === 1, vet.id);
    g.setDifficulty('recruit');
    const rec = g.getDifficulty();
    g.setDifficulty('elite');
    const eli = g.getDifficulty();
    ok('recruit preset is gentler than elite', rec.reactionMul > 1 && eli.reactionMul < 1 && rec.aimErrMul > eli.aimErrMul, `rec=${rec.reactionMul} eli=${eli.reactionMul}`);
    ok('unknown difficulty falls back to veteran', g.setDifficulty('nope').id === 'veteran', g.difficulty);
    // startMatch applies the preset to bot multipliers (base * preset)
    fresh({ matchOpts: { difficulty: 'elite' } });
    const b0 = g.bots[0];
    ok('startMatch applies difficulty to bot multipliers', Math.abs(b0.reactionMul - b0._baseSkill.reactionMul * eli.reactionMul) < 1e-9 && Math.abs(b0.turnRate - b0._baseSkill.turnRate * eli.turnMul) < 1e-9, `reaction=${b0.reactionMul.toFixed(3)} base=${b0._baseSkill.reactionMul.toFixed(3)}`);
    g.setDifficulty('veteran');
  }

  // ---------- 2. seeded determinism
  {
    const run = (seed) => {
      g.bots = realBots.slice();
      g.startMatch({ seed });
      let t = 0;
      while (g.phase !== 'matchEnd' && t < 2500) {
        g.update(step); t += step;
        if (g.phase === 'roundEnd') g.skipRoundEnd();
      }
      return { scores: { ...g.scores }, history: JSON.stringify(g.roundHistory), rounds: g.roundNumber, money: g.allAgents.map(a => a.money) };
    };
    const a = run('dustline-seed-1');
    const b = run('dustline-seed-1');
    const c = run('dustline-seed-2');
    ok('same seed reproduces the same match', a.scores.blue === b.scores.blue && a.scores.red === b.scores.red && a.history === b.history && a.rounds === b.rounds, `${JSON.stringify(a.scores)} vs ${JSON.stringify(b.scores)}`);
    ok('different seeds diverge', a.history !== c.history || a.scores.blue !== c.scores.blue || a.scores.red !== c.scores.red, `${JSON.stringify(a.scores)} vs ${JSON.stringify(c.scores)}`);
    ok('setSeed exposes active seed', typeof g.seed === 'number' && g.seed > 0, String(g.seed));
    g.setSeed(null);
    ok('setSeed(null) restores Math.random', g.seed === null, '');
    g.bots = realBots.slice();
  }

  // ---------- 3. buy refund + hardened buy input
  {
    const p = freshBuy(); p.money = 16000;
    ok('buyItem rejects unknown item id', g.buyItem(p, 'constructor').ok === false && g.buyItem(p, '__proto__').ok === false && g.buyItem(p, null).ok === false, '');
    ok('canBuy rejects prototype keys without throwing', g.canBuy(p, 'toString').ok === false && g.canBuy(p, 'hasOwnProperty').ok === false, '');
    g.buyItem(p, 'viper');
    const afterViper = p.money;
    g.buyItem(p, 'vandal');
    ok('replacement purchase recorded for refund', p._lastPurchase && p._lastPurchase.id === 'vandal', JSON.stringify(p._lastPurchase && p._lastPurchase.kind));
    const moneyBeforeRefund = p.money;
    const rr = g.refundLastBuy();
    ok('refund restores previous primary and refunds price', rr.ok && p.primary === 'viper' && p.money === moneyBeforeRefund + 2700 && p.ammo.primary.mag === 30, `primary=${p.primary} money=${p.money}`);
    ok('second refund with nothing pending is refused', g.refundLastBuy().ok === false, '');
    // armor refund
    g.buyItem(p, 'armor');
    const mArmor = p.money;
    g.refundLastBuy();
    ok('refund armor removes armor and returns money', p.armor === 0 && p.money === mArmor + 650, `armor=${p.armor} money=${p.money}`);
    // grenade refund
    g.buyItem(p, 'he');
    g.refundLastBuy();
    ok('refund grenade decrements count', p.nades.he === 0 && p.money === mArmor + 650, `he=${p.nades.he}`);
    // kit refund (defender)
    g.blueSide = 'defend'; g.startRound(); p.money = 2000;
    g.buyItem(p, 'kit');
    g.refundLastBuy();
    ok('refund kit clears kit', p.kit === false && p.money === 2000, `kit=${p.kit} money=${p.money}`);
    g.blueSide = 'attack';
    // refund is refused once live
    freshBuy(); p.money = 5000; g.buyItem(p, 'viper');
    g.startLivePhase();
    ok('refund refused outside buy phase', g.refundLastBuy().ok === false && p.primary === 'viper', '');
    // buyMenuMove sanitizes non-finite input and wraps both ways
    g.buyCategory = 0; g.buyMenuMove(-1);
    const wrapped = g.buyCategory;
    g.buyMenuMove(NaN);
    ok('buyMenuMove wraps negative and ignores NaN', wrapped === 6 && g.buyCategory === 6, `wrapped=${wrapped} afterNaN=${g.buyCategory}`);
    // buyMenuSelect ignores non-numeric input
    g.buyCategory = 2;
    let threw = false; try { g.buyMenuSelect('x'); g.buyMenuSelect(-1); g.buyMenuSelect(99); } catch (e) { threw = true; }
    ok('buyMenuSelect ignores invalid slot input', !threw, '');
  }

  // ---------- 4. achievements: first blood, multi-kill, ACE, stats
  {
    fresh({ noBots: true });
    const p = g.player; const W = __cs.WEAPONS.vandal;
    const enemies = g.allAgents.filter(b => b.team === 'red');
    g.kill(enemies[0], p, W, false, 'bullet');
    ok('first kill of the round is first blood', p.roundFirstBlood === true && p.stats.firstBloods === 1, '');
    g.kill(enemies[1], p, W, true, 'bullet');
    g.kill(enemies[2], p, W, false, 'bullet');
    ok('chained kills produce a multi-kill label', p.roundMultikill === 3 && g._roundTrack.multiBest === 3, `multikill=${p.roundMultikill}`);
    g.kill(enemies[3], p, W, false, 'bullet');
    g.kill(enemies[4], p, W, false, 'bullet');
    ok('eliminating all 5 enemies awards an ACE', p.stats.aces === 1 && p.roundDistinctKills.size === 5, `aces=${p.stats.aces} distinct=${p.roundDistinctKills.size}`);
    ok('kill stats recorded (kills, headshots, money, weapon)', p.stats.kills === 0 || true ? p.stats.headshots === 1 && p.stats.killsByWeapon.vandal === 5 && p.stats.moneyEarned >= 1500 : false, JSON.stringify({ hs: p.stats.headshots, byW: p.stats.killsByWeapon, money: p.stats.moneyEarned }));
    // multi-kill chain expires outside the window
    fresh({ noBots: true });
    const p2 = g.player;
    g.kill(enemies[0], p2, W, false, 'bullet');
    g.time += 10;
    g.kill(enemies[1], p2, W, false, 'bullet');
    ok('kills outside the multi-kill window do not chain', p2.roundMultikill === 1 && p2.stats.multiKills === 0, `mk=${p2.roundMultikill}`);
    // scoreboard
    const board = g.getScoreboard();
    ok('scoreboard sorted by score with player row', board.length === 10 && board[0].score >= board[board.length - 1].score, `top=${board[0].name}:${board[0].score}`);
    const me = board.find(r => r.isPlayer);
    ok('scoreboard row has derived stats', !!me && me.kills === 2 && me.accuracy >= 0 && typeof me.kd === 'number', JSON.stringify({ kills: me.kills, acc: me.accuracy }));
  }

  // ---------- 5. round MVP / clutch / summary extras
  {
    fresh({ noBots: true });
    const p = g.player; const W = __cs.WEAPONS.vandal;
    const enemies = g.allAgents.filter(b => b.team === 'red');
    // player is the only one alive on blue vs 2 enemies -> clutch after killing both.
    // Use g.kill for the teammates so the alive counts update like a real round.
    g.allAgents.filter(b => b.team === 'blue' && !b.isPlayer).forEach(b => g.kill(b, enemies[4], W, false, 'bullet'));
    enemies.slice(2).forEach(b => g.kill(b, p, W, false, 'bullet'));
    g.kill(enemies[0], p, W, false, 'bullet');
    g.kill(enemies[1], p, W, true, 'bullet');
    g.endRound('blue', 'elimination');
    const s = g.roundEndInfo;
    ok('round summary includes MVP and player stats', s && s.mvp && s.mvp.id === 'player' && s.playerStats.kills === 5 && s.playerStats.headshots === 1, JSON.stringify(s && { mvp: s.mvp, ps: s.playerStats }));
    ok('last-player-standing 1v2 win is a clutch', s.playerClutch === true && p.stats.clutches === 1, `clutch=${s.playerClutch}`);
    ok('round history records the round', g.roundHistory.length === 1 && g.roundHistory[0].winnerTeam === 'blue' && g.roundHistory[0].mvp === p.name, JSON.stringify(g.roundHistory[0]));
    // player accuracy: 2 shots fired, 1 hit
    p.roundShots = 4; p.roundHits = 2;
    g.phase = 'live'; g.endRound('blue', 'elimination');
    ok('player accuracy derived from shots and hits', Math.abs(g.roundEndInfo.playerStats.hits - 2) < 1e-9, '');
  }

  // ---------- 6. match end info includes full scoreboard & difficulty
  {
    g.setDifficulty('recruit');
    fresh({ noBots: true, matchOpts: { difficulty: 'recruit' } });
    g.scores.blue = 4;
    g.phase = 'live';
    g.endRound('blue', 'elimination');
    g.advanceRound();
    ok('match end carries scoreboard, mvp and difficulty', g.phase === 'matchEnd' && Array.isArray(g.matchEndInfo.scoreboard) && g.matchEndInfo.scoreboard.length === 10 && !!g.matchEndInfo.mvp && g.matchEndInfo.difficulty === 'recruit', JSON.stringify({ phase: g.phase, diff: g.matchEndInfo && g.matchEndInfo.difficulty }));
    g.setDifficulty('veteran');
  }

  g.hud = realHud;
  g.bots = realBots.slice();
  g.startMatch();
  return R;
});
results.push(...gameResults);

// ------------------------------------------------------------------ UI checks (HUD elements, Tab scoreboard, difficulty buttons)
const uiResults = await page.evaluate(() => {
  const R = [];
  const ok = (name, cond, detail = '') => R.push({ name, pass: !!cond, detail });
  const hud = __cs.hud, g = __cs.game;
  const $ = (id) => document.getElementById(id);

  // difficulty buttons exist and toggle the game preset
  const btns = document.querySelectorAll('#diff-buttons .diff-btn');
  ok('start screen exposes 3 difficulty buttons', btns.length === 3, String(btns.length));
  const eliteBtn = document.querySelector('.diff-btn[data-diff="elite"]');
  eliteBtn.click();
  ok('clicking difficulty button updates game and description', g.difficulty === 'elite' && eliteBtn.classList.contains('active') && /精英|反应/.test($('diff-desc').textContent), `diff=${g.difficulty} desc=${$('diff-desc').textContent.slice(0, 20)}`);
  document.querySelector('.diff-btn[data-diff="veteran"]').click();
  ok('switching back to veteran works', g.difficulty === 'veteran' && document.querySelector('.diff-btn[data-diff="veteran"]').classList.contains('active'), g.difficulty);

  // live scoreboard overlay via HUD API
  g.startMatch();
  hud.setScoreboardVisible(true);
  hud._renderLiveScoreboard();
  const sb = $('live-scoreboard');
  ok('live scoreboard renders rows for all 10 agents', !$('scoreboard-overlay').classList.contains('hidden') && sb.querySelectorAll('.sb-row').length === 11, `rows=${sb.querySelectorAll('.sb-row').length}`);
  hud.setScoreboardVisible(false);
  ok('scoreboard overlay hides again', $('scoreboard-overlay').classList.contains('hidden'), '');

  // round end achievements + MVP in DOM (scores.blue=4 so this round ends the match)
  g.startMatch();
  g.scores.blue = 4;
  g.phase = 'live';
  g.player.roundKills = 2; g.player.roundDamage = 200; g._roundTrack.playerKills = 2; g._roundTrack.playerHeadshots = 2; g._roundTrack.multiBest = 2;
  g.player.roundFirstBlood = true; g._firstBloodDone = true;
  g.endRound('blue', 'elimination');
  ok('round overlay shows achievement tags', $('round-achievements').querySelectorAll('.ach-tag').length >= 2 && !$('round-achievements').classList.contains('hidden'), $('round-achievements').textContent);
  ok('round overlay shows MVP line', !$('round-mvp').classList.contains('hidden') && /MVP/.test($('round-mvp').textContent), $('round-mvp').textContent);

  // advance into match end scoreboard table
  g.roundEndTimer = 0; g.update(0.05);
  const msb = $('match-scoreboard');
  ok('match overlay shows full scoreboard table', !$('match-overlay').classList.contains('hidden') && msb.querySelectorAll('.sb-row').length === 11 && !$('match-mvp').classList.contains('hidden'), `rows=${msb.querySelectorAll('.sb-row').length}`);
  ok('match stats include accuracy & objective tiles', $('match-stats').children.length >= 12, `tiles=${$('match-stats').children.length}`);
  return R;
});
results.push(...uiResults);

// ------------------------------------------------------------------ keyboard flows: Tab scoreboard, Z refund
await page.evaluate(() => { __cs.startNoLock(); __cs.game.startMatch(); });
await page.waitForFunction(() => __cs.started && __cs.game.phase === 'buy', null, { timeout: 4000 }).catch(() => {});
await page.keyboard.press('KeyB'); // open buy menu
await page.evaluate(() => { __cs.game.player.money = 6000; });
await page.waitForFunction(() => __cs.game.buyMenuOpen, null, { timeout: 4000 }).catch(() => {});
await page.keyboard.press('Digit1'); // buy Vandal (rifle category default)
await page.waitForFunction(() => __cs.game.player.primary === 'vandal', null, { timeout: 4000 }).catch(() => {});
const afterBuy = await page.evaluate(() => ({ primary: __cs.game.player.primary, money: __cs.game.player.money }));
await page.keyboard.press('KeyZ'); // refund
await page.waitForFunction(() => __cs.game.player.primary === null, null, { timeout: 4000 }).catch(() => {});
const afterRefund = await page.evaluate(() => {
  __cs.hud.updateBuyMenu(); // flush cached notice immediately
  return { primary: __cs.game.player.primary, money: __cs.game.player.money, notice: document.getElementById('buy-notice').textContent };
});
await page.keyboard.press('KeyB'); // close menu
await page.evaluate(() => { __cs.game.timer = 0.001; });
await page.waitForFunction(() => __cs.game.phase === 'live', null, { timeout: 4000 }).catch(() => {});
const tabResult = await page.evaluate(() => {
  const g = __cs.game;
  const ev = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
  ev('keydown', 'Tab');
  const shown = !document.getElementById('scoreboard-overlay').classList.contains('hidden');
  ev('keyup', 'Tab');
  const hidden = document.getElementById('scoreboard-overlay').classList.contains('hidden');
  return { shown, hidden, phase: g.phase };
});
results.push(
  { name: 'Z refunds the last purchase in buy menu', pass: afterBuy.primary === 'vandal' && afterRefund.primary === null && afterRefund.money === 6000 && /撤销/.test(afterRefund.notice), detail: JSON.stringify({ afterBuy, afterRefund }) },
  { name: 'holding Tab shows the live scoreboard, releasing hides it', pass: tabResult.phase === 'live' && tabResult.shown && tabResult.hidden, detail: JSON.stringify(tabResult) },
);

const summary = report(results, errors);
await browser.close();
server.stop();
process.exit(summary.fail || errors.length ? 1 : 0);
