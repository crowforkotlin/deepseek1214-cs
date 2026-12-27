// ---------------------------------------------------------------------------
// HUD & DOM UI: scoreboard, radar, kill feed, prompts, buy menu, overlays.
// ---------------------------------------------------------------------------
import {
  WEAPONS, GRENADES, GRENADE_ORDER, EQUIPMENT, BUY_CATEGORIES, WEAPON_CLASSES,
  TEAMS, SCORE_TO_WIN, PLANT_TIME, HALF_ROUNDS, fmtMoney, fmtTime, otherSide,
  DEFUSE_RANGE, DIFFICULTY_PRESETS,
} from './config.js';
import * as Map from './map.js';

// Small DOM helper: builds an element with optional class / text content.
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null) n.textContent = String(text);
  return n;
}

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor(game, world) {
    this.game = game; this.world = world;
    this.el = {};
    const ids = [
      'hud', 'start-overlay', 'pause-overlay', 'round-overlay', 'match-overlay', 'buy-menu',
      'blue-side-label', 'red-side-label', 'score-blue', 'score-red', 'blue-pips', 'red-pips',
      'phase-label', 'clock', 'round-label', 'bomb-banner', 'bomb-text', 'bomb-time', 'objective-banner',
      'radar', 'radar-callout', 'radar-side', 'killfeed',
      'hp-num', 'hp-bar', 'armor-num', 'armor-bar', 'money-num', 'kit-indicator',
      'weapon-class', 'weapon-mode', 'weapon-name', 'ammo-mag', 'ammo-reserve', 'ammo-hint', 'slot-list',
      'crosshair', 'hitmarker', 'dmg-indicators', 'use-prompt', 'use-text', 'action-panel', 'action-label',
      'action-pct', 'action-fill', 'action-sub', 'spectate-bar', 'hint-bar', 'banner', 'banner-kicker',
      'banner-title', 'banner-sub', 'fx-hit', 'fx-fire', 'fx-flash', 'scope-overlay', 'fx-vignette',
      'buy-tabs', 'buy-items', 'buy-money', 'buy-timer', 'buy-note', 'buy-notice',
      'round-card', 'round-result-kicker', 'round-result-title', 'round-result-reason',
      'round-score-blue', 'round-score-red', 'round-income-total', 'round-income-list',
      'round-income-note', 'round-countdown',
      'match-title', 'match-reason', 'match-stats', 'btn-restart',
      'round-mvp', 'round-achievements', 'match-scoreboard', 'match-mvp', 'diff-buttons',
      'scoreboard-overlay', 'live-scoreboard', 'diff-desc',
    ];
    for (const id of ids) this.el[id] = $(id);
    this.el.ammoRow = this.el['ammo-mag'].parentElement;

    // pips
    this.bluePips = []; this.redPips = [];
    for (let i = 0; i < 5; i++) {
      const a = document.createElement('span'); a.className = 'pip'; if (i === 0) a.classList.add('me');
      this.el['blue-pips'].appendChild(a); this.bluePips.push(a);
      const b = document.createElement('span'); b.className = 'pip';
      this.el['red-pips'].appendChild(b); this.redPips.push(b);
    }

    // radar setup
    this.rctx = this.el.radar.getContext('2d');
    this.RW = 432; this.RH = 336;
    this.mapS = Math.min((this.RW - 14) / 72, (this.RH - 14) / 56);
    this.rox = (this.RW - 72 * this.mapS) / 2;
    this.roz = (this.RH - 56 * this.mapS) / 2;
    this.radarBase = this._buildRadarBase();

    this.bannerTimer = 0;
    this.buySig = '';
    this.objSig = '';
    this.slotSig = '';
    this.lastCallout = '';
    this.lastSideLabel = '';
    this.hitTimer = 0;
    this.localHit = 0;
    this._cache = new globalThis.Map();
    this._radarAcc = 1;
    this.el.killfeed.innerHTML = '';
    // Live scoreboard (held Tab) refresh throttle.
    this._sbAcc = 0;
    this._sbVisible = false;
    this._sbSig = '';
    this._initDifficultyButtons();
  }

  // Difficulty selector on the start screen (recruit / veteran / elite).
  _initDifficultyButtons() {
    const wrap = this.el['diff-buttons'];
    if (!wrap) return;
    const render = () => {
      const cur = this.game.difficulty;
      for (const btn of wrap.querySelectorAll('.diff-btn')) {
        const on = btn.dataset.diff === cur;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      const d = DIFFICULTY_PRESETS[cur] || DIFFICULTY_PRESETS.veteran;
      if (this.el['diff-desc']) this.el['diff-desc'].textContent = d.desc;
    };
    wrap.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('.diff-btn') : null;
      if (!btn) return;
      this.game.setDifficulty(btn.dataset.diff);
      this.game.audio?.uiClick();
      render();
    });
    this._renderDifficulty = render;
    render();
  }

  // Show / hide the live tactical scoreboard (Tab held).
  setScoreboardVisible(v) {
    if (this._sbVisible === !!v) return;
    this._sbVisible = !!v;
    if (this.el['scoreboard-overlay']) this.el['scoreboard-overlay'].classList.toggle('hidden', !this._sbVisible);
    if (this._sbVisible) this._sbAcc = 1; // force refresh on next update
  }
  _renderLiveScoreboard() {
    const box = this.el['live-scoreboard'];
    if (!box) return;
    const rows = this.game.getScoreboard();
    const sig = rows.map(r => `${r.id}:${r.kills}:${r.deaths}:${r.score}:${r.mvps}`).join('|');
    if (sig === this._sbSig) return;
    this._sbSig = sig;
    box.innerHTML = '';
    const head = el('div', 'sb-row sb-head');
    for (const [txt, cls] of [['玩家', 'sb-name'], ['队伍', 'sb-team'], ['击杀', 'sb-num'], ['阵亡', 'sb-num'], ['爆头', 'sb-num'], ['伤害', 'sb-num'], ['命中率', 'sb-num'], ['MVP', 'sb-num'], ['评分', 'sb-num']]) {
      head.appendChild(el('span', cls, txt));
    }
    box.appendChild(head);
    for (const row of rows) {
      const r = el('div', 'sb-row' + (row.isPlayer ? ' me' : ''));
      r.appendChild(el('span', 'sb-name ' + row.team, row.name));
      r.appendChild(el('span', 'sb-team', row.team === 'blue' ? '蓝' : '红'));
      r.appendChild(el('span', 'sb-num', row.kills));
      r.appendChild(el('span', 'sb-num', row.deaths));
      r.appendChild(el('span', 'sb-num', row.headshots));
      r.appendChild(el('span', 'sb-num', row.damageDealt));
      r.appendChild(el('span', 'sb-num', `${row.accuracy}%`));
      r.appendChild(el('span', 'sb-num', row.mvps));
      r.appendChild(el('span', 'sb-num sb-score', row.score));
      box.appendChild(r);
    }
  }

  mapX(x) { return this.rox + x * this.mapS; }
  mapZ(z) { return this.roz + z * this.mapS; }

  _buildRadarBase() {
    const c = document.createElement('canvas'); c.width = this.RW; c.height = this.RH;
    const g = c.getContext('2d');
    const s = this.mapS, ox = this.rox, oz = this.roz;
    g.fillStyle = '#070c14'; g.fillRect(0, 0, this.RW, this.RH);
    // subtle backdrop grid
    g.strokeStyle = 'rgba(255,255,255,0.025)'; g.lineWidth = 1;
    for (let i = 0; i <= 72; i += 8) { g.beginPath(); g.moveTo(ox + i * s, oz); g.lineTo(ox + i * s, oz + 56 * s); g.stroke(); }
    for (let i = 0; i <= 56; i += 8) { g.beginPath(); g.moveTo(ox, oz + i * s); g.lineTo(ox + 72 * s, oz + i * s); g.stroke(); }
    const colors = {
      ct: '#26313d', t: '#342c24', siteA: '#3d3326', siteB: '#22393a', mid: '#2e2c2a',
      corridor: '#272f39', laneA: '#342d24', laneB: '#302923', hallB: '#2a2729',
    };
    for (let cz = 0; cz < Map.ROWS; cz++) {
      for (let cx = 0; cx < Map.COLS; cx++) {
        const ft = Map.floorType[Map.idx(cx, cz)];
        if (!ft) continue;
        g.fillStyle = colors[ft] || '#2a3038';
        g.fillRect(ox + cx * 2 * s - 0.2, oz + cz * 2 * s - 0.2, 2 * s + 0.4, 2 * s + 0.4);
      }
    }
    // outline floor edges with subtle highlight
    g.strokeStyle = 'rgba(190, 215, 240, 0.18)'; g.lineWidth = 1;
    for (let cz = 0; cz < Map.ROWS; cz++) {
      for (let cx = 0; cx < Map.COLS; cx++) {
        if (!Map.floorType[Map.idx(cx, cz)]) continue;
        const x = ox + cx * 2 * s, y = oz + cz * 2 * s, w = 2 * s;
        if (!Map.floorType[Map.idx(cx, cz - 1)]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.stroke(); }
        if (!Map.floorType[Map.idx(cx, cz + 1)]) { g.beginPath(); g.moveTo(x, y + w); g.lineTo(x + w, y + w); g.stroke(); }
        if (!Map.floorType[Map.idx(cx - 1, cz)]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + w); g.stroke(); }
        if (!Map.floorType[Map.idx(cx + 1, cz)]) { g.beginPath(); g.moveTo(x + w, y); g.lineTo(x + w, y + w); g.stroke(); }
      }
    }
    // sites
    for (const [id, site] of Object.entries(Map.SITES)) {
      const col = id === 'A' ? '255,180,84' : '85,224,210';
      g.fillStyle = `rgba(${col}, 0.17)`;
      g.fillRect(ox + site.x0 * s, oz + site.z0 * s, (site.x1 - site.x0) * s, (site.z1 - site.z0) * s);
      g.strokeStyle = `rgba(${col}, 0.75)`; g.lineWidth = 1.5;
      g.strokeRect(ox + site.x0 * s + 0.5, oz + site.z0 * s + 0.5, (site.x1 - site.x0) * s - 1, (site.z1 - site.z0) * s - 1);
      g.fillStyle = `rgba(${col}, 0.85)`;
      g.font = '900 30px "Arial Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(id, ox + (site.center.x) * s, oz + (site.center.z - 1.2) * s);
      g.font = '700 11px "Noto Sans CJK SC", sans-serif';
      g.fillStyle = `rgba(${col}, 0.65)`;
      g.fillText('包点', ox + (site.center.x) * s, oz + (site.center.z + 3.2) * s);
    }
    // props
    for (const p of Map.props) {
      const x = ox + p.cx * 2 * s + 1, y = oz + p.cz * 2 * s + 1, w = p.w * 2 * s - 2, d = p.d * 2 * s - 2;
      if (p.kind === 'container') g.fillStyle = p.variant === 0 ? '#2c6f73' : p.variant === 1 ? '#8c4a32' : '#365b8f';
      else if (p.kind === 'barrier' || p.kind === 'barrels') g.fillStyle = '#3a4654';
      else g.fillStyle = '#5a4634';
      g.fillRect(x, y, w, d);
      g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, d - 1);
    }
    // spawn markers
    for (const [side, b] of Object.entries(Map.SPAWN_BOUNDS)) {
      g.strokeStyle = side === 'attack' ? 'rgba(255,180,84,0.45)' : 'rgba(88,201,255,0.45)';
      g.setLineDash([4, 4]); g.lineWidth = 1.2;
      g.strokeRect(ox + b.x0 * s, oz + b.z0 * s, (b.x1 - b.x0) * s, (b.z1 - b.z0) * s);
      g.setLineDash([]);
      g.fillStyle = side === 'attack' ? 'rgba(255,180,84,0.55)' : 'rgba(88,201,255,0.55)';
      g.font = '700 9px "Noto Sans CJK SC", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(side === 'attack' ? '进攻出生' : '防守出生', ox + ((b.x0 + b.x1) / 2) * s, oz + ((b.z0 + b.z1) / 2) * s);
    }
    // vignette border
    g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 2; g.strokeRect(1, 1, this.RW - 2, this.RH - 2);
    return c;
  }

  // ---------------------------------------------------------------- overlays
  showStart(v) { this.el['start-overlay'].classList.toggle('hidden', !v); }
  showHud(v) { this.el.hud.classList.toggle('hidden', !v); }
  showPause(v) { this.el['pause-overlay'].classList.toggle('hidden', !v); }
  onStarted() {
    this.el['start-overlay'].classList.add('hidden');
    this.el['round-overlay'].classList.add('hidden');
    this.el['match-overlay'].classList.add('hidden');
    this.el['pause-overlay'].classList.add('hidden');
    this.el.hud.classList.remove('hidden');
  }

  showBanner(kicker, title, sub, duration = 3.2, cls = '') {
    const b = this.el.banner;
    this.el['banner-kicker'].textContent = kicker;
    this.el['banner-title'].textContent = title;
    this.el['banner-sub'].textContent = sub || '';
    b.className = cls;
    b.classList.remove('hidden', 'out');
    // restart animation
    b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
    this.bannerTimer = duration;
  }
  hideBanner() {
    this.bannerTimer = 0;
    this.el.banner.classList.add('hidden');
  }

  objectiveText(side) {
    return side === 'attack'
      ? '目标 · 在 <b>A 点</b> 或 <b>B 点</b> 安放炸弹'
      : '目标 · 阻止安放，或在炸弹安放后拆除（拆弹器 5 秒 / 徒手 10 秒）';
  }

  // ---------------------------------------------------------------- callbacks
  onRoundStart(info) {
    this.el.killfeed.innerHTML = '';
    this.el['round-overlay'].classList.add('hidden');
    this.el['match-overlay'].classList.add('hidden');
    this.hideBanner();
    const side = info.playerSide;
    const sideName = side === 'attack' ? '进攻方' : '防守方';
    const sub = this.objectiveText(side).replace(/<[^>]+>/g, '') + (info.halfSwap ? ' · 半场换边，资金保留' : '');
    this.showBanner(`ROUND ${info.roundNumber} · 第 ${info.roundNumber} 回合`, sideName, sub, 3.4, side === 'defend' ? 'defend' : '');
  }
  onPhaseLive() {
    const side = this.game.sideOf('blue');
    this.showBanner(`ROUND ${this.game.roundNumber} · LIVE`, '行动开始', side === 'attack' ? '前往 A / B 点安放炸弹' : '守住包点，阻止安放', 2.3, side === 'defend' ? 'defend' : '');
  }
  onBombPlanted(site, agent) {
    this.showBanner('BOMB PLANTED · 炸弹已安放', `${site} 点`, `${agent.name} 完成安放 · 40 秒后爆炸`, 2.6, 'defend');
  }

  onKill(entry) {
    const el = document.createElement('div');
    el.className = 'kf-entry' + (entry.playerInvolved ? ' mine' : '');
    const mk = (cls, text) => { const s = document.createElement('span'); s.className = cls; s.textContent = text; return s; };
    if (entry.killerTeam) {
      el.appendChild(mk('kf-name ' + entry.killerTeam, entry.killerName));
      el.appendChild(mk('kf-weapon', entry.weaponShort));
      if (entry.headshot) el.appendChild(mk('kf-head', '爆头'));
      el.appendChild(mk('kf-arrow', '›'));
    }
    el.appendChild(mk('kf-name ' + entry.victimTeam, entry.victimName));
    if (entry.playerKill && entry.reward) {
      const r = mk('kf-reward', `+$${entry.reward}`); r.style.cssText = 'color:#ffb454;font:700 11px var(--mono);margin-left:2px;';
      el.appendChild(r);
    }
    if (entry.firstBlood) {
      const fb = mk('kf-tag firstblood', '首杀');
      el.appendChild(fb);
    }
    if (entry.multikillLabel) {
      const mk2 = mk('kf-tag multikill', entry.multikillLabel);
      el.appendChild(mk2);
    }
    if (entry.ace) {
      const ac = mk('kf-tag ace', 'ACE');
      el.appendChild(ac);
    }
    const feed = this.el.killfeed;
    feed.prepend(el);
    while (feed.children.length > 6) feed.removeChild(feed.lastChild);
    setTimeout(() => { el.classList.add('fade'); }, 4800);
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 5400);
  }

  onHitmarker(head, kill) {
    const hm = this.el.hitmarker;
    hm.classList.remove('show', 'head', 'kill');
    if (head) hm.classList.add('head');
    if (kill) hm.classList.add('kill');
    void hm.offsetWidth;
    hm.classList.add('show');
  }

  onPlayerDamaged(dmg, sx, sz, kind) {
    const p = this.game.player;
    if (kind === 'fire') {
      const now = performance.now();
      if (now - (this.lastFireArc || 0) < 520) { this.localHit = Math.min(1, this.localHit + 0.04); return; }
      this.lastFireArc = now;
    }
    const dx = sx - p.x, dz = sz - p.z;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    const relRight = dx * rx + dz * rz;
    const relFwd = dx * fx + dz * fz;
    const angle = Math.atan2(relRight, relFwd);
    const arc = document.createElement('div');
    arc.className = 'dmg-arc' + (kind === 'fire' || kind === 'he' ? ' fire' : '');
    arc.style.transform = `rotate(${angle}rad)`;
    this.el['dmg-indicators'].appendChild(arc);
    setTimeout(() => { if (arc.parentNode) arc.parentNode.removeChild(arc); }, 1300);
    this.localHit = Math.min(1, this.localHit + 0.25 + dmg * 0.012);
  }

  onRoundEnd(summary) {
    this.hideBanner();
    this.el['buy-menu'].classList.add('hidden');
    const overlay = this.el['round-overlay'];
    overlay.classList.remove('hidden');
    const card = this.el['round-card'];
    card.classList.remove('win', 'lose');
    card.classList.add(summary.playerWon ? 'win' : 'lose');
    this.el['round-result-kicker'].textContent = `ROUND ${summary.roundNumber} COMPLETE · ${summary.playerSide === 'attack' ? '进攻方' : '防守方'}`;
    this.el['round-result-title'].textContent = summary.playerWon ? '回合胜利' : '回合失败';
    this.el['round-result-reason'].textContent = `${summary.reasonTitle} · ${summary.reasonText}`;
    this.el['round-score-blue'].textContent = summary.scoreBlue;
    this.el['round-score-red'].textContent = summary.scoreRed;
    const list = this.el['round-income-list'];
    list.innerHTML = '';
    for (const line of summary.lines) {
      const row = document.createElement('div'); row.className = 'income-line';
      const a = document.createElement('span'); a.textContent = line.label;
      const b = document.createElement('span'); b.textContent = `+${fmtMoney(line.amount)}`;
      row.append(a, b); list.appendChild(row);
    }
    if (summary.killReward > 0) {
      const row = document.createElement('div'); row.className = 'income-line kill';
      const a = document.createElement('span'); a.textContent = `击杀奖励（${summary.kills} 击杀 · 对局中已入账）`;
      const b = document.createElement('span'); b.textContent = `+${fmtMoney(summary.killReward)}`;
      row.append(a, b); list.appendChild(row);
    }
    // Round achievements (multi-kill / clutch / first blood / ace).
    const ach = this.el['round-achievements'];
    if (ach) {
      ach.innerHTML = '';
      const tags = [];
      if (summary.firstBlood) tags.push('首杀');
      if (summary.playerStats && summary.playerStats.multiBest >= 2) {
        const lbl = summary.playerStats.multiBest >= 3 ? `${summary.playerStats.multiBest} 杀` : '双杀';
        tags.push(lbl);
      }
      if (summary.playerClutch) tags.push('残局翻盘 CLUTCH');
      if (summary.playerStats && summary.playerStats.headshots >= 2) tags.push(`爆头 ×${summary.playerStats.headshots}`);
      if (tags.length) {
        for (const t of tags) ach.appendChild(el('span', 'ach-tag', t));
        ach.classList.remove('hidden');
      } else ach.classList.add('hidden');
    }
    const mvpEl = this.el['round-mvp'];
    if (mvpEl) {
      if (summary.mvp) {
        mvpEl.textContent = `本回合 MVP · ${summary.mvp.name}（${summary.mvp.kills} 击杀 · ${summary.mvp.damage} 伤害）`;
        mvpEl.classList.remove('hidden');
      } else mvpEl.classList.add('hidden');
    }
    this.el['round-income-total'].textContent = `+${fmtMoney(summary.totalIncome)}`;
    const note = this.el['round-income-note'];
    if (summary.matchOver) {
      note.textContent = `比赛结束 · ${TEAMS[summary.winnerTeam].name} 达到 ${SCORE_TO_WIN} 分`;
    } else if (summary.roundNumber === HALF_ROUNDS) {
      const nextSide = summary.playerSide === 'attack' ? '防守方' : '进攻方';
      note.textContent = `下回合半场换边：你将改为${nextSide} · 资金保留 · 装备每回合重置`;
    } else {
      note.textContent = `第 ${summary.roundNumber + 1} 回合 · 资金保留至下回合 · 当前资金 ${fmtMoney(this.game.player.money)}`;
    }
    this.el['round-countdown'].textContent = this.game.roundEndTimer.toFixed(1);
  }

  onMatchEnd(info) {
    this.hideBanner();
    this.el['round-overlay'].classList.add('hidden');
    this.el['buy-menu'].classList.add('hidden');
    const overlay = this.el['match-overlay'];
    overlay.classList.remove('hidden');
    const card = overlay.querySelector('.result-card');
    card.classList.remove('win', 'lose');
    card.classList.add(info.playerWon ? 'win' : 'lose');
    this.el['match-title'].textContent = info.playerWon ? '行动胜利' : '行动失败';
    this.el['match-reason'].textContent = `${TEAMS.blue.name} ${info.scoreBlue} : ${info.scoreRed} ${TEAMS.red.name}`;
    const stats = this.el['match-stats'];
    stats.innerHTML = '';
    const mk = (v, l) => { const d = document.createElement('div'); d.className = 'mstat'; const b = document.createElement('b'); b.textContent = v; const s = document.createElement('span'); s.textContent = l; d.append(b, s); return d; };
    const ps = info.playerStats;
    stats.append(mk(String(info.scoreBlue), '海隼特勤得分'), mk(String(info.scoreRed), '赤砂佣兵得分'), mk(String(info.playerKills), '你的击杀'), mk(String(info.playerDeaths), '你的阵亡'), mk(`${info.scoreToWin}`, '获胜分数'), mk(String(info.roundsPlayed), '进行回合'));
    if (ps) {
      stats.append(
        mk(`${ps.accuracy}%`, '命中率'),
        mk(`${ps.headshots}`, '爆头击杀'),
        mk(String(ps.plants), '安放炸弹'),
        mk(String(ps.defuses), '拆除炸弹'),
        mk(String(ps.clutches), '残局翻盘'),
        mk(String(ps.mvps), '回合 MVP'),
      );
    }
    const mvpEl = this.el['match-mvp'];
    if (mvpEl) {
      if (info.mvp) {
        mvpEl.textContent = `全场 MVP · ${info.mvp.name}（${info.mvp.kills} 击杀 / ${info.mvp.deaths} 阵亡 · 评分 ${info.mvp.score}）`;
        mvpEl.classList.remove('hidden');
      } else mvpEl.classList.add('hidden');
    }
    // Scoreboard table (top 10, player row highlighted).
    const sbEl = this.el['match-scoreboard'];
    if (sbEl && Array.isArray(info.scoreboard)) {
      sbEl.innerHTML = '';
      const head = el('div', 'sb-row sb-head');
      for (const [txt, cls] of [['玩家', 'sb-name'], ['队伍', 'sb-team'], ['击杀', 'sb-num'], ['阵亡', 'sb-num'], ['爆头', 'sb-num'], ['伤害', 'sb-num'], ['命中率', 'sb-num'], ['MVP', 'sb-num'], ['评分', 'sb-num']]) {
        head.appendChild(el('span', cls, txt));
      }
      sbEl.appendChild(head);
      for (const row of info.scoreboard.slice(0, 10)) {
        const r = el('div', 'sb-row' + (row.isPlayer ? ' me' : ''));
        r.appendChild(el('span', 'sb-name ' + row.team, row.name));
        r.appendChild(el('span', 'sb-team', row.team === 'blue' ? '蓝' : '红'));
        r.appendChild(el('span', 'sb-num', row.kills));
        r.appendChild(el('span', 'sb-num', row.deaths));
        r.appendChild(el('span', 'sb-num', row.headshots));
        r.appendChild(el('span', 'sb-num', row.damageDealt));
        r.appendChild(el('span', 'sb-num', `${row.accuracy}%`));
        r.appendChild(el('span', 'sb-num', row.mvps));
        r.appendChild(el('span', 'sb-num sb-score', row.score));
        sbEl.appendChild(r);
      }
      sbEl.classList.remove('hidden');
    }
  }

  // ---------------------------------------------------------------- buy menu
  _buySig() {
    const g = this.game, p = g.player;
    const n = p.nades || {};
    const lp = p._lastPurchase;
    return [g.buyCategory, p.money, p.primary, p.pistol, p.armor >= 100, p.kit, n.he, n.flash, n.smoke, n.molotov, g.sideOf('blue'), g.roundNumber, lp ? lp.kind + lp.id : ''].join('|');
  }

  _statDots(v, max) {
    const n = Math.max(1, Math.min(5, Math.round((v / max) * 5)));
    let out = '';
    for (let i = 1; i <= 5; i++) out += `<i class="${i <= n ? 'on' : ''}"></i>`;
    return `<span class="dots">${out}</span>`;
  }

  _itemView(id) {
    const wpn = WEAPONS[id], eq = EQUIPMENT[id], gn = GRENADES[id];
    if (wpn) {
      const dmgShown = wpn.pellets ? wpn.dmg * wpn.pellets : wpn.dmg;
      const acc = wpn.scope ? 0.98 : Math.max(0.15, 1 - (wpn.unscopedSpread || wpn.spread) / 0.095);
      const ctrl = Math.max(0.1, 1 - (wpn.recoilUp || 0.01) / 0.055);
      const clsLabel = WEAPON_CLASSES[wpn.cls].name + (wpn.auto ? ' · 全自动' : wpn.scope ? ' · 栓动' : wpn.cls === 'shotgun' ? ' · 泵动' : ' · 半自动');
      const stats = `<div class="buy-stats">
        <span class="bstat">伤害 ${this._statDots(dmgShown, wpn.pellets ? 100 : 60)}</span>
        <span class="bstat">射速 ${this._statDots(wpn.rpm, 800)}</span>
        <span class="bstat">精度 ${this._statDots(acc, 1)}</span>
        <span class="bstat">控枪 ${this._statDots(ctrl, 1)}</span>
      </div>`;
      const extra = ` 击杀奖励 $${wpn.killReward} · 弹匣 ${wpn.mag}${wpn.pellets ? ' × ' + wpn.pellets + ' 弹丸' : ''}`;
      return { name: wpn.name, cls: clsLabel, desc: wpn.desc + extra, stats, price: wpn.price };
    }
    if (eq) return { name: eq.name, cls: '装备', desc: eq.desc, stats: '', price: eq.price };
    if (gn) return { name: gn.name, cls: '投掷物 · 槽位 ' + gn.key, desc: gn.desc, stats: '', price: gn.price };
    return { name: id, cls: '', desc: '', stats: '', price: 0 };
  }

  renderBuyMenu() {
    const g = this.game, p = g.player;
    const cat = BUY_CATEGORIES[g.buyCategory];
    let tabs = '';
    BUY_CATEGORIES.forEach((c, i) => {
      tabs += `<div class="buy-tab ${i === g.buyCategory ? 'active' : ''}"><span class="tab-idx">${i + 1}</span><span>${c.name}</span><span class="tab-en">${c.en}</span></div>`;
    });
    this.el['buy-tabs'].innerHTML = tabs;
    let items = '';
    cat.items.forEach((id, idx) => {
      const v = this._itemView(id);
      const chk = g.canBuy(p, id);
      let status, statusCls, rowCls;
      if (chk.ok) { status = '按 ' + (idx + 1) + ' 购买'; statusCls = 'ok'; rowCls = 'buyable'; }
      else if (chk.owned) { status = id === 'p9' ? '默认装备' : '已拥有'; statusCls = 'owned'; rowCls = 'owned'; }
      else { status = chk.reason || '不可购买'; statusCls = 'bad'; rowCls = 'disabled'; }
      const priceText = v.price === 0 ? '免费' : fmtMoney(v.price);
      items += `<div class="buy-item ${rowCls}">
        <div class="buy-key">${idx + 1}</div>
        <div class="buy-info">
          <div class="buy-name-row"><span class="buy-name">${v.name}</span><span class="buy-class">${v.cls}</span></div>
          <div class="buy-desc">${v.desc}</div>
          ${v.stats}
        </div>
        <div class="buy-right"><div class="buy-price">${priceText}</div><div class="buy-status ${statusCls}">${status}</div></div>
      </div>`;
    });
    this.el['buy-items'].innerHTML = items;
    const side = g.sideOf('blue');
    const lp = p._lastPurchase;
    const refundHint = lp ? ` · Z 撤销上一笔购买（+${fmtMoney(lp.price)}）` : '';
    this.el['buy-note'].textContent = (side === 'defend'
      ? '防守方：可购买拆弹器，拆弹时间 10 秒 → 5 秒'
      : '进攻方：不可购买拆弹器 · 队伍共享爆破目标，任意进攻方成员可下包') + refundHint;
  }

  updateBuyMenu() {
    const g = this.game;
    const menu = this.el['buy-menu'];
    if (!g.buyMenuOpen) { menu.classList.add('hidden'); return; }
    menu.classList.remove('hidden');
    const sig = this._buySig();
    if (sig !== this.buySig) { this.buySig = sig; this.renderBuyMenu(); }
    this._t(this.el['buy-money'], fmtMoney(g.player.money));
    const tEl = this.el['buy-timer'];
    this._t(tEl, `剩余 ${fmtTime(Math.max(0, g.timer))}`);
    if (this._buyUrgent !== (g.timer <= 5)) { this._buyUrgent = g.timer <= 5; tEl.classList.toggle('urgent', this._buyUrgent); }
    const n = this.el['buy-notice'];
    const notice = g.buyNotice;
    if (notice && g.time - notice.t < 1.9) {
      n.textContent = notice.text;
      n.className = notice.ok ? '' : 'bad';
      n.classList.remove('hidden');
    } else n.classList.add('hidden');
  }

  // ---------------------------------------------------------------- DOM helpers
  // Writing the same string/style to the DOM still triggers style work on
  // integrated GPUs, so cache the last value and only touch changed nodes.
  _t(el, text) {
    const k = el.id || el;
    let c = this._cache.get(k);
    if (!c) { c = {}; this._cache.set(k, c); }
    if (c.t !== text) { c.t = text; el.textContent = text; }
  }
  _s(el, prop, val) {
    const k = el.id || el;
    let c = this._cache.get(k);
    if (!c) { c = {}; this._cache.set(k, c); }
    const key = 's_' + prop;
    if (c[key] !== val) { c[key] = val; if (prop === '--gap') el.style.setProperty(prop, val); else if (prop === 'opacity') el.style.opacity = val; else el.style[prop] = val; }
  }
  _cls(el, cls) {
    const k = el.id || el;
    let c = this._cache.get(k);
    if (!c) { c = {}; this._cache.set(k, c); }
    if (c.cls !== cls) { c.cls = cls; el.className = cls; }
  }
  _show(el, visible) { this._cls(el, (this._cache.get(el.id)?.base || '') + (visible ? '' : ' hidden')); }

  // ---------------------------------------------------------------- per-frame
  update(dt) {
    const g = this.game, p = g.player;
    this.localHit = Math.max(0, this.localHit - dt * 1.4);

    // banner
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer < 0.45) this.el.banner.classList.add('out');
      if (this.bannerTimer <= 0) this.el.banner.classList.add('hidden');
    }

    if (g.phase === 'menu') return;

    // scores & sides
    this._t(this.el['score-blue'], String(g.scores.blue));
    this._t(this.el['score-red'], String(g.scores.red));
    this._t(this.el['round-label'], `第 ${g.roundNumber} 回合 · 先到 ${SCORE_TO_WIN} 分`);
    const blueSide = g.blueSide, redSide = otherSide(blueSide);
    const blueLabel = blueSide === 'attack' ? '进攻方' : '防守方';
    const redLabel = redSide === 'attack' ? '进攻方' : '防守方';
    const sideSig = blueLabel + redLabel;
    if (sideSig !== this.lastSideLabel) {
      this.lastSideLabel = sideSig;
      const bl = this.el['blue-side-label'], rl = this.el['red-side-label'];
      bl.textContent = blueLabel; bl.className = 'side-pill ' + blueSide;
      rl.textContent = redLabel; rl.className = 'side-pill ' + redSide;
    }
    // pips (only touch the classList when the alive pattern changes)
    let pipSig = p.alive ? '1' : '0';
    for (const b of g.bots) if (b.team === 'blue') pipSig += b.alive ? '1' : '0';
    pipSig += '|';
    for (const b of g.bots) if (b.team === 'red') pipSig += b.alive ? '1' : '0';
    if (pipSig !== this._pipSig) {
      this._pipSig = pipSig;
      let bi = 0, ri = 0;
      this.bluePips[0].classList.toggle('alive', p.alive);
      for (const b of g.bots) {
        if (b.team === 'blue') { bi++; if (this.bluePips[bi]) this.bluePips[bi].classList.toggle('alive', b.alive); }
        else { if (this.redPips[ri]) this.redPips[ri].classList.toggle('alive', b.alive); ri++; }
      }
    }

    // clock & phase
    const phaseLabel = this.el['phase-label'], clock = this.el.clock;
    let phaseText = '', clockText = '', phaseCls = '', clockUrgent = false;
    if (g.phase === 'buy') { phaseText = '购买阶段'; clockText = fmtTime(Math.max(0, g.timer)); }
    else if (g.phase === 'live') { phaseText = '行动中'; clockText = fmtTime(Math.max(0, g.timer)); phaseCls = 'live'; clockUrgent = g.timer <= 10; }
    else if (g.phase === 'planted') { phaseText = '炸弹倒计时'; clockText = fmtTime(Math.max(0, g.bomb.timer)); phaseCls = 'bomb'; clockUrgent = g.bomb.timer <= 10; }
    else if (g.phase === 'roundEnd') { phaseText = '回合结束'; clockText = fmtTime(0); }
    else { phaseText = '行动结束'; clockText = '—'; }
    this._t(phaseLabel, phaseText);
    this._cls(phaseLabel, 'phase-label ' + phaseCls);
    this._t(clock, clockText);
    this._cls(clock, 'clock' + (clockUrgent ? ' urgent' : ''));

    // bomb banner & objective
    const bb = this.el['bomb-banner'];
    if (g.phase === 'planted') {
      this._cls(bb, 'urgent-holder' + (g.bomb.timer <= 10 ? ' urgent' : ''));
      if (bb.dataset.hidden === '1') { bb.dataset.hidden = '0'; bb.classList.remove('hidden'); }
      this._t(this.el['bomb-text'], `炸弹已安放 · ${g.bomb.site || '?'} 点`);
      this._t(this.el['bomb-time'], fmtTime(Math.max(0, g.bomb.timer)));
    } else if (bb.dataset.hidden !== '1') { bb.dataset.hidden = '1'; bb.className = 'hidden'; this._cache.delete(bb.id); }

    let objHtml, objCls = '';
    if (g.phase === 'buy') { objHtml = '购买阶段 · 按 <b>B</b> 打开购买菜单 · 双方停留在出生区'; }
    else if (blueSide === 'attack') { objHtml = '目标 · 在 <b>A 点</b> 或 <b>B 点</b> 安放炸弹'; }
    else { objHtml = '目标 · 阻止安放，或在炸弹安放后拆除（拆弹器 5 秒 / 徒手 10 秒）'; objCls = 'defend'; }
    if (g.phase === 'live' || g.phase === 'planted' || g.phase === 'buy') {
      if (this.objSig !== objHtml) { this.objSig = objHtml; this.el['objective-banner'].innerHTML = objHtml; }
      this._cls(this.el['objective-banner'], objCls);
    } else this._cls(this.el['objective-banner'], 'hidden');

    // radar (20 Hz is plenty and avoids redrawing the 2D canvas every frame)
    this._radarAcc += dt;
    if (this._radarAcc >= 0.05) {
      this._radarAcc = 0;
      this.drawRadar(g, p);
      const call = Map.calloutAt(p.x, p.z);
      if (call !== this.lastCallout) { this.lastCallout = call; this.el['radar-callout'].textContent = call; }
    }
    const rs = this.el['radar-side'];
    const sideNow = g.sideOf('blue');
    if (rs.dataset.side !== sideNow) {
      rs.dataset.side = sideNow;
      rs.textContent = sideNow === 'attack' ? '进攻方 · 安放炸弹' : '防守方 · 守卫 / 拆弹';
      rs.className = sideNow === 'attack' ? '' : 'defend';
    }

    // status
    const hp = Math.max(0, Math.ceil(p.hp));
    this._t(this.el['hp-num'], String(hp));
    this._s(this.el['hp-bar'], 'width', `${Math.max(0, p.hp)}%`);
    this._cls(this.el['hp-bar'], 'bar-fill hp-fill' + (p.hp <= 30 ? ' low' : ''));
    this._t(this.el['armor-num'], String(Math.max(0, Math.round(p.armor))));
    this._s(this.el['armor-bar'], 'width', `${Math.max(0, Math.min(100, p.armor))}%`);
    this._t(this.el['money-num'], fmtMoney(p.money));
    const kit = this.el['kit-indicator'];
    if (p.kit) { this._t(kit, '拆弹器 · 5s'); this._cls(kit, 'kit-chip'); }
    else if (sideNow === 'attack' && (g.phase === 'buy' || g.phase === 'live')) { this._t(kit, '携带炸弹'); this._cls(kit, 'kit-chip bomb'); }
    else { this._cls(kit, 'kit-chip hidden'); }

    // weapon panel
    this._updateWeaponPanel(g, p);

    // crosshair & scope
    const inPlay = g.phase === 'live' || g.phase === 'planted';
    const scoped = !!(p.alive && p.scoped && !g.buyMenuOpen && inPlay);
    this._cls(this.el['scope-overlay'], scoped ? '' : 'hidden');
    let showCross = p.alive && !g.buyMenuOpen && !p.scoped && (inPlay || g.phase === 'buy');
    if (p.action) showCross = false;
    const ch = this.el.crosshair;
    this._cls(ch, showCross ? 'cross' : 'hidden');
    if (showCross) {
      let gap = 7;
      const item = g.getPlayerActiveItem();
      if (item) {
        let spread = (item.scope && !p.scoped) ? (item.unscopedSpread || item.spread) : item.spread;
        spread += (item.moveSpread || 0) * Math.min(1, p.speed / 4.6);
        spread += p.spreadBloom + (p.onGround ? 0 : 0.05);
        gap = Math.max(3, Math.min(36, 3 + spread * 330));
        if (p.speed > 1.5) gap += 2;
      } else if (p.activeSlot === 'grenade') gap = 10;
      this._s(ch, '--gap', gap.toFixed(1) + 'px');
      // enemy under crosshair?
      let enemy = false;
      if (inPlay) {
        const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch), sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
        const ox = p.x, oy = p.jumpY + p.eyeHeight, oz = p.z;
        const dx = -sy * cp, dy = sp, dz = -cy * cp;
        const wall = Map.raycastWorld(ox, oy, oz, dx, dy, dz, 80);
        let maxD = wall.hit ? wall.t : 80;
        for (const e of g.allAgents) {
          if (!e.alive || e.team === p.team) continue;
          const h = raycastCharacterLite(e, ox, oy, oz, dx, dy, dz, maxD);
          if (h !== null && h < maxD) { enemy = true; break; }
        }
      }
      this._cls(ch, 'cross' + (enemy ? ' enemy' : ''));
    }

    // screen fx (round opacity to 2 decimals so tiny changes don't restyle)
    let flashOp = 0;
    if (p.flashTimer > 0 && p.flashDuration > 0) {
      const env = p.flashTimer / p.flashDuration;
      flashOp = Math.round(Math.min(1, p.flashAmount * Math.pow(Math.min(1, env / 0.78), 0.85)) * 100) / 100;
    }
    this._s(this.el['fx-flash'], 'opacity', String(flashOp));
    this._s(this.el['fx-hit'], 'opacity', String(Math.round(Math.min(0.95, Math.max(this.localHit, p.hitFlash * 1.7)) * 50) / 50));
    this._s(this.el['fx-fire'], 'opacity', p.burning > 0 ? '0.72' : '0');

    // prompts & action panel
    this._updatePrompts(g, p, dt);

    // buy menu
    this.updateBuyMenu();

    // live scoreboard (held Tab): refresh at most 5 Hz
    if (this._sbVisible) {
      this._sbAcc += dt;
      if (this._sbAcc >= 0.2) { this._sbAcc = 0; this._renderLiveScoreboard(); }
    }

    // round overlay countdown
    if (g.phase === 'roundEnd') {
      this.el['round-countdown'].textContent = Math.max(0, g.roundEndTimer).toFixed(1);
    }
  }

  _updateWeaponPanel(g, p) {
    const ws = p.activeSlot;
    let wname = '', cls = '', mode = '', mag = '', reserve = '', hint = '', hintCls = '', empty = false;
    if (ws === 'grenade' && p.activeNade) {
      const gn = GRENADES[p.activeNade];
      cls = '投掷物'; mode = '左键投掷'; wname = gn.name; mag = '×' + (p.nades[p.activeNade] || 0); reserve = ''; hint = p.equipTimer > 0 ? '切出中…' : '';
    } else {
      const item = g.getPlayerActiveItem();
      if (item && item.cls === 'knife') {
        cls = '近战'; mode = '左键挥砍'; wname = item.name; mag = '—'; reserve = '';
      } else if (item) {
        const ammo = g.getPlayerActiveAmmo();
        cls = WEAPON_CLASSES[item.cls].name;
        mode = item.auto ? '全自动' : item.scope ? '栓动 · 右键开镜' : item.cls === 'shotgun' ? '泵动' : '半自动';
        wname = item.name;
        mag = ammo ? ammo.mag : 0; reserve = ammo ? ammo.reserve : 0;
        empty = ammo && ammo.mag === 0;
        if (p.reloading) { hint = `换弹中 ${Math.max(0, p.reloadTimer).toFixed(1)}s`; hintCls = 'reload'; }
        else if (p.boltTimer > 0) { hint = '拉栓中…'; hintCls = 'reload'; }
        else if (ammo && ammo.mag === 0 && ammo.reserve > 0) { hint = '按 R 换弹'; hintCls = 'reload'; }
        else if (ammo && ammo.mag === 0) { hint = '弹药耗尽 · 切换武器'; hintCls = 'reload'; }
        else if (ammo && ammo.reserve === 0 && item.cls !== 'shotgun') { hint = '备弹耗尽'; hintCls = ''; }
      }
    }
    this._t(this.el['weapon-class'], cls);
    this._t(this.el['weapon-mode'], mode);
    this._t(this.el['weapon-name'], wname);
    this._t(this.el['ammo-mag'], String(mag));
    this._t(this.el['ammo-reserve'], String(reserve));
    const sep = this._sepEl || (this._sepEl = this.el.ammoRow.querySelector('.ammo-sep'));
    if (sep) this._s(sep, 'display', reserve === '' ? 'none' : '');
    this._t(this.el['ammo-hint'], hint);
    this._cls(this.el['ammo-hint'], 'ammo-hint ' + hintCls);
    const emptyCls = 'ammo-row' + (empty ? ' empty' : '');
    if (this._ammoRowCls !== emptyCls) { this._ammoRowCls = emptyCls; this.el.ammoRow.className = emptyCls; }

    // slot chips
    const sig = [p.primary, p.pistol, ws, p.activeNade, p.nades.he, p.nades.flash, p.nades.smoke, p.nades.molotov].join('|');
    if (sig !== this.slotSig) {
      this.slotSig = sig;
      const chips = [];
      const add = (key, label, owned, active) => {
        chips.push(`<div class="slot-chip ${owned ? 'owned' : 'missing'} ${active ? 'active' : ''}"><span class="sk">${key}</span><span class="sn">${label}</span></div>`);
      };
      add('1', p.primary ? '主武' : '—', !!p.primary, ws === 'primary');
      add('2', WEAPONS[p.pistol] ? WEAPONS[p.pistol].short : 'P9', true, ws === 'pistol');
      add('3', '匕首', true, ws === 'knife');
      for (const id of GRENADE_ORDER) {
        const c = p.nades[id] || 0;
        add(GRENADES[id].key, c > 1 ? `${GRENADES[id].short}×${c}` : GRENADES[id].short, c > 0, ws === 'grenade' && p.activeNade === id);
      }
      this.el['slot-list'].innerHTML = chips.join('');
    }
  }

  _updatePrompts(g, p, dt) {
    const up = this.el['use-prompt'], ap = this.el['action-panel'], sb = this.el['spectate-bar'], hb = this.el['hint-bar'];
    const side = g.sideOf('blue');
    const inPlay = g.phase === 'live' || g.phase === 'planted';
    let showUse = false, useText = '', useDefuse = false;
    let showAction = false, actionLabel = '', actionPct = 0, actionSub = '', actionDefuse = false;
    let showSpec = false, specHtml = '';
    let showHint = false, hintHtml = '', hintCls = '';

    // global bot defuse progress
    const b = g.bomb;
    const botDefusing = g.phase === 'planted' && b.defuserId && b.defuserId !== p.id && b.defuseProgress > 0;
    const spec = p.spectateTarget;

    if (!p.alive && (inPlay || g.phase === 'roundEnd')) {
      showSpec = true;
      if (spec && spec.alive) {
        const st = spec.ai;
        let extra = '';
        if (st && st.planting) extra = '正在安放炸弹';
        else if (st && st.defusing) extra = '正在拆除炸弹';
        else if (st && st.isBotDefuser && g.phase === 'planted') extra = '前往拆弹';
        specHtml = `<span class="spec-tag">观战中</span><b style="color:${TEAMS.blue.css}">${spec.name}</b><span>生命 ${Math.max(0, Math.ceil(spec.hp))} · 护甲 ${Math.round(spec.armor)}${extra ? ' · ' + extra : ''}</span><span class="spec-key">左键切换视角</span>`;
      } else {
        specHtml = `<span class="spec-tag">观战中</span><span>队伍已无存活队友 · 等待回合结束</span>`;
      }
      if (botDefusing) {
        showAction = true; actionLabel = `${b.defuserName || '队友'} 正在拆除炸弹`; actionPct = b.defuseProgress / Math.max(0.01, b.defuseTotal);
        actionSub = '拆弹进行中 · 左键切换观战对象'; actionDefuse = true;
      } else if (spec && spec.alive && spec.ai && spec.ai.planting) {
        showAction = true; actionLabel = `${spec.name} 正在安放炸弹`; actionPct = spec.ai.plantTimer / PLANT_TIME;
        actionSub = '保持在包点内并按住 E · 左键切换观战对象';
      }
    } else if (p.alive) {
      if (g.phase === 'buy' && !g.buyMenuOpen) {
        showHint = true;
        hintHtml = `购买阶段 · 按 <b>B</b> 打开购买菜单 · 资金 <b>${fmtMoney(p.money)}</b> · <b>${Math.ceil(Math.max(0, g.timer))}</b> 秒后行动开始`;
      }
      if (inPlay && !g.buyMenuOpen) {
        if (p.action && p.action.type === 'plant') {
          showAction = true; actionLabel = '正在安放炸弹'; actionPct = p.action.progress / p.action.total;
          actionSub = '保持在包点内并按住 E · 松开或移动将取消';
        } else if (p.action && p.action.type === 'defuse') {
          showAction = true; actionLabel = '正在拆除炸弹'; actionPct = b.defuseProgress / Math.max(0.01, b.defuseTotal);
          actionSub = p.kit ? '已装备拆弹器 · 拆弹时间 5 秒' : '未装备拆弹器 · 徒手拆弹 10 秒'; actionDefuse = true;
        } else if (botDefusing) {
          showAction = true; actionLabel = `${b.defuserName || '队友'} 正在拆除炸弹`; actionPct = b.defuseProgress / Math.max(0.01, b.defuseTotal);
          actionSub = '已装备拆弹器' + (b.defuseTotal <= 5.01 ? ' · 5 秒' : ' · 10 秒'); actionDefuse = true;
        } else if (g.phase === 'live' && side === 'attack') {
          const site = Map.siteAt(p.x, p.z);
          if (site) { showUse = true; useText = `按住 E 安放炸弹（${PLANT_TIME} 秒 · ${site} 点）`; }
        } else if (g.phase === 'planted' && side === 'defend') {
          const dB = Math.hypot(p.x - b.x, p.z - b.z);
          if (dB <= DEFUSE_RANGE) {
            showUse = true; useDefuse = true;
            useText = p.kit ? '按住 E 拆除炸弹（拆弹器 5 秒）' : '按住 E 拆除炸弹（徒手 10 秒 · 无拆弹器）';
          }
        }
      }
    }
    if (showAction) showUse = false;
    this._cls(up, showUse ? ('use-prompt' + (useDefuse ? ' defuse' : '')) : 'hidden');
    if (showUse) this._t(this.el['use-text'], useText);
    this._cls(ap, showAction ? ('action-panel' + (actionDefuse ? ' defuse' : '')) : 'hidden');
    if (showAction) {
      this._t(this.el['action-label'], actionLabel);
      this._t(this.el['action-pct'], Math.round(Math.max(0, Math.min(1, actionPct)) * 100) + '%');
      this._s(this.el['action-fill'], 'width', (Math.max(0, Math.min(1, actionPct)) * 100).toFixed(1) + '%');
      this._t(this.el['action-sub'], actionSub);
    }
    this._cls(sb, showSpec ? 'spectate-bar' : 'hidden');
    if (showSpec && this._specHtml !== specHtml) { this._specHtml = specHtml; sb.innerHTML = specHtml; }
    this._cls(hb, showHint ? 'hint-bar' : 'hidden');
    if (showHint && this._hintHtml !== hintHtml) { this._hintHtml = hintHtml; hb.innerHTML = hintHtml; }
  }

  // ---------------------------------------------------------------- radar draw
  drawRadar(g, p) {
    const ctx = this.rctx, s = this.mapS;
    const t = g.time;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.RW, this.RH);
    ctx.drawImage(this.radarBase, 0, 0);

    // fires
    for (const f of g.activeFires) {
      const x = this.mapX(f.x), y = this.mapZ(f.z), r = f.radius * s;
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255, 140, 50, 0.55)'); gr.addColorStop(1, 'rgba(255, 80, 20, 0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    // smokes
    for (const sm of g.activeSmokes) {
      const x = this.mapX(sm.x), y = this.mapZ(sm.z), r = sm.radius * s;
      const a = Math.min(1, sm.age / 0.5) * Math.min(1, (sm.duration - sm.age) / 1.0);
      ctx.fillStyle = `rgba(205, 212, 222, ${0.34 * a})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(230, 236, 245, ${0.5 * a})`; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]);
    }

    // site pulse when quiet
    if (g.phase === 'live' || g.phase === 'buy') {
      // nothing static needed
    }

    // planted bomb
    if (g.bomb.planted && g.phase !== 'time') {
      const bx = this.mapX(g.bomb.x), by = this.mapZ(g.bomb.z);
      const pulse = 0.5 + 0.5 * Math.sin(t * 9);
      ctx.strokeStyle = `rgba(255, 90, 66, ${0.35 + 0.45 * pulse})`; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(bx, by, 10 + pulse * 7, 0, Math.PI * 2); ctx.stroke();
      ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#ff523d'; ctx.fillRect(-5, -5, 10, 10);
      ctx.strokeStyle = '#2a0b06'; ctx.lineWidth = 1.5; ctx.strokeRect(-5, -5, 10, 10);
      ctx.restore();
      if (g.bomb.defuserId && g.bomb.defuseTotal > 0) {
        const pr = Math.max(0, Math.min(1, g.bomb.defuseProgress / g.bomb.defuseTotal));
        ctx.strokeStyle = '#6fe3ff'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(bx, by, 16, -Math.PI / 2, -Math.PI / 2 + pr * Math.PI * 2); ctx.stroke();
        ctx.lineCap = 'butt';
      }
    }

    // teammate dots
    for (const b of g.bots) {
      if (b.team !== 'blue' || !b.alive) continue;
      const x = this.mapX(b.x), y = this.mapZ(b.z);
      ctx.fillStyle = '#4cc4ff';
      ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(6, 10, 16, 0.85)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#05101a'; ctx.font = '800 9px "Noto Sans CJK SC", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(b.name[0], x, y + 0.5);
      // facing tick
      const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
      ctx.strokeStyle = '#bdeaff'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x + fx * 8, y + fz * 8); ctx.lineTo(x + fx * 12, y + fz * 12); ctx.stroke();
    }

    // spotted enemies
    const blues = g.allAgents.filter(a => a.team === 'blue' && a.alive);
    for (const e of g.allAgents) {
      if (e.team !== 'red' || !e.alive) continue;
      let spotted = g.time - (e.lastShotTime || -99) < 1.35;
      if (!spotted) {
        for (const bl of blues) {
          const d = Math.hypot(e.x - bl.x, e.z - bl.z);
          if (d > 62) continue;
          const ey = bl.isPlayer ? bl.jumpY + bl.eyeHeight : 1.5;
          if (Map.losClear(bl.x, ey, bl.z, e.x, 1.2, e.z) && !g.isSmokeBlocked(bl.x, bl.z, e.x, e.z)) { spotted = true; break; }
        }
      }
      if (!spotted) continue;
      const x = this.mapX(e.x), y = this.mapZ(e.z);
      const fired = g.time - (e.lastShotTime || -99) < 1.35;
      ctx.fillStyle = fired ? '#ff4b36' : '#ff6b55';
      if (fired) {
        const r = 10 + ((t * 22) % 10);
        ctx.strokeStyle = `rgba(255, 90, 66, ${1 - ((t * 22) % 10) / 10})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(20, 4, 2, 0.9)'; ctx.lineWidth = 1.8; ctx.stroke();
    }

    // player arrow + vision cone
    if (p.alive) {
      const x = this.mapX(p.x), y = this.mapZ(p.z);
      ctx.save(); ctx.translate(x, y); ctx.rotate(-p.yaw);
      const half = p.scoped ? 0.30 : 0.62, len = p.scoped ? 56 : 48;
      const grad = ctx.createLinearGradient(0, 0, 0, -len);
      grad.addColorStop(0, 'rgba(88, 201, 255, 0.20)'); grad.addColorStop(1, 'rgba(88, 201, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, len, -Math.PI / 2 - half, -Math.PI / 2 + half); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e9f7ff';
      ctx.strokeStyle = '#0a2c42'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-7, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    } else if (p.spectateTarget && p.spectateTarget.alive) {
      const sp = p.spectateTarget;
      const x = this.mapX(sp.x), y = this.mapZ(sp.z);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.stroke();
    }
  }
}

// Local copy of the character ray test to avoid importing game.js (circular).
function raycastCharacterLite(agent, ox, oy, oz, dx, dy, dz, maxDist) {
  const feet = agent.isPlayer ? (agent.jumpY || 0) : 0;
  const eye = agent.isPlayer ? agent.eyeHeight : 1.5;
  const headY = feet + eye + 0.06;
  let best = maxDist + 1;
  // sphere
  {
    const mx = ox - agent.x, my = oy - headY, mz = oz - agent.z;
    const b = mx * dx + my * dy + mz * dz;
    const c = mx * mx + my * my + mz * mz - 0.21 * 0.21;
    const disc = b * b - c;
    if (disc >= 0) { const tt = -b - Math.sqrt(disc); if (tt >= 0 && tt < best) best = tt; }
  }
  // box
  {
    const top = feet + (agent.isPlayer ? Math.max(0.95, eye - 0.12) : 1.42);
    const mn = [agent.x - 0.36, feet, agent.z - 0.36], mx = [agent.x + 0.36, top, agent.z + 0.36];
    const o = [ox, oy, oz], d = [dx, dy, dz];
    let tmin = 0, tmax = Infinity, ok = true;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-8) { if (o[i] < mn[i] || o[i] > mx[i]) { ok = false; break; } }
      else {
        let t1 = (mn[i] - o[i]) / d[i], t2 = (mx[i] - o[i]) / d[i];
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2;
        if (tmin > tmax) { ok = false; break; }
      }
    }
    if (ok && tmin < best) best = tmin;
  }
  return best <= maxDist ? best : null;
}
