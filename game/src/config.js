// ---------------------------------------------------------------------------
// Core tuning tables: weapons, equipment, economy, teams.
// ---------------------------------------------------------------------------

export const CELL = 2.0;               // nav/collision grid cell size in meters
export const WALL_HEIGHT = 4.8;
export const ROOF_HEIGHT = 3.85;
export const MAX_HP = 100;
export const EYE_HEIGHT = 1.62;
export const CROUCH_EYE_HEIGHT = 1.08;
export const CHAR_RADIUS = 0.42;

export const BUY_TIME = 15;
export const ROUND_TIME = 90;
export const BOMB_TIME = 40;
export const PLANT_TIME = 3.0;
export const DEFUSE_TIME = 10;
export const DEFUSE_KIT_TIME = 5;
export const SCORE_TO_WIN = 5;
export const HALF_ROUNDS = 4;

// Interaction ranges / combat pacing constants shared by game logic and HUD.
export const DEFUSE_RANGE = 1.65;       // metres from the bomb for the player to defuse
export const TEAM_SIZE = 5;
export const MULTIKILL_WINDOW = 4.0;    // seconds: kills chained inside this window count as a multi-kill
export const MULTIKILL_LABELS = Object.freeze({
  2: '双杀', 3: '三杀', 4: '四杀', 5: '五杀',
});
export const ACE_KILLS = TEAM_SIZE;     // distinct enemies one player must eliminate for an ACE

export const ECONOMY = {
  START_MONEY: 800,
  MAX_MONEY: 16000,
  WIN_REWARD: 3250,
  LOSS_BONUS: [1400, 1900, 2400, 2900, 3400],
  PLANT_LOSS_BONUS: 800,
  DEFUSE_BONUS: 300,
  KNIFE_KILL_REWARD: 1500,
};

export const TEAMS = {
  blue: {
    id: 'blue', name: '海隼特勤', short: '蓝队',
    color: 0x3fc3ff, css: '#58c9ff', dark: 0x15283a, light: 0x9be4ff, cloth: 0x24384d, vest: 0x1c2c3c,
  },
  red: {
    id: 'red', name: '赤砂佣兵', short: '红队',
    color: 0xff6448, css: '#ff7359', dark: 0x3a1c18, light: 0xffb49e, cloth: 0x4a2b26, vest: 0x32201d,
  },
};

// Weapon classes are used by the buy menu and for bot purchase logic.
export const WEAPON_CLASSES = {
  pistol:  { name: '手枪',     en: 'PISTOL' },
  smg:     { name: '冲锋枪',   en: 'SMG' },
  rifle:   { name: '步枪',     en: 'RIFLE' },
  sniper:  { name: '狙击枪',   en: 'SNIPER' },
  shotgun: { name: '霰弹枪',   en: 'SHOTGUN' },
  knife:   { name: '近战',     en: 'MELEE' },
};

export const WEAPONS = {
  p9: {
    id: 'p9', name: 'P9 手枪', short: 'P9', cls: 'pistol', price: 0, defaultOwned: true,
    dmg: 26, rpm: 420, auto: false, mag: 12, reserve: 48, reload: 1.5,
    spread: 0.012, moveSpread: 0.020, bloom: 0.006, bloomMax: 0.035,
    recoilUp: 0.017, recoilSide: 0.006, killReward: 300,
    range: 45, falloffStart: 18, falloffEnd: 45, minDmgFactor: 0.55,
    headMult: 2.5, moveSpeed: 1.0, noise: 22,
    desc: '标配半自动手枪。免费携带，稳定可靠。',
  },
  deagle: {
    id: 'deagle', name: '沙鹰重型手枪', short: '沙鹰', cls: 'pistol', price: 700,
    dmg: 55, rpm: 240, auto: false, mag: 7, reserve: 35, reload: 2.0,
    spread: 0.010, moveSpread: 0.026, bloom: 0.022, bloomMax: 0.075,
    recoilUp: 0.044, recoilSide: 0.012, killReward: 300,
    range: 60, falloffStart: 25, falloffEnd: 55, minDmgFactor: 0.7,
    headMult: 2.5, moveSpeed: 0.98, noise: 28,
    desc: '大口径半自动手枪。单发威力极高，后坐明显。',
  },
  viper: {
    id: 'viper', name: 'Viper 冲锋枪', short: 'Viper', cls: 'smg', price: 1500,
    dmg: 25, rpm: 800, auto: true, mag: 30, reserve: 120, reload: 2.1,
    spread: 0.018, moveSpread: 0.008, bloom: 0.0032, bloomMax: 0.04,
    recoilUp: 0.007, recoilSide: 0.005, killReward: 600,
    range: 38, falloffStart: 14, falloffEnd: 34, minDmgFactor: 0.5,
    headMult: 2.2, moveSpeed: 1.04, noise: 26,
    desc: '高射速冲锋枪，移动中依然精准；击杀奖励 $600。',
  },
  vandal: {
    id: 'vandal', name: 'Vandal 突击步枪', short: 'Vandal', cls: 'rifle', price: 2700,
    dmg: 36, rpm: 600, auto: true, mag: 30, reserve: 90, reload: 2.4,
    spread: 0.010, moveSpread: 0.032, bloom: 0.0065, bloomMax: 0.065,
    recoilUp: 0.0125, recoilSide: 0.0075, killReward: 300,
    range: 75, falloffStart: 35, falloffEnd: 75, minDmgFactor: 0.78,
    headMult: 2.5, moveSpeed: 0.96, noise: 34,
    desc: '高伤害突击步枪。后坐力偏大，短点射更稳。',
  },
  ranger: {
    id: 'ranger', name: 'Ranger 战术步枪', short: 'Ranger', cls: 'rifle', price: 3100,
    dmg: 33, rpm: 666, auto: true, mag: 30, reserve: 90, reload: 2.3,
    spread: 0.0085, moveSpread: 0.026, bloom: 0.005, bloomMax: 0.05,
    recoilUp: 0.0085, recoilSide: 0.004, killReward: 300,
    range: 75, falloffStart: 35, falloffEnd: 75, minDmgFactor: 0.78,
    headMult: 2.5, moveSpeed: 0.97, noise: 32,
    desc: '射速更快、后坐力更小，适合中远距离连发。',
  },
  longbow: {
    id: 'longbow', name: 'Longbow 狙击枪', short: 'Longbow', cls: 'sniper', price: 4750,
    dmg: 140, rpm: 40, auto: false, mag: 5, reserve: 25, reload: 3.0,
    spread: 0.0012, unscopedSpread: 0.085, moveSpread: 0.045, bloom: 0.025, bloomMax: 0.08,
    recoilUp: 0.05, recoilSide: 0.01, killReward: 150,
    range: 120, falloffStart: 120, falloffEnd: 120, minDmgFactor: 1,
    headMult: 2.0, moveSpeed: 0.88, scopedMoveSpeed: 0.52, boltTime: 1.15,
    scope: true, scopeFov: 30, noise: 55,
    desc: '栓动狙击枪，右键开镜。躯干一击致命（护甲后 105），未开镜时极不精准。',
  },
  breacher: {
    id: 'breacher', name: 'Breacher 霰弹枪', short: 'Breacher', cls: 'shotgun', price: 1100,
    dmg: 13, pellets: 8, rpm: 75, auto: false, mag: 6, reserve: 24, reload: 2.8,
    spread: 0.070, moveSpread: 0.008, bloom: 0.012, bloomMax: 0.04,
    recoilUp: 0.036, recoilSide: 0.01, killReward: 900,
    range: 22, falloffStart: 5, falloffEnd: 18, minDmgFactor: 0.22,
    headMult: 1.5, moveSpeed: 0.95, noise: 40,
    desc: '泵动霰弹枪，近距离毁灭性伤害；击杀奖励 $900。',
  },
  knife: {
    id: 'knife', name: '战术匕首', short: '匕首', cls: 'knife', price: 0,
    dmg: 55, rpm: 130, auto: false, mag: 0, reserve: 0, reload: 0,
    spread: 0, moveSpread: 0, bloom: 0, bloomMax: 0,
    recoilUp: 0.01, recoilSide: 0.004, killReward: ECONOMY.KNIFE_KILL_REWARD,
    range: 2.1, falloffStart: 2.1, falloffEnd: 2.1, minDmgFactor: 1,
    headMult: 1, moveSpeed: 1.08, noise: 4, melee: true,
    desc: '轻便近战武器。左键挥砍，击杀奖励 $1500。',
  },
};

export const GRENADES = {
  he: {
    id: 'he', name: '高爆手雷', short: '高爆', price: 300, key: '4', fuse: 1.65,
    radius: 7.0, maxDamage: 82, color: 0x3d4a3f, band: 0xff7b3a, css: '#ff8b4a',
    desc: '延时爆炸，范围伤害，适合逼退与收割。',
  },
  flash: {
    id: 'flash', name: '闪光弹', short: '闪光', price: 200, key: '5', fuse: 1.45,
    radius: 28, color: 0xc9ced6, band: 0x7fe3ff, css: '#8fe9ff',
    desc: '致盲视线内面向它的敌人（隔墙无效，无友伤）。',
  },
  smoke: {
    id: 'smoke', name: '烟雾弹', short: '烟雾', price: 300, key: '6', fuse: 1.5,
    radius: 3.4, duration: 14, color: 0x77818c, band: 0xd7ecff, css: '#c7d8e6',
    desc: '生成持续 14 秒的烟幕，阻挡双方 bot 视野。',
  },
  molotov: {
    id: 'molotov', name: '燃烧瓶', short: '燃烧', price: 400, key: '7', fuse: 1.6,
    radius: 3.3, duration: 7, dps: 28, color: 0x5c341c, band: 0xff9a35, css: '#ffa044',
    desc: '落地形成 7 秒火区，持续灼烧范围内的敌人。',
  },
};

export const GRENADE_ORDER = ['he', 'flash', 'smoke', 'molotov'];

export const EQUIPMENT = {
  armor: { id: 'armor', name: '防弹护甲', price: 650, desc: '护甲 100：吸收 25% 躯干伤害（不防爆头）。' },
  kit:   { id: 'kit', name: '拆弹器', price: 400, desc: '仅防守方可购买，拆弹时间由 10 秒缩短为 5 秒。' },
};

// Buy menu categories. `items` reference WEAPONS / EQUIPMENT / GRENADES ids.
export const BUY_CATEGORIES = [
  { id: 'pistol',  name: '手枪',      en: 'PISTOLS',  items: ['p9', 'deagle'] },
  { id: 'smg',     name: '冲锋枪',    en: 'SMG',      items: ['viper'] },
  { id: 'rifle',   name: '步枪',      en: 'RIFLES',   items: ['vandal', 'ranger'] },
  { id: 'sniper',  name: '狙击枪',    en: 'SNIPER',   items: ['longbow'] },
  { id: 'shotgun', name: '霰弹枪',    en: 'SHOTGUN',  items: ['breacher'] },
  { id: 'gear',    name: '护甲 / 拆弹器', en: 'GEAR', items: ['armor', 'kit'] },
  { id: 'nades',   name: '投掷物',    en: 'GRENADES', items: ['he', 'flash', 'smoke', 'molotov'] },
];

export const BOT_NAMES = {
  blue: ['夜枭', '磐石', '流光', '北风'],
  red: ['赤狐', '铁砧', '幽影', '烈焰', '孤狼'],
};

export const PLAYER_NAME = '游隼';

export const DIFFICULTY = {
  // Bot accuracy and reaction tuning. Deliberately fair: no instant lock-on.
  // Bots need ~0.4-0.6s to react, track moving targets with a short lag and
  // their aim wobble takes 1.5-2.5s to settle, so opening shots often miss.
  reactionMin: 0.4,
  reactionMax: 0.65,
  turnRateMin: 4.0,
  turnRateMax: 5.8,
  aimErrorStart: 0.22,
  aimErrorSettle: 0.06,
  aimErrorDecay: 0.85,
  moveSpeed: 5.05,
  fireBurstMin: 3,
  fireBurstMax: 4,
};

// Preset difficulty levels selected before a match starts. Each preset only
// scales bot skill parameters; everything else (economy, weapons, map) is
// identical so the rules stay consistent across levels.
export const DIFFICULTY_PRESETS = Object.freeze({
  recruit: {
    id: 'recruit', name: '新兵', en: 'RECRUIT',
    desc: 'Bot 反应更慢、瞄准更抖，适合熟悉地图与操作。',
    reactionMul: 1.35, aimErrMul: 1.3, turnMul: 0.85, settleMul: 1.25, burstMul: 1.15,
    nadeChance: 0.55,
  },
  veteran: {
    id: 'veteran', name: '老兵', en: 'VETERAN',
    desc: '标准 5v5 对抗强度，Bot 公平但不会手下留情。',
    reactionMul: 1.0, aimErrMul: 1.0, turnMul: 1.0, settleMul: 1.0, burstMul: 1.0,
    nadeChance: 0.8,
  },
  elite: {
    id: 'elite', name: '精英', en: 'ELITE',
    desc: 'Bot 反应更快、点射更短更准，会频繁使用投掷物。',
    reactionMul: 0.78, aimErrMul: 0.78, turnMul: 1.15, settleMul: 0.8, burstMul: 0.85,
    nadeChance: 1.0,
  },
});
export const DIFFICULTY_ORDER = Object.freeze(['recruit', 'veteran', 'elite']);
export function difficultyPreset(id) {
  return DIFFICULTY_PRESETS[id] || DIFFICULTY_PRESETS.veteran;
}

export function fmtMoney(n) {
  return '$' + Math.max(0, Math.round(n)).toLocaleString('en-US');
}

export function fmtTime(sec) {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

export function otherSide(side) { return side === 'attack' ? 'defend' : 'attack'; }
export function otherTeam(team) { return team === 'blue' ? 'red' : 'blue'; }
