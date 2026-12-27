import { launchBrowser, startServer, openGame } from './harness.mjs';
const server = await startServer();
const browser = await launchBrowser();
const { page } = await openGame(browser, server.url);
const res = await page.evaluate((matches) => {
  const g = __cs.game; const realHud = g.hud; g.hud = null;
  const stats = { rounds: 0, reasons: {}, plants: 0, plantSites: {A:0,B:0}, halves: 0, matches: 0, errors: [], roundDurations: [], noPlantRounds: [], stuckEvents: 0, botBuys: {rifle:0, smg:0, sniper:0, shotgun:0, deagle:0, pistol:0}, maxRoundTime: 0 };
  const step = 1/45;
  function runMatch(mi) {
    g.startMatch();
    let t = 0, guard = 0, lastPhase = g.phase, roundStart = g.time, plantedThisRound = false, killsThisRound = 0;
    const prevEnd = g.endRound.bind(g);
    // wrap methods per match call via monkey patch once outside would be better; use polling
    const alivePos = new Map();
    let stuckCheck = 0;
    while (g.phase !== 'matchEnd' && t < 2500) {
      g.update(step); t += step; guard++;
      if ((guard & 7) === 0 && (g.phase === 'live' || g.phase === 'planted')) {
        for (const b of g.allAgents) {
          if (!b.alive) continue;
          if (__cs.Map.collidesCircle(b.x, b.z, 0.25)) { stats.wallViolations = (stats.wallViolations || 0) + 1; if (stats.errors.length < 8) stats.errors.push(`in-wall ${b.name} r${g.roundNumber} @${b.x.toFixed(2)},${b.z.toFixed(2)}`); }
          if (!isFinite(b.x) || !isFinite(b.z)) { stats.nan = (stats.nan || 0) + 1; }
        }
      }
      if (g.phase === 'planted' && !plantedThisRound) { plantedThisRound = true; stats.plants++; stats.plantSites[g.bomb.site]++; }
      if (g.phase === 'live' && g.timer < 0.25 && !stats._snap) {
        // snapshot right before time runs out (catches state at the end)
        {
          stats._snap = true;
          stats.snap = { m: mi, r: g.roundNumber, atk: g.bots.filter(b => b.alive && g.sideOf(b.team) === 'attack').map(b => ({ n: b.name, st: b.ai.state, pl: b.ai.isPlanter, x: +b.x.toFixed(1), z: +b.z.toFixed(1), gx: +b.ai.goal.x.toFixed(1), gz: +b.ai.goal.z.toFixed(1), pi: b.ai.pathIdx, plen: b.ai.path.length, ro: b.ai.routeIdx, rlen: b.ai.route.length, vis: b.ai.visibleTargetId, tid: b.ai.targetId, lsa: +(g.time-b.ai.lastSeenTime).toFixed(1), hp: Math.round(b.hp), ret: +b.ai.retreatTimer.toFixed(1), esc: +b.ai.escapeTimer.toFixed(1), blind: +b.ai.blindTimer.toFixed(1), reload: b.ai.reloading, stuck: +b.ai.stuckTimer.toFixed(1), planting: b.ai.planting, defusing: b.ai.defusing, isDef: b.ai.isBotDefuser })) };
        }
      }
      if (g.phase === 'roundEnd' && g.roundEndTimer < 4.25) {
        const s = g.roundEndInfo;
        stats.rounds++; stats.reasons[s.reason] = (stats.reasons[s.reason]||0)+1;
        const dur = g.time - roundStart; stats.roundDurations.push(+dur.toFixed(1)); stats.maxRoundTime = Math.max(stats.maxRoundTime, dur);
        if (!plantedThisRound) { const atkAliveBots = g.bots.filter(b => b.alive && g.sideOf(b.team) === 'attack').length; stats.noPlantRounds.push({ m: mi, r: s.roundNumber, reason: s.reason, dur: +dur.toFixed(1), side: s.playerSide, atkAliveBots, playerAlive: g.player.alive }); if (s.reason === 'time' && atkAliveBots > 0) { stats.botFailTimeouts = (stats.botFailTimeouts||0)+1; (stats.timeoutDetails ||= []).push({ m: mi, r: s.roundNumber, bots: g.bots.filter(b => b.alive && g.sideOf(b.team) === 'attack').map(b => `${b.name} st=${b.ai.state} planter=${b.ai.isPlanter} site=${b.ai.attackSite} @${b.x.toFixed(1)},${b.z.toFixed(1)} hp=${Math.round(b.hp)} goal=${b.ai.goal?b.ai.goal.x.toFixed(0)+','+b.ai.goal.z.toFixed(0):'-'} spot=${b.ai.plantSpot?b.ai.plantSpot.x+','+b.ai.plantSpot.z:'-'} planting=${b.ai.planting}/${b.ai.plantTimer.toFixed(1)} path=${b.ai.pathIdx}/${b.ai.path.length} vis=${b.ai.visibleTargetId} lastSeenAge=${(g.time-b.ai.lastSeenTime).toFixed(1)}`) }); } }
        g.skipRoundEnd();
        // next round will start; reset markers when phase becomes buy
      }
      if (g.phase === 'buy' && lastPhase !== 'buy') {
        roundStart = g.time; plantedThisRound = false; stats._snap = false;
        // log bot buys at end of buy
      }
      if (g.phase === 'live' && lastPhase === 'buy') {
        for (const b of g.bots) { const w = b.primary || b.pistol; const cls = __cs.WEAPONS[w].cls; const key = w==='deagle'?'deagle': (w==='p9'?'pistol':cls); stats.botBuys[key]=(stats.botBuys[key]||0)+1; }
      }
      // stuck check every ~5 sim seconds
      stuckCheck += step;
      if (stuckCheck >= 5) {
        stuckCheck = 0;
        if (g.phase === 'live' || g.phase === 'planted') {
          for (const b of g.bots) {
            if (!b.alive || !b.ai) continue;
            const key = b.id; const prev = alivePos.get(key);
            if (prev && g.time - prev.t > 4 && Math.hypot(b.x - prev.x, b.z - prev.z) < 0.2 && b.ai.state === 'advance' && !b.ai.planting && !b.ai.defusing && !b.ai.visibleTargetId && (g.time - b.ai.lastSeenTime) > 2.5 && b.ai.goal && Math.hypot(b.ai.goal.x-b.x, b.ai.goal.z-b.z) > 2.5) {
              stats.stuckEvents++;
              if (stats.errors.length < 10) stats.errors.push(`stuck? ${b.name} r${g.roundNumber} phase=${g.phase} @${b.x.toFixed(1)},${b.z.toFixed(1)} goal ${b.ai.goal.x.toFixed(1)},${b.ai.goal.z.toFixed(1)} path=${b.ai.pathIdx}/${b.ai.path.length} route=${b.ai.routeIdx}/${b.ai.route.length} side=${b.ai.side} isPlant=${b.ai.isPlanter} defuser=${b.ai.isBotDefuser} inFire=${g.isPointInFire(b.x,b.z)} stuckT=${b.ai.stuckTimer.toFixed(2)} state=${b.ai.state} esc=${b.ai.escapeTimer.toFixed(2)} ret=${b.ai.retreatTimer.toFixed(2)} retPrev=${b.ai.retreatPrevState} vis=${b.ai.visibleTargetId} tgt=${b.ai.targetId} lsa=${(g.time-b.ai.lastSeenTime).toFixed(1)} plant=${b.ai.planting} def=${b.ai.defusing} hp=${Math.round(b.hp)} rel=${b.ai.reloading} blind=${b.ai.blindTimer.toFixed(1)} speed=${b.speed.toFixed(2)} goalD=${b.ai.goal?Math.hypot(b.ai.goal.x-b.x,b.ai.goal.z-b.z).toFixed(1):'-'}`);
              prev.t = g.time; prev.x = b.x; prev.z = b.z;
            } else if (!prev || g.time - prev.t > 4) alivePos.set(key, {x:b.x,z:b.z,t:g.time});
          }
        } else alivePos.clear();
      }
      lastPhase = g.phase;
    }
    stats.matches++;
  }
  for (let m = 0; m < matches; m++) runMatch(m);
  // round durations stats
  const d = stats.roundDurations.slice().sort((a,b)=>a-b);
  stats.medianDuration = d[Math.floor(d.length/2)]; stats.maxDuration = d[d.length-1];
  return stats;
}, 14);
console.log(JSON.stringify({rounds:res.rounds,reasons:res.reasons,plants:res.plants,plantSites:res.plantSites,median:res.medianDuration,max:res.maxDuration,stuck:res.stuckEvents,buys:res.botBuys,noPlant:res.noPlantRounds.length,botFailTimeouts:res.botFailTimeouts||0,wallViolations:res.wallViolations||0,nan:res.nan||0,errs:res.errors.slice(0,6),timeouts:res.timeoutDetails,snap:res.snap}, null, 1));
await browser.close(); server.stop();
