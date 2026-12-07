// Asynchronous PvP: the server simulates a duel between two hero snapshots with a
// seeded RNG, so results can't be forged by the client. Elo rating per season.
'use strict';
const { DATA } = require('./game.js');

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const PVP_HP = 6;          // heroes are far tougher in PvP so fights last
const MAX_TIME = 60;       // seconds, then the hero with the higher % hp wins
const STEP = 0.1;

function fighter(snap, name) {
  const cls = DATA.CLASSES[snap.cls];
  const skills = cls.skills.map((sk, i) => {
    const r = (snap.skills.find(s => s.id === sk.id) || {}).r || 0;
    return { sk, r, cd: 1.5 + i * 0.8 };
  }).filter(s => s.r > 0);
  return { name, cls: snap.cls, s: snap, hp: snap.maxHp * PVP_HP, max: snap.maxHp * PVP_HP, atkT: 0.5, shield: 0, skills, dots: [] };
}

function simulate(snapA, snapB, nameA, nameB, seed) {
  const R = rng(seed);
  const A = fighter(snapA, nameA), B = fighter(snapB, nameB);
  const log = [];
  const K = DATA.BAL.armorK(Math.max(20, Math.min(snapA.bestG, snapB.bestG)));
  const dr = f => Math.min(0.75, f.s.armor / (f.s.armor + K));
  function hit(att, def, mult, t, kind) {
    if (R() * 100 < def.s.dodge && kind === 'hit') { log.push({ t: +t.toFixed(2), a: att === A ? 0 : 1, dodge: 1 }); return; }
    let dmg = att.s.atk * mult * (0.9 + R() * 0.2);
    const crit = R() * 100 < att.s.critC;
    if (crit) dmg *= att.s.critD / 100;
    dmg *= 1 - dr(def);
    if (def.shield > 0) { const ab = Math.min(def.shield, dmg); def.shield -= ab; dmg -= ab; }
    def.hp -= dmg;
    if (att.s.ls > 0) att.hp = Math.min(att.max, att.hp + dmg * att.s.ls / 100);
    if (log.length < 400) log.push({ t: +t.toFixed(2), a: att === A ? 0 : 1, d: Math.round(dmg), c: crit ? 1 : 0, k: kind });
  }
  let t = 0;
  for (; t < MAX_TIME && A.hp > 0 && B.hp > 0; t += STEP) {
    for (const [me, foe] of [[A, B], [B, A]]) {
      if (me.hp <= 0 || foe.hp <= 0) continue;
      me.atkT -= STEP;
      if (me.atkT <= 0) { me.atkT += 1 / me.s.aspd; hit(me, foe, 1, t, 'hit'); }
      for (const s of me.skills) {
        s.cd -= STEP; if (s.cd > 0) continue;
        s.cd = s.sk.cd * (1 - (me.s.cdr || 0) / 100);
        const sp = me.s.skillPow;
        if (s.sk.kind === 'nuke') hit(me, foe, s.sk.pow(s.r) * sp, t, 'skill');
        else if (s.sk.kind === 'multi') for (let i = 0; i < s.sk.hits; i++) hit(me, foe, s.sk.pow(s.r) * sp, t, 'skill');
        else if (s.sk.kind === 'shield') { me.shield = me.max * s.sk.pow(s.r) * Math.min(2, sp) / PVP_HP; log.push({ t: +t.toFixed(2), a: me === A ? 0 : 1, sh: Math.round(me.shield) }); }
        else if (s.sk.kind === 'heal') { const h = me.max * s.sk.pow(s.r) * Math.min(2, sp) / PVP_HP; me.hp = Math.min(me.max, me.hp + h); log.push({ t: +t.toFixed(2), a: me === A ? 0 : 1, h: Math.round(h) }); }
        else if (s.sk.kind === 'buff') log.push({ t: +t.toFixed(2), a: me === A ? 0 : 1, b: s.sk.id });
      }
    }
  }
  const pa = A.hp / A.max, pb = B.hp / B.max;
  const winner = A.hp > 0 && B.hp <= 0 ? 0 : B.hp > 0 && A.hp <= 0 ? 1 : pa >= pb ? 0 : 1;
  return { winner, duration: +Math.min(t, MAX_TIME).toFixed(1), hpA: Math.max(0, Math.round(A.hp)), hpB: Math.max(0, Math.round(B.hp)), maxA: Math.round(A.max), maxB: Math.round(B.max), log };
}

function elo(ra, rb, scoreA, k = 32) {
  const ea = 1 / (1 + Math.pow(10, (rb - ra) / 400));
  const delta = Math.round(k * (scoreA - ea));
  return { a: ra + delta, b: rb - delta, delta };
}

const RANKS = [
  { min: 0, name: 'Bronze' }, { min: 1100, name: 'Argent' }, { min: 1250, name: 'Or' },
  { min: 1400, name: 'Platine' }, { min: 1550, name: 'Diamant' }, { min: 1700, name: 'Maître' }, { min: 1900, name: 'Légende' },
];
const rankOf = r => RANKS.filter(x => r >= x.min).pop().name;

module.exports = { simulate, elo, rankOf, RANKS };
