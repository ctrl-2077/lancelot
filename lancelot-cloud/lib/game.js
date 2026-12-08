// Server-side use of the real game engine: derived stats, power score, arena
// snapshot and the plausibility checks applied to every uploaded save.
'use strict';
global.DATA = require('../game/data.js');
const DATA = global.DATA;
const Engine = require('../game/engine.js');

const POWER_REF_STAGE = 50; // power is always measured against the same stage so scores compare

function analyze(save) {
  const copy = JSON.parse(JSON.stringify(save));
  Engine.load(copy);
  const S = Engine.S, D = Engine.D;
  const cls = DATA.CLASSES[S.cls];
  return {
    power: Math.round(Engine.powerOf(D, POWER_REF_STAGE)),
    snapshot: {
      cls: S.cls, level: S.level, bestG: S.bestG,
      atk: D.atk, maxHp: D.maxHp, armor: D.armor, critC: D.critC, critD: D.critD, aspd: D.aspd,
      ls: D.ls, dodge: D.dodge, skillPow: D.skillPow, cdr: D.cdr, regen: D.regen, fx: D.fx || {},
      skills: cls.skills.map(sk => ({ id: sk.id, r: S.skills[sk.id] || 0 })), passive: S.passive || 0,
      gear: Object.entries(S.equip).filter(([, it]) => it).map(([slot, it]) => ({ slot, icon: it.icon, r: it.rarity, up: it.up, name: String(it.name).slice(0, 60) })),
    },
  };
}

// Expected world-boss damage ceiling over a fight of `sec` seconds (generous on purpose)
function damageCeiling(snap, sec) {
  if (!snap) return 0;
  const crit = Math.min(1, snap.critC / 100);
  const dps = snap.atk * snap.aspd * (1 + crit * (snap.critD / 100 - 1));
  const fx = snap.fx || {}; // set / unique effects that raise boss damage
  const fxMult = (1 + (fx.bossDmg || 0)) * (1 + (fx.echo || 0) * 0.5) * (1 + (fx.execute || 0) * 0.35) * (1 + (fx.lastStand || 0) * 0.5) * (1 + (fx.thorns || 0) * 0.3);
  return dps * sec * (2 + snap.skillPow * 2.5) * 1.5 * fxMult;
}

function soulsSpent(talents) {
  let total = 0;
  for (const t of DATA.TALENTS) for (let r = 0; r < (talents[t.id] || 0); r++) total += t.cost(r);
  return total;
}

function summarize(save, now) {
  const st = save.stats || {};
  return {
    level: save.level | 0, bestG: save.bestG | 0, maxG: save.maxG | 0, ascensions: save.ascensions | 0,
    soulsTotal: (save.souls || 0) + soulsSpent(save.talents || {}), gems: save.gems || 0,
    playTime: st.playTime || 0, kills: st.kills || 0, cls: save.cls, savedAt: now,
    towerBest: ((save.tower || {}).best) | 0, towerSeason: String((save.tower || {}).season || ''), towerSeasonBest: ((save.tower || {}).sbest) | 0,
  };
}

// Public profile stored with the account: only cosmetics the save really unlocked are kept
function profileOf(save) {
  const p = save.profile || {}, u = Engine.profileUnlocks(save);
  const bio = String(p.bio || '').replace(/[<>\u0000-\u001f]/g, '').slice(0, 80);
  return {
    avatar: u.avatars.includes(p.avatar) ? p.avatar : 'c:' + save.cls,
    frame: u.frames.includes(p.frame) ? p.frame : 'basic',
    badge: u.badges.includes(p.badge) ? p.badge : '',
    title: u.titles.includes(p.title) ? p.title : '',
    bio,
    stats: { kills: (save.stats || {}).kills | 0, bosses: (save.stats || {}).bosses | 0, dungeons: (save.stats || {}).dungeons | 0, worldboss: (save.stats || {}).worldboss | 0,
      uniques: Object.keys(save.uniques || {}).length, pets: Object.keys((save.pets || {}).owned || {}).length, ach: Object.keys(save.ach || {}).length, sets: DATA.setsDone(save) },
    pet: (save.pets || {}).active || null,
  };
}

const num = (v, min = 0) => typeof v === 'number' && isFinite(v) && v >= min;

// Returns a list of human-readable reasons; empty list means the save is accepted.
function validate(save, prev, ctx) {
  const R = [];
  if (!save || typeof save !== 'object') return ['Sauvegarde illisible.'];
  if (!DATA.CLASSES[save.cls]) R.push('Classe inconnue.');
  for (const k of ['level', 'bestG', 'maxG', 'g', 'gold', 'gems', 'souls', 'keys', 'potions', 'statPts', 'skillPts', 'ascensions']) {
    if (!num(save[k])) R.push(`Valeur invalide : ${k}.`);
  }
  if (R.length) return R;
  if (!Number.isInteger(save.level) || save.level > 5000) R.push('Niveau impossible.');
  if (save.g > save.maxG + 1 || save.maxG > save.bestG + 1) R.push('Étapes incohérentes.');

  // Items: every roll must be inside what the game can generate
  const cap = 30 + Math.min(save.bagUp || 0, 11) * 6;
  const inv = Array.isArray(save.inv) ? save.inv : [];
  if (inv.length > cap + 1) R.push('Inventaire trop grand.');
  const items = inv.concat(Object.values(save.equip || {}).filter(Boolean));
  const ilvlMax = save.bestG + 3;
  for (const it of items) {
    const rar = DATA.RARITIES[it.rarity];
    if (!rar || !Number.isInteger(it.rarity)) { R.push('Rareté d\'objet invalide.'); break; }
    if (!num(it.ilvl, 0) || it.ilvl > ilvlMax) { R.push(`Objet de niveau ${it.ilvl} impossible à l'étape ${save.bestG}.`); break; }
    if (!Number.isInteger(it.up) || it.up < 0 || it.up > DATA.BAL.upgradeMax) { R.push('Amélioration d\'objet invalide.'); break; }
    if (it.q !== undefined && (!num(it.q) || it.q > 1.081 || it.q < 0.919)) { R.push('Qualité d\'objet invalide.'); break; }
    if (!DATA.SLOTS.some(s => s.id === it.slot)) { R.push('Emplacement d\'objet invalide.'); break; }
    if (!Array.isArray(it.affixes) || it.affixes.length !== rar.affixes) { R.push('Nombre de bonus d\'objet invalide.'); break; }
    if (it.set !== undefined && (!DATA.SETS[it.set] || it.rarity < 3)) { R.push('Pièce d\'ensemble invalide.'); break; }
    if (it.uniq !== undefined) { const U = DATA.UNIQUES[it.uniq]; if (!U || U.slot !== it.slot || it.rarity < 4 || it.ilvl < U.min) { R.push('Objet unique invalide.'); break; } }
    const seen = new Set();
    for (const a of it.affixes) {
      const A = DATA.AFFIXES[a.k];
      if (!A || seen.has(a.k) || !num(a.v)) { R.push('Bonus d\'objet inconnu.'); break; }
      seen.add(a.k);
      const max = A.v(it.ilvl) * rar.mult;
      if (a.v > (A.fmt === 'flat' ? Math.round(max) + 1 : max + 0.051)) { R.push(`Bonus « ${A.name} » trop élevé.`); break; }
    }
    if (R.length) break;
  }

  // Skill and stat points cannot exceed what levels grant
  const cls = DATA.CLASSES[save.cls];
  if (cls) {
    const talents = save.talents || {};
    for (const t of DATA.TALENTS) if ((talents[t.id] || 0) > t.max) R.push(`Talent ${t.name} au-delà du maximum.`);
    const ranks = cls.skills.reduce((a, sk) => a + ((save.skills || {})[sk.id] || 0), 0) + (save.passive || 0);
    let mSpent = 0;
    for (const nd of DATA.MASTERY) { const r = (save.mastery || {})[nd.id] || 0; if (!Number.isInteger(r) || r < 0 || r > nd.max) { R.push('Maîtrise invalide.'); break; } for (let k = 0; k < r; k++) mSpent += DATA.masteryCost(nd, k); }
    if (ranks + mSpent + save.skillPts > save.level + (talents.mastery || 0) + 1) R.push('Points de compétence en trop.');
    for (const id in ((save.pets || {}).owned || {})) { const o = save.pets.owned[id]; if (!DATA.PETS.some(p => p.id === id) || !Number.isInteger(o.lvl) || o.lvl < 1 || o.lvl > DATA.PET_MAX || !Number.isInteger(o.stars) || o.stars < 1 || o.stars > 5) { R.push('Familier invalide.'); break; } }
    const alloc = Object.values(save.alloc || {}).reduce((a, v) => a + (num(v) ? v : 1e9), 0);
    if (alloc + save.statPts > (save.level - 1) * DATA.BAL.statPointsPerLevel) R.push('Points de caractéristique en trop.');
  }

  // Rate checks against the last accepted save (light validation, generous margins).
  // They are "soft": a legit player can trip them (clock change, long offline session), so they never flag an account.
  const hardCount = R.length;
  const cur = summarize(save, ctx.now);
  const elapsedSec = Math.max(0, (ctx.now - prev.savedAt) / 1000);
  const elapsedMin = elapsedSec / 60;
  if (cur.playTime - prev.playTime > elapsedSec * 1.05 + 120) R.push('Temps de jeu supérieur au temps écoulé.');
  if (cur.kills - prev.kills > elapsedSec * 3 + 200) R.push('Trop de monstres vaincus pour le temps écoulé.');
  if (cur.bestG - prev.bestG > 10 + elapsedMin * 4) R.push('Progression d\'étapes trop rapide.');
  if (cur.level - prev.level > 10 + elapsedMin * 5) R.push('Gain de niveaux trop rapide.');
  const dAsc = cur.ascensions - prev.ascensions;
  if (dAsc < 0) R.push('Nombre d\'Ascensions en baisse.');
  if (dAsc > 1 + elapsedMin / 8) R.push('Trop d\'Ascensions pour le temps écoulé.');
  const soulCap = Math.max(0, dAsc) * DATA.BAL.souls(Math.max(cur.bestG, prev.bestG)) + 1;
  if (cur.soulsTotal - prev.soulsTotal > soulCap) R.push('Éclats d\'âme impossibles.');
  if (cur.gems - prev.gems > 200 + elapsedMin * 3 + (ctx.gemGrants || 0)) R.push('Gain de gemmes impossible.');
  if (cur.towerBest - (prev.towerBest || 0) > 15 + elapsedMin * 3) R.push('Progression dans la Tour trop rapide.');
  R.hard = R.slice(0, hardCount);
  return R;
}

function baselineSummary(now) {
  return { level: 1, bestG: 1, maxG: 1, ascensions: 0, soulsTotal: 0, gems: 0, playTime: 0, kills: 0, cls: null, savedAt: now };
}

module.exports = { profileOf, DATA, Engine, analyze, summarize, validate, baselineSummary, damageCeiling, POWER_REF_STAGE };
