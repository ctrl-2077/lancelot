// ============================================================================
// ENGINE — pure game logic (no DOM). Emits events consumed by render/ui.
// ============================================================================
const Engine = (() => {
  const D = (typeof DATA !== 'undefined') ? DATA : require('./data.js');
  const { BAL, RARITIES, SLOTS, CLASSES, MONSTERS, ZONES, AFFIXES, ICONS, BASES, PREFIX, SUFFIX, ICON16, X, SETS, UNIQUES } = D;
  const SAVE_VERSION = 3;
  const listeners = [];
  const on = fn => listeners.push(fn);
  const emit = (type, p = {}) => { for (const fn of listeners) { try { fn(type, p); } catch (e) { console.error('listener', type, e); } } };

  const rnd = (a, b) => a + Math.random() * (b - a);
  const rint = (a, b) => Math.floor(rnd(a, b + 1));
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const now = () => Date.now();

  const SUFX = ['', ' k', ' M', ' Md', ' B', ' Bd', ' T', ' Td', ' Q', ' Qd'];
  function fmt(n) {
    if (!isFinite(n)) return '∞';
    const neg = n < 0; n = Math.abs(n);
    let s;
    if (n < 1000) s = n < 10 && n % 1 ? n.toFixed(1).replace('.', ',') : String(Math.floor(n));
    else {
      const e = Math.floor(Math.log10(n) / 3);
      if (e < SUFX.length) { const v = n / Math.pow(1000, e); s = (v < 100 ? v.toFixed(v < 10 ? 2 : 1) : Math.floor(v)).toString().replace('.', ',') + SUFX[e]; }
      else s = n.toExponential(2).replace('.', ',');
    }
    return (neg ? '−' : '') + s;
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    if (h) return `${h} h ${String(m).padStart(2, '0')} min`;
    if (m) return `${m} min ${String(s).padStart(2, '0')} s`;
    return `${s} s`;
  }

  // ------------------------------------------------------------------ state
  let S = null;    // persistent state
  let Dd = null;   // derived stats
  let C = null;    // combat runtime

  function newState(name, cls) {
    return {
      v: SAVE_VERSION, name: name || 'Lancelot', cls, created: now(), lastSave: now(), lastTick: now(),
      level: 1, xp: 0, statPts: 0, alloc: { str: 0, def: 0, vit: 0, int: 0, luk: 0 },
      skillPts: 0, skills: {}, passive: 0,
      gold: 0, gems: 0, souls: 0, keys: 0, potions: 2, mats: ZONES.map(() => 0),
      inv: [], equip: { weapon: null, helm: null, armor: null, boots: null, amulet: null, ring: null },
      bagUp: 0, gatherUp: 0, itemSeq: 1, train: { atk: 0, hp: 0, gold: 0 },
      g: 1, maxG: 1, bestG: 1, stageKills: 0, retreatUntil: 0,
      autoPush: true, autoSkills: true, autoEquip: true, autoSell: 0, autoStat: false,
      quests: { next: 0, active: [] }, ach: {},
      stats: { kills: 0, bosses: 0, crits: 0, goldTotal: 0, fusions: 0, upMax: 0, dungeons: 0, worldboss: 0, found: -1, equips: 0, statSpent: 0, skillUps: 0, upgrades: 0, deaths: 0, playTime: 0 },
      bestiary: {}, collection: {}, uniques: {}, setsFound: {}, zonesSeen: { 0: 1 },
      ascensions: 0, talents: {}, boosts: { xp: 0, gold: 0 },
      worldBossNext: now() + 5 * 60 * 1000, keyRegenAt: now(),
      gatherAcc: ZONES.map(() => 0),
      unlocked: {}, seenTips: {},
      settings: { sfx: 0.55, music: 0.25, offlineCap: 8, shake: true, flashes: true, dmgNumbers: true, particles: 'high', showPet: true, lootToast: 0, confirmSell: true, fps: 60, uiScale: 100, chat: true },
      mastery: {}, pets: { owned: {}, active: null }, eggs: 0, eggZones: {},
      daily: { day: '', list: [], chest: false }, login: { last: '', streak: 0, claimed: true, total: 0 },
      tower: { best: 0, season: '', sbest: 0 }, exped: { day: '', missions: [], slots: [] },
      profile: { avatar: 'c:' + cls, frame: 'basic', badge: '', title: 'novice', bio: '' }, cosmetics: {}, seenVersion: '', hist: [],
    };
  }

  // Older saves: fill missing fields so a new version never breaks an old player
  function migrate(s) {
    const base = newState(s.name, s.cls);
    const fill = (dst, src) => { for (const k in src) { if (dst[k] === undefined) dst[k] = src[k]; else if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && typeof dst[k] === 'object') fill(dst[k], src[k]); } };
    fill(s, base);
    for (const it of [...(s.inv || []), ...Object.values(s.equip || {})]) if (it && it.ilvl < 1) it.ilvl = 1; // items from an old drop bug (level 0)
    if (!Array.isArray(s.mats) || s.mats.length < ZONES.length) s.mats = ZONES.map((_, i) => (s.mats && s.mats[i]) || 0);
    if (!Array.isArray(s.gatherAcc)) s.gatherAcc = ZONES.map(() => 0);
    s.v = SAVE_VERSION;
    return s;
  }

  // ------------------------------------------------------------------ zones & stages
  const zoneIdx = g => Math.min(ZONES.length - 1, Math.floor((g - 1) / 10));
  const stageOf = g => ((g - 1) % 10) + 1;
  const isBossStage = g => stageOf(g) === 10;
  const stageLabel = g => g > 90 ? `Abysse ${Math.floor((g - 91) / 10) + 1}-${stageOf(g)}` : `${zoneIdx(g) + 1}-${stageOf(g)}`;
  const zoneCleared = z => S.bestG > (z + 1) * 10;

  // ------------------------------------------------------------------ talents & achievements
  const tal = id => (S.talents[id] || 0);
  function achBonus() {
    const b = { dmg: 0, hp: 0, gold: 0, xp: 0, mf: 0, critD: 0 };
    for (const a of D.ACH) if (S.ach[a.id]) for (const k in a.bonus) b[k] += a.bonus[k];
    // bestiary mastery: each monster with 100+ kills gives +0.5 % dmg
    for (const id in S.bestiary) if (S.bestiary[id] >= 100) b.dmg += 0.5;
    // collection: each slot×rarity discovered gives +0.4 % gold
    b.gold += Object.keys(S.collection).length * 0.4;
    return b;
  }

  // ------------------------------------------------------------------ derived stats
  function itemMain(it) {
    const r = RARITIES[it.rarity].mult, i = it.ilvl, up = 1 + 0.12 * it.up, q = it.q || 1;
    switch (it.slot) {
      case 'weapon': return { atk: BAL.itemAtk(i) * r * up * q };
      case 'armor': return { hp: BAL.itemHp(i) * r * up * q, armor: BAL.itemDef(i) * r * up * q };
      case 'helm': return { hp: BAL.itemHp(i) * 0.6 * r * up * q, armor: BAL.itemDef(i) * 0.5 * r * up * q };
      case 'boots': return { hp: BAL.itemHp(i) * 0.35 * r * up * q, armor: BAL.itemDef(i) * 0.6 * r * up * q };
      case 'amulet': return { dmg: 4 * r * up * q };
      case 'ring': return { critC: 1.6 * r * up * q };
    }
    return {};
  }

  function setPieces(eq) { const n = {}; for (const slot in eq) { const it = eq[slot]; if (it && it.set && SETS[it.set]) n[it.set] = (n[it.set] || 0) + 1; } return n; }
  function computeStats(equipOverride) {
    const cls = CLASSES[S.cls];
    const eq = equipOverride || S.equip;
    const L = S.level;
    const st = {};
    for (const k of ['str', 'def', 'vit', 'int', 'luk']) st[k] = cls.base[k] + cls.growth[k] * (L - 1) + (S.alloc[k] || 0);
    const s = { atkFlat: 0, armor: 0, hpFlat: 0, dmg: 0, critC: 0, critD: 0, aspd: 0, hpPct: 0, gold: 0, xp: 0, ls: 0, mf: 0, cdr: 0, regen: 0, dodge: 0, skillPow: 0, armorPct: 0 };
    for (const slot in eq) {
      const it = eq[slot]; if (!it) continue;
      const m = itemMain(it);
      s.atkFlat += m.atk || 0; s.armor += m.armor || 0; s.hpFlat += m.hp || 0; s.dmg += m.dmg || 0; s.critC += m.critC || 0;
      for (const a of it.affixes) {
        if (st[a.k] !== undefined) st[a.k] += a.v * (1 + 0.06 * it.up); else s[a.k] += a.v * (1 + 0.06 * it.up);
      }
    }
    // sets (pieces counted on what is equipped) and unique legendaries
    const fx = {}, addFx = o => { for (const k in o) fx[k] = k === 'firstStrike' || k === 'rebirth' ? Math.max(fx[k] || 0, o[k]) : (fx[k] || 0) + o[k]; };
    const addSt = o => { for (const k in o) { if (s[k] === undefined) s[k] = 0; s[k] += o[k]; } };
    const pieces = setPieces(eq);
    for (const id in pieces) for (const [n, st0, fx0] of SETS[id].b) if (pieces[id] >= n) { addSt(st0); if (fx0) addFx(fx0); }
    for (const slot in eq) { const u = eq[slot] && eq[slot].uniq && UNIQUES[eq[slot].uniq]; if (u) { if (u.st) addSt(u.st); if (u.fx) addFx(u.fx); } }
    masteryStats(addSt, addFx); petBonus(addSt);
    if (S.passive) cls.passive.apply(s, S.passive);
    const ab = achBonus();
    const prim = st[cls.primary];
    const baseAtk = (6 + L * 1.6) * cls.atkMult;
    const tPow = Math.pow(1.2, tal('power')), tVig = Math.pow(1.2, tal('vigor'));
    const out = { st, fx, pieces };
    out.atk = (baseAtk + s.atkFlat * cls.atkMult) * (1 + prim * 0.015) * (1 + (s.dmg + ab.dmg) / 100) * (1 + S.train.atk * 0.06) * tPow;
    out.maxHp = (70 + L * 14 + st.vit * 8 + s.hpFlat) * cls.hpMult * (1 + st.vit * 0.005 + (s.hpPct + ab.hp) / 100) * (1 + S.train.hp * 0.06) * tVig;
    out.armor = (s.armor + st.def * 1.5) * (1 + s.armorPct / 100);
    out.critC = clamp(5 + st.luk * 0.1 + s.critC, 0, 75);
    out.critD = 150 + st.luk * 0.3 + s.critD + ab.critD;
    out.aspd = cls.aspd * (1 + clamp(s.aspd + tal('haste') * 4, 0, 200) / 100);
    out.ls = clamp(s.ls, 0, 25);
    out.dodge = clamp(s.dodge + st.luk * 0.04, 0, 40);
    out.regen = 0.4 + s.regen;
    out.skillPow = 1 + st.int * 0.005 + s.skillPow;
    out.cdr = clamp(s.cdr + st.int * 0.05, 0, 40);
    out.goldPct = st.luk * 0.5 + s.gold + ab.gold + tal('fortune') * 25 + S.train.gold * 4;
    out.xpPct = s.xp + ab.xp + tal('wisdom') * 20;
    out.mf = st.luk * 0.4 + s.mf + ab.mf + tal('luck') * 15;
    return out;
  }
  function recompute() {
    Dd = computeStats();
    if (C && C.hero) C.hero.hp = Math.min(C.hero.hp, Dd.maxHp);
    emit('stats');
    return Dd;
  }
  const drAt = (armor, g) => clamp(armor / (armor + BAL.armorK(g)), 0, 0.8);
  // Comparable power score used by auto-equip and tooltips
  function powerOf(d, g) {
    const off = d.atk * d.aspd * (1 + d.critC / 100 * (d.critD / 100 - 1)) * (1 + d.skillPow * 0.25);
    const ehp = d.maxHp / (1 - drAt(d.armor, g)) / (1 - d.dodge / 100) * (1 + d.ls / 20);
    return off * Math.sqrt(ehp);
  }
  function scoreWith(item) {
    const eq = Object.assign({}, S.equip); eq[item.slot] = item;
    return powerOf(computeStats(eq), S.g);
  }
  function compare(item) {
    const cur = S.equip[item.slot];
    const a = Dd, eq = Object.assign({}, S.equip); eq[item.slot] = item;
    const b = computeStats(eq);
    return { cur, before: a, after: b, delta: powerOf(b, S.g) / powerOf(a, S.g) - 1 };
  }

  // ------------------------------------------------------------------ items
  function rollRarity(mf, minR = 0, boost = 1) {
    const w = RARITIES.map((r, i) => i < minR ? 0 : r.w * Math.pow(1 + mf / 100, i / 2) * (i >= 2 ? boost : 1));
    let t = w.reduce((a, b) => a + b, 0) * Math.random();
    for (let i = 0; i < w.length; i++) { t -= w[i]; if (t <= 0) return i; }
    return minR;
  }
  function makeItem(ilvl, rarity, slot, fam, opt = {}) {
    const U = opt.uniq && UNIQUES[opt.uniq];
    if (U) { slot = U.slot; fam = U.fam || U.slot; rarity = Math.max(4, rarity); }
    slot = slot || pick(SLOTS).id;
    if (slot === 'weapon') fam = fam || CLASSES[S.cls].weapon;
    else fam = slot;
    const tier = clamp(Math.floor((ilvl - 1) / 10), 0, 9);
    const keys = Object.keys(AFFIXES);
    const affixes = [];
    const nAff = RARITIES[rarity].affixes;
    const rm = RARITIES[rarity].mult;
    while (affixes.length < nAff) {
      const k = pick(keys); if (affixes.some(a => a.k === k)) continue;
      affixes.push({ k, v: rollAffix(k, ilvl, rm) });
    }
    const base = BASES[fam][tier];
    const pre = affixes.length ? PREFIX[affixes[0].k] : '';
    const pool = ICON16[fam];
    let name = base + (pre ? ' ' + adjAgree(pre, base) : '') + SUFFIX[rarity], icon = X(pool[Math.floor(Math.random() * pool.length)]);
    const set = opt.set && SETS[opt.set] ? opt.set : null;
    if (set) { name = `${base} ${SETS[set].of}`; icon = X(pool[(SETS[set].z * 5 + 3) % pool.length]); }
    if (U) { name = U.name; icon = X(U.icon); }
    const it = { id: S.itemSeq++, slot, fam, rarity, ilvl, up: 0, q: rnd(0.92, 1.08), name, affixes, icon, req: Math.max(1, Math.floor(ilvl * 0.85) - 2), isNew: true, lock: false };
    if (set) it.set = set;
    if (U) { it.uniq = opt.uniq; S.uniques[opt.uniq] = (S.uniques[opt.uniq] || 0) + 1; emit('uniqueFound', { item: it }); }
    if (set) { const k = set + ':' + slot; if (!S.setsFound[k]) S.setsFound[k] = 1; }
    const ck = slot + ':' + rarity;
    if (!S.collection[ck]) { S.collection[ck] = 1; emit('collection', { item: it }); }
    if (rarity > S.stats.found) S.stats.found = rarity;
    return it;
  }
  // Loot from monsters: chance to become a set piece (elites/bosses of the region) or a unique legendary
  function lootItem(ilvl, rarity, src, z) {
    const setId = Object.keys(SETS).find(k => SETS[k].z === z);
    const setChance = { normal: 0.006, elite: 0.15, boss: 0.22, crypt: 0.4 }[src] || 0;
    if (setId && Math.random() < setChance * (1 + Dd.mf / 500)) {
      // bad-luck protection: favour the pieces of this set the player has never found
      const missing = SLOTS.map(x => x.id).filter(sl => !S.setsFound[setId + ':' + sl]);
      const slot = missing.length && Math.random() < 0.6 ? pick(missing) : null;
      return makeItem(ilvl, Math.max(3, rarity), slot, null, { set: setId });
    }
    if (rarity >= 4 && Math.random() < 0.22) {
      const cands = Object.keys(UNIQUES).filter(k => UNIQUES[k].min <= ilvl && (UNIQUES[k].slot !== 'weapon' || UNIQUES[k].fam === CLASSES[S.cls].weapon));
      if (cands.length) return makeItem(ilvl, rarity, null, null, { uniq: pick(cands) });
    }
    return makeItem(ilvl, rarity);
  }
  function rollAffix(k, ilvl, rm) { const a = AFFIXES[k]; const v = a.v(ilvl) * rm * rnd(0.55, 1); return a.fmt === 'flat' ? Math.max(1, Math.round(v)) : Math.round(v * 10) / 10; }
  // French adjective agreement (very small heuristic on the base noun)
  const FEM = /^(Épée|Lame|Masse|Baguette|Dague|Capuche|Cotte|Cuirasse|Brigandine|Armure|Tunique|Couronne|Bague|Chevalière|Amulette|Torque|Étoile|Flamberge|Grèves|Bottes|Sandales|Solerets)/;
  const PLUR = /^(Bottes|Sandales|Grèves|Solerets)/;
  function adjAgree(adj, base) {
    let a = adj;
    if (FEM.test(base)) {
      if (a.endsWith('eux')) a = a.slice(0, -1) + 'se'; else if (a.endsWith('if')) a = a.slice(0, -1) + 've';
      else if (a.endsWith('el')) a += 'le'; else if (!a.endsWith('e')) a += 'e';
    }
    if (PLUR.test(base) && !a.endsWith('x')) a += 's';
    return a;
  }
  const invCap = () => 30 + S.bagUp * 6;
  function addItem(it, source) {
    if (S.autoSell > 0 && it.rarity < S.autoSell) { const v = BAL.sellValue(it); gainGold(v, true); emit('autosold', { item: it, gold: v }); return null; }
    if (S.autoEquip && canEquip(it) && scoreWith(it) > powerOf(Dd, S.g) * 1.0001) { const old = S.equip[it.slot]; doEquip(it); if (old) pushInv(old); emit('autoequip', { item: it, old }); return it; }
    pushInv(it); return it;
  }
  function pushInv(it) {
    if (S.inv.length >= invCap()) {
      // full: sell the weakest unlocked item (could be the new one)
      let worst = it, ws = scoreItemSimple(it);
      for (const x of S.inv) if (!x.lock) { const sc = scoreItemSimple(x); if (sc < ws) { ws = sc; worst = x; } }
      const v = BAL.sellValue(worst); gainGold(v, true);
      if (worst !== it) { S.inv.splice(S.inv.indexOf(worst), 1); S.inv.push(it); }
      emit('autosold', { item: worst, gold: v, full: true });
      return;
    }
    S.inv.push(it);
  }
  const scoreItemSimple = it => (it.rarity + 1) * 1000 + it.ilvl * 10 + it.up;
  const canEquip = it => S.level >= it.req;
  function doEquip(it) {
    S.equip[it.slot] = it; it.isNew = false; S.stats.equips++; recompute(); emit('equip', { item: it });
  }
  function equipFromInv(id) {
    const i = S.inv.findIndex(x => x.id === id); if (i < 0) return false;
    const it = S.inv[i]; if (!canEquip(it)) { emit('toast', { kind: 'bad', text: `Niveau ${it.req} requis` }); return false; }
    S.inv.splice(i, 1); const old = S.equip[it.slot]; doEquip(it); if (old) S.inv.push(old); return true;
  }
  function unequip(slot) {
    const it = S.equip[slot]; if (!it) return;
    if (S.inv.length >= invCap()) { emit('toast', { kind: 'bad', text: 'Inventaire plein' }); return; }
    S.equip[slot] = null; S.inv.push(it); recompute();
  }
  function sellItem(id) {
    const i = S.inv.findIndex(x => x.id === id); if (i < 0) return 0;
    const it = S.inv[i]; if (it.lock) return 0;
    S.inv.splice(i, 1); const v = BAL.sellValue(it); gainGold(v, true); emit('sold', { item: it, gold: v }); return v;
  }
  function sellBelow(r) {
    let total = 0, n = 0;
    for (const it of S.inv.slice()) if (!it.lock && it.rarity <= r) { total += sellItem(it.id); n++; }
    return { total, n };
  }
  function findItem(id) { return S.inv.find(x => x.id === id) || Object.values(S.equip).find(x => x && x.id === id); }

  // ------------------------------------------------------------------ forge
  function upgradeItem(id) {
    const it = findItem(id); if (!it) return false;
    if (it.up >= BAL.upgradeMax) return false;
    const cost = BAL.upgradeCost(it), mz = clamp(Math.floor((it.ilvl - 1) / 10), 0, 8), mc = BAL.upgradeMat(it);
    if (S.gold < cost) { emit('toast', { kind: 'bad', text: 'Or insuffisant' }); return false; }
    if (S.mats[mz] < mc) { emit('toast', { kind: 'bad', text: `${ZONES[mz].mat.name} insuffisant` }); return false; }
    S.gold -= cost; S.mats[mz] -= mc; it.up++; S.stats.upgrades++;
    S.stats.upMax = Math.max(S.stats.upMax, it.up);
    recompute(); emit('upgrade', { item: it }); return true;
  }
  function fuseCost(r) { return Math.floor(200 * Math.pow(4, r) * Math.pow(1.08, S.maxG)); }
  function fuse(ids) {
    const items = ids.map(id => S.inv.find(x => x.id === id));
    if (items.length !== 3 || items.some(x => !x)) return null;
    const r = items[0].rarity; if (items.some(x => x.rarity !== r) || r >= 5) return null;
    const cost = fuseCost(r); if (S.gold < cost) { emit('toast', { kind: 'bad', text: 'Or insuffisant' }); return null; }
    S.gold -= cost;
    for (const it of items) S.inv.splice(S.inv.indexOf(it), 1);
    const ilvl = Math.max(...items.map(x => x.ilvl));
    const slot = items.every(x => x.slot === items[0].slot) ? items[0].slot : pick(items).slot;
    const out = makeItem(ilvl, r + 1, slot);
    S.inv.push(out); S.stats.fusions++; emit('fused', { item: out }); return out;
  }
  function enchant(id, idx) {
    const it = findItem(id); if (!it || !it.affixes[idx]) return false;
    const cost = BAL.enchantCost(it), mz = clamp(Math.floor((it.ilvl - 1) / 10), 0, 8), mc = 3 + it.rarity;
    if (S.gold < cost || S.mats[mz] < mc) { emit('toast', { kind: 'bad', text: 'Ressources insuffisantes' }); return false; }
    S.gold -= cost; S.mats[mz] -= mc;
    const keys = Object.keys(AFFIXES).filter(k => !it.affixes.some((a, j) => j !== idx && a.k === k));
    const k = pick(keys); it.affixes[idx] = { k, v: rollAffix(k, it.ilvl, RARITIES[it.rarity].mult) };
    recompute(); emit('enchant', { item: it }); return true;
  }
  function craft(z, slot) {
    const g = Math.min(S.bestG, (z + 1) * 10);
    const cost = BAL.craftCost(g), mc = 8;
    if (S.gold < cost || S.mats[z] < mc) { emit('toast', { kind: 'bad', text: 'Ressources insuffisantes' }); return null; }
    if (S.inv.length >= invCap()) { emit('toast', { kind: 'bad', text: 'Inventaire plein' }); return null; }
    S.gold -= cost; S.mats[z] -= mc;
    const it = makeItem(g, rollRarity(Dd.mf + 150, 1, 2), slot);
    S.inv.push(it); emit('crafted', { item: it }); return it;
  }

  // ------------------------------------------------------------------ economy
  function boostActive(k) { return S.boosts[k] > now(); }
  function gainGold(v, raw) {
    if (!raw) v *= (1 + Dd.goldPct / 100) * (boostActive('gold') ? 2 : 1);
    S.gold += v; S.stats.goldTotal += v; return v;
  }
  function gainXp(v, raw) {
    if (!raw) v *= (1 + Dd.xpPct / 100) * (boostActive('xp') ? 2 : 1);
    S.xp += v; S.stats.xpTotal = (S.stats.xpTotal || 0) + v;
    let ups = 0;
    while (S.xp >= BAL.xpNeed(S.level)) { S.xp -= BAL.xpNeed(S.level); S.level++; S.statPts += BAL.statPointsPerLevel; S.skillPts += 1; ups++; }
    if (ups) {
      if (S.autoStat) autoAllocate();
      recompute(); if (C && C.hero) C.hero.hp = Dd.maxHp;
      emit('levelup', { level: S.level, ups });
    }
    return v;
  }
  function allocate(stat, n) {
    n = Math.min(n, S.statPts); if (n <= 0) return;
    S.alloc[stat] += n; S.statPts -= n; S.stats.statSpent += n; recompute();
  }
  function autoAllocate() {
    const prim = CLASSES[S.cls].primary;
    while (S.statPts > 0) {
      const k = S.statPts % 5 === 0 || S.statPts % 5 === 3 ? 'vit' : (S.statPts % 5 === 1 ? 'def' : prim);
      S.alloc[k]++; S.statPts--; S.stats.statSpent++;
    }
  }
  function respec() {
    const cost = BAL.respecCost(S.level); if (S.gold < cost) return false;
    S.gold -= cost; let pts = 0; for (const k in S.alloc) { pts += S.alloc[k]; S.alloc[k] = 0; }
    S.statPts += pts; recompute(); return true;
  }
  function skillRank(id) { return S.skills[id] || 0; }
  function rankUp(id) {
    if (S.skillPts <= 0) return false;
    const cls = CLASSES[S.cls];
    if (id === 'passive') { if (S.passive >= 10) return false; S.passive++; }
    else {
      const sk = cls.skills.find(x => x.id === id); if (!sk || S.level < sk.lvl || skillRank(id) >= 10) return false;
      S.skills[id] = skillRank(id) + 1;
    }
    S.skillPts--; S.stats.skillUps++; recompute(); emit('skillup', { id }); return true;
  }

  function trainCost(id) { const t = D.TRAINING.find(x => x.id === id); return t.cost(S.train[id]); }
  function train(id, times = 1) {
    let n = 0;
    while (n < times) { const c = trainCost(id); if (S.gold < c) break; S.gold -= c; S.train[id]++; n++; }
    if (n) { recompute(); emit('train', { id, n }); } else emit('toast', { kind: 'bad', text: 'Or insuffisant' });
    return n;
  }
  // ------------------------------------------------------------------ shop
  function buy(id) {
    const it = D.SHOP.find(x => x.id === id); if (!it) return false;
    const cost = it.cost(S), cur = it.cur;
    if (it.max !== undefined) {
      const owned = id === 'potion' ? S.potions : id === 'bag' ? S.bagUp : id === 'gatherer' ? S.gatherUp : 0;
      if (owned >= it.max) { emit('toast', { kind: 'bad', text: 'Maximum atteint' }); return false; }
    }
    if (S[cur] < cost) { emit('toast', { kind: 'bad', text: cur === 'gold' ? 'Or insuffisant' : 'Gemmes insuffisantes' }); return false; }
    S[cur] -= cost;
    switch (id) {
      case 'potion': S.potions++; break;
      case 'bag': S.bagUp++; break;
      case 'xpboost': S.boosts.xp = Math.max(now(), S.boosts.xp) + 30 * 60e3; break;
      case 'goldboost': S.boosts.gold = Math.max(now(), S.boosts.gold) + 30 * 60e3; break;
      case 'key': S.keys++; break;
      case 'gatherer': S.gatherUp++; break;
      case 'chest': { const itm = makeItem(Math.min(S.maxG, S.bestG), rollRarity(Dd.mf + 100, 2, 2)); pushInv(itm); emit('loot', { item: itm, from: 'shop' }); break; }
    }
    emit('bought', { id }); return true;
  }

  // ------------------------------------------------------------------ combat runtime
  function freshHero() {
    return { hp: Dd ? Dd.maxHp : 100, shield: 0, shieldT: 0, atkT: 0.4, buffs: {}, cds: {}, dead: false, deadT: 0, stun: 0, dots: [], frost: 0, shadowHits: 0 };
  }
  function startCombat() {
    C = { hero: freshHero(), mob: null, spawnT: 0.6, pend: [], mode: 'stage', bossT: 0, dungeon: null, wb: null, regenT: 0, idleT: 0 };
    C.hero.hp = Dd.maxHp;
  }
  function makeMob(id, g, kind, affix) {
    const m = MONSTERS[id];
    let hp = BAL.mHp(g) * m.hp, atk = BAL.mAtk(g) * m.atk, gold = BAL.mGold(g), xp = BAL.mXp(g), spd = 1 / 1.6;
    if (kind === 'elite') { hp *= BAL.eliteHp; atk *= BAL.eliteAtk; gold *= BAL.eliteGold; xp *= BAL.eliteXp; }
    if (kind === 'boss') { hp *= BAL.bossHp; atk *= BAL.bossAtk; gold *= BAL.bossGold; xp *= BAL.bossXp; spd = 1 / 1.4; }
    if (affix) { hp *= affix.hp || 1; atk *= affix.atk || 1; spd *= affix.spd || 1; }
    const z = zoneIdx(g);
    return { id, name: m.name, sprite: m.s, g, kind, affix, hp, maxHp: hp, atk, gold, xp, spd, atkT: 1.0, walkT: 0.45, dots: [], stun: 0, shield: 0, mech: kind === 'boss' ? (ZONES[z].bossMech || []) : [], mechT: 0, hits: 0, enraged: false, dead: false, z };
  }
  function spawnNext() {
    const g = S.g, z = zoneIdx(g), Z = ZONES[z];
    let mob;
    if (C.mode === 'tower') mob = towerMob();
    else if (C.mode === 'dungeon') {
      const d = C.dungeon;
      if (d.wave < 5) mob = makeMob(d.wave % 2 ? pick(ZONES[d.z].mobs) : ZONES[d.z].elite, d.g, 'elite', pick(D.ELITE_AFFIX));
      else mob = makeMob(ZONES[d.z].boss, d.g, 'boss');
      if (d.wave >= 5) mob.mech = ZONES[d.z].bossMech;
    } else if (C.mode === 'worldboss') {
      mob = makeMob('worldboss', C.wb.g, 'boss'); mob.hp = mob.maxHp = BAL.mHp(C.wb.g) * BAL.bossHp * 30; mob.atk *= 0.5; mob.mech = ['breath', 'enrage']; mob.world = true;
    } else if (isBossStage(g)) {
      mob = makeMob(Z.boss, g, 'boss'); C.bossT = BAL.bossTime;
      if (g > 90) { const k = Math.floor((g - 91) / 10); mob.name = `${mob.name} ${['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][k] || '∞'}`; }
    } else if (stageOf(g) === 5 && S.stageKills === BAL.killsPerStage - 1) {
      mob = makeMob(Z.elite, g, 'elite', pick(D.ELITE_AFFIX));
    } else if (Math.random() < D.BOUNTY.chance) {
      mob = makeMob(pick(Z.mobs), g, 'elite'); mob.hp = mob.maxHp = mob.hp * D.BOUNTY.hp; mob.bounty = true; mob.name = 'Prime : ' + mob.name;
    } else mob = makeMob(pick(Z.mobs), g, 'normal');
    if (C.mode === 'stage' && zoneIdx(g) === weeklyZone() && !mob.world) { mob.hp = mob.maxHp = mob.hp * D.WEEKLY.hp; mob.atk *= D.WEEKLY.atk; mob.cursed = true; }
    if (C.carry && !mob.world) { mob.hp = Math.max(mob.maxHp * 0.05, mob.hp - C.carry); } C.carry = 0;
    if (Dd.fx.aegis) { C.hero.shield = Math.max(C.hero.shield, Dd.maxHp * Dd.fx.aegis); C.hero.shieldT = 30; }
    C.mob = mob;
    if (mob.kind === 'boss') emit('bossSpawn', { mob }); else emit('spawn', { mob });
  }

  function heroCritChance() {
    let c = Dd.critC + (C.hero.buffs.crit ? C.hero.buffs.crit.v : 0);
    return c;
  }
  function heroDamage(mult, opt = {}) {
    const h = C.hero, mob = C.mob; if (!mob || mob.dead) return;
    let dmg = Dd.atk * mult * rnd(0.9, 1.1);
    if (h.buffs.atk) dmg *= 1 + h.buffs.atk.v;
    let crit = Math.random() * 100 < heroCritChance() + (opt.critBonus || 0) * 100;
    if (h.buffs.shadow && h.shadowHits > 0) { crit = true; h.shadowHits--; if (h.shadowHits <= 0) delete h.buffs.shadow; }
    if (crit) { dmg *= Dd.critD / 100; S.stats.crits++; }
    if (opt.execute && mob.hp / mob.maxHp < opt.execute) dmg *= 3;
    const F = Dd.fx;
    if (F.execute && mob.hp / mob.maxHp < 0.3) dmg *= 1 + F.execute;
    if (F.bossDmg && mob.kind !== 'normal') dmg *= 1 + F.bossDmg;
    if (F.lastStand && h.hp < Dd.maxHp * 0.35) dmg *= 1 + F.lastStand;
    if (F.firstStrike && !mob.struck) dmg *= F.firstStrike;
    mob.struck = true;
    if (F.combo) { if (C.comboMob !== mob) { C.comboMob = mob; C.combo = 0; } C.combo = Math.min(20, C.combo + 1); dmg *= 1 + C.combo * F.combo / 100; }
    if (F.fury) { C.hitN = (C.hitN || 0) + 1; if (C.hitN % 10 === 0) { dmg *= 3; emit('fury'); } }
    if (C.mode === 'tower' && F.tower) dmg *= 1 + F.tower;
    dealToMob(dmg, crit, opt.kind || 'hit', opt.fx);
    if (crit && F.echo && !mob.dead && Math.random() < F.echo) dealToMob(dmg * 0.5, false, 'echo', opt.fx);
    if (crit && F.bleed && !mob.dead) mob.dots.push({ type: 'bleed', t: 3, tick: 1, v: dmg * F.bleed / 3 });
    if (F.reap && !mob.dead && mob.kind === 'normal' && mob.hp / mob.maxHp < F.reap) { emit('reap', { mob }); dealToMob(mob.hp + (mob.shield || 0), true, 'reap'); }
    if (Dd.ls > 0) healHero(dmg * Dd.ls / 100, true);
    if (mob.affix && mob.affix.thorns) hurtHero(dmg * mob.affix.thorns * 0.05, 'thorns');
    return { dmg, crit };
  }
  function dealToMob(dmg, crit, kind, fx) {
    const mob = C.mob; if (!mob || mob.dead) return;
    let absorbed = 0;
    if (mob.shield > 0) { absorbed = Math.min(mob.shield, dmg); mob.shield -= absorbed; dmg -= absorbed; }
    mob.hp -= dmg;
    if (C.wb) C.wb.dealt += dmg + absorbed;
    emit('dmg', { to: 'mob', amount: dmg + absorbed, crit, kind, fx, shield: absorbed > 0 });
    if (mob.hp <= 0) { if (Dd.fx.overkill && !mob.world) C.carry = -mob.hp * Dd.fx.overkill; killMob(); }
  }
  function healHero(v, quiet) {
    const h = C.hero; if (h.dead) return;
    const before = h.hp; h.hp = Math.min(Dd.maxHp, h.hp + v);
    if (!quiet && h.hp - before > 0) emit('heal', { amount: h.hp - before });
  }
  function hurtHero(raw, kind = 'hit') {
    const h = C.hero; if (h.dead) return 0;
    if (kind === 'hit' && Math.random() * 100 < Dd.dodge + (h.buffs.shadow ? 30 : 0)) { emit('dodge'); if (Dd.fx.riposte && C.mob && !C.mob.dead) { emit('riposte'); heroDamage(Dd.fx.riposte, { kind: 'riposte' }); } return 0; }
    const g = C.mob ? C.mob.g : S.g;
    let dmg = raw * (1 - drAt(Dd.armor, g));
    if (h.buffs.dr) dmg *= 1 - h.buffs.dr.v;
    if (Dd.fx.lastStand && h.hp < Dd.maxHp * 0.35) dmg *= 0.75;
    if (Dd.fx.rampart && C.mob && C.mob.kind !== 'normal') dmg *= Math.max(0.5, 1 - Dd.fx.rampart);
    if (C.mode === 'tower' && Dd.fx.tower) dmg /= 1 + Dd.fx.tower;
    let abs = 0;
    if (h.shield > 0) { abs = Math.min(h.shield, dmg); h.shield -= abs; dmg -= abs; }
    h.hp -= dmg;
    emit('dmg', { to: 'hero', amount: dmg + abs, kind, shield: abs > 0 });
    if (Dd.fx.thorns && kind === 'hit' && C.mob && !C.mob.dead && dmg + abs > 0) dealToMob((dmg + abs) * Dd.fx.thorns, false, 'thorns');
    if (h.hp <= 0 && Dd.fx.rebirth && S.stats.playTime >= (h.rebirthAt || 0)) { h.hp = Dd.maxHp * 0.3; h.rebirthAt = S.stats.playTime + 60; emit('rebirth'); }
    if (h.hp < Dd.maxHp * 0.3 && S.potions > 0 && !h.dead && h.hp > 0) { S.potions--; healHero(Dd.maxHp * 0.5); emit('potion'); }
    if (h.hp <= 0) heroDie();
    return dmg;
  }

  function killMob() {
    const mob = C.mob; mob.dead = true; mob.hp = 0;
    S.stats.kills++;
    S.bestiary[mob.id] = (S.bestiary[mob.id] || 0) + 1;
    if (C.mode === 'worldboss') { finishWorldBoss(true); return; }
    if (Dd.fx.siphon) healHero(Dd.maxHp * Dd.fx.siphon, true);
    let gold = gainGold(mob.gold * (mob.cursed ? D.WEEKLY.loot : 1) * (mob.bounty ? D.BOUNTY.gold : 1)), xp = gainXp(mob.xp);
    if (Dd.fx.midas && Math.random() < Dd.fx.midas) { const j = gainGold(mob.gold * 50); gold += j; S.stats.midas = (S.stats.midas || 0) + 1; emit('midas', { gold: j }); }
    const drops = [];
    let mats = 0;
    const z = mob.z;
    if (Math.random() < BAL.matChance * (mob.kind === 'normal' ? 1 : 4)) { mats = mob.kind === 'boss' ? rint(4, 8) : mob.kind === 'elite' ? rint(1, 3) : 1; S.mats[z] += mats; }
    const mfx = Dd.mf;
    if (C.mode === 'dungeon' && mob.kind === 'boss') {
      for (let i = 0; i < 3; i++) drops.push(lootItem(mob.g, rollRarity(mfx + 150, 2, 3), 'crypt', C.dungeon.z));
    } else if (mob.kind === 'boss' && !mob.tower) {
      const n = 2 + (Math.random() < 0.35 ? 1 : 0);
      const first = S.bestG <= mob.g;
      for (let i = 0; i < n; i++) drops.push(lootItem(Math.min(S.bestG + 1, mob.g + rint(0, 1)), rollRarity(mfx + 60, first && i === 0 ? 2 : 1, 2.5), 'boss', z));
      if (Math.random() < 0.3 + (Dd.fx.keys || 0)) { S.keys++; emit('toast', { kind: 'good', text: 'Clé de donjon obtenue !', icon: D.UI_ICONS.key }); }
      if (C.mode === 'stage' && (first && !S.eggZones[z] || Math.random() < 0.03)) { S.eggZones[z] = 1; S.eggs++; emit('egg', { from: 'boss' }); }
      S.gems += 2 + z;
    } else if (mob.kind === 'elite' && !mob.tower) drops.push(lootItem(Math.min(S.bestG + 1, mob.g + 1), rollRarity(mfx + 40, 1, 1.5), 'elite', z));
    else if (Math.random() < BAL.dropChance * (1 + mfx / 400) * (mob.cursed ? D.WEEKLY.loot : 1)) drops.push(lootItem(Math.max(1, mob.g + rint(-1, 1)), rollRarity(mfx), 'normal', z));
    if (mob.bounty) { drops.push(lootItem(Math.min(S.bestG + 1, mob.g + 1), Math.max(3, rollRarity(mfx + 120, 3, 3)), 'elite', z)); S.stats.bounties = (S.stats.bounties || 0) + 1; emit('bounty', { mob }); }
    emit('kill', { mob, gold, xp, mats, z });
    for (const it of drops) { const kept = addItem(it, 'kill'); emit('loot', { item: it, kept: !!kept }); }
    onMobKilled(mob);
  }

  function onMobKilled(mob) {
    C.spawnT = BAL.respawn;
    if (C.mode === 'tower') { towerFloorCleared(); return; }
    if (C.mode === 'dungeon') {
      C.dungeon.wave++;
      if (mob.kind === 'boss') { finishDungeon(true); }
      return;
    }
    if (mob.kind === 'boss') {
      S.stats.bosses++;
      const z = zoneIdx(S.g);
      emit('bossKill', { mob, z, first: S.bestG <= S.g });
      advanceStage();
      return;
    }
    S.stageKills++;
    if (S.stageKills >= BAL.killsPerStage) {
      S.stageKills = 0;
      if (S.autoPush && S.stats.playTime >= S.retreatUntil) advanceStage();
      else emit('stageLoop');
    }
  }
  function advanceStage() {
    S.g++; S.stageKills = 0;
    if (S.g > S.maxG) S.maxG = S.g;
    if (S.g > S.bestG) S.bestG = S.g;
    const z = zoneIdx(S.g);
    if (!S.zonesSeen[z]) { S.zonesSeen[z] = 1; emit('zoneUnlock', { z }); }
    emit('stage', { g: S.g });
  }
  function setStage(g) {
    g = clamp(Math.floor(g), 1, S.maxG);
    if (C.mode !== 'stage') return false;
    const prevZ = zoneIdx(S.g);
    S.g = g; S.stageKills = 0; C.mob = null; C.spawnT = 0.5; C.bossT = 0;
    if (g < S.maxG) S.autoPush = false;
    emit('stage', { g, travel: zoneIdx(g) !== prevZ });
    return true;
  }
  function challengeBoss() {
    if (C.mode !== 'stage') return;
    S.retreatUntil = 0; S.autoPush = true;
    const target = Math.min(S.maxG, Math.floor((S.g - 1) / 10) * 10 + 10);
    setStage(target); S.autoPush = true;
  }
  function heroDie() {
    const h = C.hero; h.dead = true; h.deadT = BAL.heroRespawn; h.hp = 0; S.stats.deaths++;
    emit('heroDie', { mode: C.mode });
    if (C.mode === 'dungeon') { finishDungeon(false); return; }
    if (C.mode === 'worldboss') { finishWorldBoss(false); return; }
    if (C.mode === 'tower') { finishTower('death'); return; }
    // retreat: step back one stage and farm before retrying
    if (S.g > 1) { S.g = isBossStage(S.g) ? S.g - 1 : Math.max(1, S.g - 1); }
    S.stageKills = 0; S.retreatUntil = S.stats.playTime + 40;
    C.mob = null; C.bossT = 0;
    emit('stage', { g: S.g, retreat: true });
  }

  function castSkill(sk, manual) {
    const h = C.hero, mob = C.mob, r = skillRank(sk.id);
    if (!r || h.dead || h.stun > 0) return false;
    if ((h.cds[sk.id] || 0) > 0) return false;
    if (sk.kind !== 'heal' && sk.kind !== 'buff' && sk.kind !== 'shield' && (!mob || mob.dead || mob.walkT > 0)) return false;
    if (sk.kind === 'heal' && !manual && h.hp > Dd.maxHp * 0.65) return false;
    if (sk.kind === 'shield' && !manual && (h.shield > 0 || !mob || mob.dead)) return false;
    h.cds[sk.id] = Dd.fx.archmage && Math.random() < Dd.fx.archmage ? 0.6 : sk.cd * (1 - Dd.cdr / 100);
    const sp = Dd.skillPow;
    emit('cast', { sk });
    switch (sk.kind) {
      case 'nuke': {
        const delay = sk.proj ? 0.35 : 0.2;
        C.pend.push({ t: delay, fn: () => {
          const res = heroDamage(sk.pow(r) * sp, { critBonus: sk.critBonus || 0, execute: sk.execute, kind: 'skill', fx: sk.fx });
          const m = C.mob; if (!m || m.dead) return;
          if (sk.dot) m.dots.push({ type: sk.dot.type, t: sk.dot.dur, tick: 1, v: Dd.atk * (sk.dotScale ? sk.dotScale(r) : sk.dot.pow) * sp });
          if (sk.stun && Math.random() < sk.stun.chance) { m.stun = sk.stun.dur; emit('status', { to: 'mob', kind: 'stun' }); }
        } });
        break;
      }
      case 'multi':
        for (let i = 0; i < sk.hits; i++) C.pend.push({ t: 0.15 + i * (sk.proj ? 0.09 : 0.14), fn: () => heroDamage(sk.pow(r) * sp, { kind: 'skill', fx: sk.fx }) });
        break;
      case 'buff':
        if (sk.buff === 'shadow') { h.shadowHits = sk.pow(r); h.buffs.shadow = { t: sk.dur, v: 1 }; }
        else h.buffs[sk.buff] = { t: sk.dur, v: sk.buff === 'crit' ? sk.pow(r) : sk.pow(r) * (sk.buff === 'atk' ? sp : 1) };
        break;
      case 'shield': h.shield = Dd.maxHp * sk.pow(r) * Math.min(2, sp); h.shieldT = sk.dur; break;
      case 'heal': healHero(Dd.maxHp * sk.pow(r) * Math.min(2, sp)); break;
    }
    return true;
  }

  // boss mechanics executed on each boss attack or over time
  function mobAttack() {
    const mob = C.mob, h = C.hero;
    mob.hits++;
    let mult = 1;
    const mech = mob.mech;
    if (mech.includes('heavy') && mob.hits % 4 === 0) { mult = 2.5; emit('mech', { name: 'Coup écrasant' }); }
    if (mech.includes('execute') && h.hp < Dd.maxHp * 0.4) mult *= 2;
    emit('mobAttack', { heavy: mult > 1.5 });
    C.pend.push({ t: 0.18, fn: () => {
      if (!C.mob || C.mob !== mob || mob.dead) return;
      const dealt = hurtHero(mob.atk * mult, 'hit');
      if (mech.includes('drain') && dealt > 0) { mob.hp = Math.min(mob.maxHp, mob.hp + dealt * 0.5); }
      if (mech.includes('lifesteal') && dealt > 0) { mob.hp = Math.min(mob.maxHp, mob.hp + dealt * 0.3); emit('mobHeal', { amount: dealt * 0.3 }); }
      if (mob.affix && mob.affix.ls && dealt > 0) mob.hp = Math.min(mob.maxHp, mob.hp + dealt * mob.affix.ls);
      if (mech.includes('poison') && mob.hits % 3 === 0) { h.dots.push({ type: 'poison', t: 4, tick: 1, v: mob.atk * 0.25 }); emit('status', { to: 'hero', kind: 'poison' }); }
      if (mech.includes('frost')) { h.frost = 3; emit('status', { to: 'hero', kind: 'frost' }); }
    } });
  }
  function mobTimed(dt) {
    const mob = C.mob, h = C.hero, mech = mob.mech;
    if (!mech.length) return;
    mob.mechT += dt;
    if (mech.includes('regen')) mob.hp = Math.min(mob.maxHp, mob.hp + mob.maxHp * 0.01 * dt);
    if (mech.includes('enrage') && !mob.enraged && mob.hp < mob.maxHp * 0.4) { mob.enraged = true; mob.spd *= 1.6; emit('mech', { name: 'Rage !', enrage: true }); }
    const every = (s, k) => { const key = '_' + k; mob[key] = (mob[key] || 0) + dt; if (mob[key] >= s) { mob[key] = 0; return true; } return false; };
    if (mech.includes('boneshield') && every(8, 'bs')) { mob.shield = mob.maxHp * 0.12; emit('mech', { name: 'Bouclier d\'os', shield: true }); }
    if (mech.includes('petrify') && every(10, 'pt')) { h.stun = 2; emit('mech', { name: 'Pétrification !' }); emit('status', { to: 'hero', kind: 'stun' }); }
    if (mech.includes('burn') && every(5, 'bn')) { h.dots.push({ type: 'burn', t: 3, tick: 1, v: mob.atk * 0.3 }); emit('mech', { name: 'Flammes infernales' }); emit('status', { to: 'hero', kind: 'burn' }); }
    if (mech.includes('breath') && every(7, 'br')) {
      emit('mech', { name: 'Souffle !', breath: true });
      C.pend.push({ t: 0.5, fn: () => { if (C.mob === mob && !mob.dead) { hurtHero(mob.atk * 3, 'breath'); h.dots.push({ type: 'burn', t: 3, tick: 1, v: mob.atk * 0.25 }); } } });
    }
  }
  function tickDots(list, dt, onTick) {
    for (const d of list) {
      d.t -= dt; d.acc = (d.acc || 0) + dt;
      while (d.acc >= d.tick) { d.acc -= d.tick; onTick(d); }
    }
    for (let i = list.length - 1; i >= 0; i--) if (list[i].t <= 0) list.splice(i, 1);
  }

  // ------------------------------------------------------------------ dungeons & world boss
  function startDungeon(z) {
    if (C.mode !== 'stage' || z < 0 || z >= ZONES.length || !zoneCleared(z)) return false;
    if (S.keys <= 0) { emit('toast', { kind: 'bad', text: 'Il vous faut une clé de donjon' }); return false; }
    S.keys--;
    C.dungeon = { z, g: (z + 1) * 10 + 2, wave: 0, t: 120, retG: S.g };
    C.mode = 'dungeon'; C.mob = null; C.spawnT = 0.8; C.hero.hp = Dd.maxHp; C.hero.dead = false;
    emit('modeChange', { mode: 'dungeon', z }); return true;
  }
  function finishDungeon(win) {
    const d = C.dungeon; if (!d) return;
    C.mode = 'stage'; C.dungeon = null; C.mob = null; C.spawnT = 1.2;
    if (win) { S.stats.dungeons++; const mats = 12 + d.z * 2; S.mats[d.z] += mats; const gems = 5 + d.z * 2; S.gems += gems; emit('dungeonEnd', { win, z: d.z, mats, gems }); }
    else emit('dungeonEnd', { win, z: d.z });
    C.hero.dead = false; C.hero.hp = Dd.maxHp; C.hero.dots = []; C.hero.stun = 0;
    emit('modeChange', { mode: 'stage' });
  }
  function startWorldBoss() {
    if (C.mode !== 'stage' || now() < S.worldBossNext) return false;
    C.wb = { g: Math.max(10, S.bestG), t: BAL.worldBossTime, dealt: 0 };
    C.mode = 'worldboss'; C.mob = null; C.spawnT = 1.0; C.hero.hp = Dd.maxHp; C.hero.dead = false;
    emit('modeChange', { mode: 'worldboss' }); return true;
  }
  function finishWorldBoss(killed) {
    const wb = C.wb; if (!wb) return;
    const frac = killed ? 1 : clamp(wb.dealt / (C.mob ? C.mob.maxHp : 1), 0, 1);
    const tier = frac >= 1 ? 4 : frac >= 0.5 ? 3 : frac >= 0.25 ? 2 : frac >= 0.1 ? 1 : 0;
    const items = [];
    const gems = [3, 10, 20, 35, 60][tier];
    S.gems += gems;
    const minR = [1, 2, 3, 3, 4][tier];
    for (let i = 0; i < 1 + Math.floor(tier / 2); i++) items.push(makeItem(wb.g, rollRarity(Dd.mf + 100 * tier, minR, 3)));
    for (const it of items) addItem(it, 'worldboss');
    for (let z = 0; z < 9; z++) if (zoneCleared(z)) S.mats[z] += 3 + tier * 2;
    S.stats.worldboss++; S.worldBossNext = now() + BAL.worldBossEvery * 1000;
    C.wb = null; C.mode = 'stage'; C.mob = null; C.spawnT = 1.2; C.hero.dead = false; C.hero.hp = Dd.maxHp; C.hero.dots = [];
    emit('worldBossEnd', { frac, tier, gems, items, killed, dealt: wb.dealt });
    emit('modeChange', { mode: 'stage' });
  }

  // ================================================================== v1.1 systems
  const dayKey = (t = now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const seasonKey = () => new Date(now()).toISOString().slice(0, 7); // same month key as the server (UTC)
  const weekIdx = () => Math.floor((now() / 86400000 + 3) / 7);    // weeks since a Monday
  const weeklyZone = () => weekIdx() % ZONES.length;
  function seeded(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1e6) / 1e6; }; }

  // ---------------- mastery tree
  const mRank = id => (S.mastery || {})[id] || 0;
  function masterySpent(br) { let n = 0; for (const nd of D.MASTERY) if (!br || nd.br === br) for (let r = 0; r < mRank(nd.id); r++) n += D.masteryCost(nd, r); return n; }
  function masteryCanUp(id) {
    const nd = D.MASTERY.find(x => x.id === id); if (!nd) return 'Nœud inconnu';
    if (mRank(id) >= nd.max) return 'Rang maximal';
    if (masterySpent(nd.br) < nd.row * 5) return `${nd.row * 5} points requis dans la branche`;
    if (S.skillPts < D.masteryCost(nd, mRank(id))) return 'Points de compétence insuffisants';
    return '';
  }
  function masteryUp(id) {
    if (masteryCanUp(id)) return false;
    const nd = D.MASTERY.find(x => x.id === id);
    S.skillPts -= D.masteryCost(nd, mRank(id)); S.mastery[id] = mRank(id) + 1;
    recompute(); emit('mastery', { id }); return true;
  }
  const masteryResetCost = () => Math.round(BAL.respecCost(S.level) * 2);
  function masteryReset() {
    const spent = masterySpent(); if (!spent) return false;
    if (S.gold < masteryResetCost()) return false;
    S.gold -= masteryResetCost(); S.skillPts += spent; S.mastery = {}; recompute(); emit('mastery', { reset: true }); return true;
  }
  function masteryStats(addSt, addFx) {
    for (const nd of D.MASTERY) {
      const r = mRank(nd.id); if (!r) continue;
      if (nd.st) { const o = {}; for (const k in nd.st) o[k] = nd.st[k] * r; addSt(o); }
      if (nd.fx) { const o = {}; for (const k in nd.fx) o[k] = nd.fx[k] * r; addFx(o); }
    }
  }

  // ---------------- pets
  const petOwned = id => (S.pets.owned || {})[id];
  function petBonus(addSt) {
    const id = S.pets.active, o = id && petOwned(id), p = o && D.PETS.find(x => x.id === id);
    if (p) addSt({ [p.bonus]: D.petValue(p, o.lvl, o.stars) });
  }
  function hatchEgg() {
    if (S.eggs <= 0) return null;
    S.eggs--;
    const pool = D.PETS.filter(p => !p.rare || Math.random() < 0.35);
    const p = pick(pool.length ? pool : D.PETS);
    const o = petOwned(p.id);
    let dup = false;
    if (o) { dup = true; if (o.stars < 5) o.stars++; else gainGold(BAL.mGold(Math.max(5, S.bestG)) * 300, true); }
    else S.pets.owned[p.id] = { lvl: 1, stars: 1 };
    if (!S.pets.active) S.pets.active = p.id;
    recompute(); emit('hatch', { pet: p, dup, stars: S.pets.owned[p.id].stars }); return p;
  }
  const petFeedCost = id => D.petFeedCost(petOwned(id).lvl, S.bestG);
  function petFeed(id) {
    const o = petOwned(id); if (!o || o.lvl >= D.PET_MAX) return false;
    const c = petFeedCost(id); if (S.gold < c) { emit('toast', { kind: 'bad', text: 'Or insuffisant' }); return false; }
    S.gold -= c; o.lvl++; S.stats.feeds = (S.stats.feeds || 0) + 1;
    recompute(); emit('petFeed', { id, lvl: o.lvl }); return true;
  }
  function petSetActive(id) {
    if (id && !petOwned(id)) return false;
    if (id && (S.exped.slots || []).some(sl => sl && sl.pet === id)) { emit('toast', { kind: 'bad', text: 'Ce familier est en expédition' }); return false; }
    S.pets.active = id || null; recompute(); emit('petActive', { id }); return true;
  }
  function petTick(dt) {
    const id = S.pets.active, o = id && petOwned(id); if (!o) return;
    const mob = C.mob; if (!mob || mob.dead || mob.walkT > 0) return;
    C.petT = (C.petT === undefined ? 1.5 : C.petT) - dt;
    if (C.petT > 0) return;
    C.petT = 2.4;
    const dmg = Dd.atk * (0.25 + 0.02 * o.lvl) * (1 + 0.1 * (o.stars - 1)) * (1 + (Dd.fx.petDmg || 0));
    emit('petAttack', { id });
    C.pend.push({ t: 0.25, fn: () => dealToMob(dmg, false, 'pet') });
  }

  // ---------------- daily contracts + login calendar
  function refreshDaily() {
    const today = dayKey();
    if (S.daily.day !== today) {
      const rnd0 = seeded(today + S.name + S.cls);
      const pool = D.CONTRACTS.filter(c => !c.need || c.need(S));
      const list = [];
      while (list.length < 3 && pool.length) { const c = pool.splice(Math.floor(rnd0() * pool.length), 1)[0]; list.push({ id: c.id, n: c.n(S), p: 0, claimed: false }); }
      S.daily = { day: today, list, chest: false };
    }
    if (S.login.last !== today) {
      const y = dayKey(now() - 86400000);
      S.login.streak = S.login.last === y ? (S.login.streak + 1) % D.LOGIN.length : 0;
      S.login.last = today; S.login.claimed = false; S.login.total = (S.login.total || 0) + 1;
      emit('newDay');
    }
  }
  function contractTrack(t, n = 1) {
    if (!S || !S.daily || !S.daily.list) return;
    for (const c of S.daily.list) { const def = D.CONTRACTS.find(x => x.id === c.id); if (def && def.t === t && !c.claimed && c.p < c.n) { c.p = Math.min(c.n, c.p + n); if (c.p >= c.n) emit('contractDone', { c, def }); } }
  }
  const contractGold = () => Math.round(BAL.mGold(Math.max(5, S.bestG)) * 50);
  function claimContract(i) {
    const c = S.daily.list[i]; if (!c || c.claimed || c.p < c.n) return false;
    c.claimed = true; S.stats.contracts = (S.stats.contracts || 0) + 1;
    const gold = gainGold(contractGold(), true); S.gems += 5;
    emit('contractClaim', { gold, gems: 5 }); return true;
  }
  function claimDailyChest() {
    if (S.daily.chest || !S.daily.list.length || S.daily.list.some(c => !c.claimed)) return null;
    S.daily.chest = true; S.gems += 15; S.keys++;
    const it = makeItem(Math.max(1, Math.min(S.bestG, S.maxG)), rollRarity(Dd.mf + 150, 3, 3));
    pushInv(it);
    const egg = Math.random() < 0.25; if (egg) S.eggs++;
    emit('loot', { item: it, from: 'chest' }); emit('dailyChest', { gems: 15, egg }); return { item: it, egg };
  }
  function claimLogin() {
    if (S.login.claimed) return null;
    const rw = D.LOGIN[S.login.streak]; S.login.claimed = true;
    if (rw.gold) gainGold(BAL.mGold(Math.max(5, S.bestG)) * rw.gold * 10, true);
    if (rw.potions) S.potions += rw.potions;
    if (rw.keys) S.keys += rw.keys;
    if (rw.gems) S.gems += rw.gems;
    if (rw.eggs) S.eggs += rw.eggs;
    let item = null;
    if (rw.chest) { item = makeItem(Math.max(1, S.bestG), Math.max(rw.chest, rollRarity(Dd.mf + 200, rw.chest, 3))); pushInv(item); emit('loot', { item, from: 'chest' }); }
    emit('loginClaim', { day: S.login.streak, rw }); return { rw, item };
  }

  // ---------------- infinite tower
  function towerSeasonFix() { const k = seasonKey(); if (S.tower.season !== k) { S.tower.season = k; S.tower.sbest = 0; } }
  const towerStartFloor = () => Math.max(1, Math.floor(S.tower.best / 10) * 10 + 1 - (S.tower.best % 10 === 0 && S.tower.best ? 10 : 0));
  function startTower(fromStart) {
    if (C.mode !== 'stage' || !S.unlocked.tower) return false;
    towerSeasonFix();
    const f = fromStart ? 1 : towerStartFloor();
    C.tower = { f, t: D.TOWER.time, cleared: f - 1, start: f, retG: S.g };
    C.mode = 'tower'; C.mob = null; C.spawnT = 0.9; C.hero.hp = Dd.maxHp; C.hero.dead = false; C.hero.dots = [];
    emit('modeChange', { mode: 'tower', f }); return true;
  }
  function towerZone(f) { const sc = D.TOWER.scenes; return sc[Math.floor((f - 1) / 10) % sc.length]; }
  function towerMob() {
    const f = C.tower.f, g = D.TOWER.g(f), z = Math.floor((f - 1) / 10) % ZONES.length;
    let m;
    if (f % 10 === 0) { m = makeMob(ZONES[z].boss, g, 'boss'); m.mech = ZONES[z].bossMech || []; }
    else m = makeMob(pick(ZONES[z].mobs.concat(ZONES[(z + 3) % ZONES.length].mobs)), g, 'elite', pick(D.ELITE_AFFIX));
    m.z = zoneIdx(Math.min(g, ZONES.length * 10)); m.tower = true;
    return m;
  }
  function towerFloorCleared() {
    const T = C.tower, f = T.f; T.cleared = f;
    S.stats.towerFloors = (S.stats.towerFloors || 0) + 1; contractTrack('tower');
    let gems = 0, keys = 0, egg = false, mats = 0;
    if (f > S.tower.best) {
      S.tower.best = f; gems = 1 + Math.floor(f / 10);
      if (f % 5 === 0) { mats = 5 + Math.floor(f / 5); const z = Math.min(ZONES.length - 1, Math.floor((f - 1) / 10)); S.mats[z] += mats; }
      if (f % 10 === 0) { keys = 1; S.keys++; if (Math.random() < 0.5) { egg = true; S.eggs++; } }
      S.gems += gems;
    }
    towerSeasonFix(); if (f > S.tower.sbest) S.tower.sbest = f;
    emit('towerFloor', { f, gems, keys, egg, mats, record: gems > 0 });
    T.f++; T.t = D.TOWER.time; C.spawnT = 1.3; healHero(Dd.maxHp * D.TOWER.heal, true);
  }
  function finishTower(reason) {
    const T = C.tower; if (!T) return;
    C.mode = 'stage'; C.tower = null; C.mob = null; C.spawnT = 1.2;
    C.hero.dead = false; C.hero.hp = Dd.maxHp; C.hero.dots = []; C.hero.stun = 0;
    emit('towerEnd', { cleared: T.cleared, start: T.start, reason, best: S.tower.best });
    emit('modeChange', { mode: 'stage' });
  }

  // ---------------- expeditions (real time)
  function refreshExped() {
    const today = dayKey();
    if (S.exped.day === today) return;
    const r = seeded('ex' + today + S.name);
    const maxZ = Math.max(0, Math.min(ZONES.length - 1, zoneIdx(Math.max(1, S.bestG))));
    const foci = Object.keys(D.EXPED.focus);
    S.exped.day = today;
    S.exped.missions = D.EXPED.durs.map((dur, i) => ({ name: D.EXPED.names[Math.floor(r() * D.EXPED.names.length)], z: Math.floor(r() * (maxZ + 1)), dur, focus: foci[Math.floor(r() * foci.length)], taken: false, i }));
  }
  const expedSlots = () => D.EXPED.slotsFor(S);
  const expedDur = m => m.dur * 3600e3 * (1 - (Dd.fx.logistic || 0));
  function expedSend(mi, petId) {
    const m = S.exped.missions[mi]; if (!m || m.taken) return false;
    const slots = S.exped.slots; let si = -1;
    for (let i = 0; i < expedSlots(); i++) if (!slots[i]) { si = i; break; }
    if (si < 0) { emit('toast', { kind: 'bad', text: 'Aucun emplacement libre' }); return false; }
    if (petId && (!petOwned(petId) || petId === S.pets.active || slots.some(s0 => s0 && s0.pet === petId))) return false;
    m.taken = true; slots[si] = { mi, name: m.name, z: m.z, dur: m.dur, focus: m.focus, start: now(), end: now() + expedDur(m), pet: petId || null };
    emit('expedSend', { slot: si }); return true;
  }
  function expedCollect(si) {
    const sl = S.exped.slots[si]; if (!sl || now() < sl.end) return null;
    const p = sl.pet && petOwned(sl.pet);
    const mult = (1 + (p ? 0.25 + p.lvl * 0.02 : 0)) * (1 + (Dd.fx.logistic || 0)) * (sl.z === weeklyZone() ? 1.25 : 1);
    const h = sl.dur, g = Math.max(1, Math.min(S.bestG, (sl.z + 1) * 10));
    const out = { gold: 0, mats: 0, keys: 0, eggs: 0, items: [] };
    const fo = sl.focus;
    out.gold = gainGold(BAL.mGold(g) * 90 * h * mult * (fo === 'gold' ? 3 : 1), true);
    out.mats = Math.round(3 * h * mult * (fo === 'mats' ? 3 : 1)); S.mats[sl.z] += out.mats;
    out.keys = fo === 'keys' ? Math.max(1, Math.floor(h / 3)) : (Math.random() < 0.08 * h ? 1 : 0); S.keys += out.keys;
    out.eggs = (fo === 'eggs' ? Math.random() < Math.min(1, 0.12 * h * mult) : Math.random() < 0.02 * h) ? 1 : 0; S.eggs += out.eggs;
    const nItems = fo === 'items' ? Math.ceil(h / 2) : (h >= 6 ? 1 : 0);
    for (let i = 0; i < nItems; i++) { const it = lootItem(g, rollRarity(Dd.mf + 80 + 20 * h, 1, 2), 'normal', sl.z); out.items.push(it); addItem(it, 'exped'); }
    S.exped.slots[si] = null; S.stats.expeds = (S.stats.expeds || 0) + 1; contractTrack('exped');
    emit('expedDone', out); return out;
  }

  // ---------------- profile cosmetics (unlocks are pure functions of the save)
  function profileUnlocks(s = S) {
    const av = Object.keys(CLASSES).map(c => 'c:' + c);
    for (const id in s.bestiary || {}) if (s.bestiary[id] >= D.AVATAR_KILLS && MONSTERS[id]) av.push('m:' + id);
    for (const id in (s.pets || {}).owned || {}) av.push('p:' + id);
    for (const id in s.cosmetics || {}) if (id.startsWith('av:') && !av.includes('m:' + id.slice(3))) av.push('m:' + id.slice(3));
    return { avatars: av, frames: D.FRAMES.filter(f => f.test(s)).map(f => f.id), badges: D.BADGES.filter(b => b.test(s)).map(b => b.id), titles: D.TITLES.filter(t => t.test(s)).map(t => t.id) };
  }
  function setProfile(k, v) {
    const u = profileUnlocks();
    if (k === 'avatar' && !u.avatars.includes(v)) return false;
    if (k === 'frame' && !u.frames.includes(v)) return false;
    if (k === 'badge' && !u.badges.includes(v)) return false;
    if (k === 'title' && v && !u.titles.includes(v)) return false;
    if (k === 'bio') v = String(v || '').replace(/[<>\u0000-\u001f]/g, '').slice(0, 80);
    S.profile[k] = v; emit('profile', { k }); return true;
  }

  // ---------------- cosmetic shop
  function buyCosmetic(id) {
    const c = D.COSMETICS.find(x => x.id === id); if (!c || S.cosmetics[id]) return false;
    if (S.gems < c.price) { emit('toast', { kind: 'bad', text: 'Gemmes insuffisantes' }); return false; }
    S.gems -= c.price; S.cosmetics[id] = now(); emit('cosmetic', { c }); return true;
  }
  // ---------------- history for the statistics screen (one sample per minute of play, 3 h kept)
  function histTick() {
    const t = Math.floor(S.stats.playTime / 60);
    const last = S.hist[S.hist.length - 1];
    if (last && last.m === t) return;
    S.hist.push({ m: t, at: now(), gold: Math.round(S.stats.goldTotal || 0), xp: Math.round(S.stats.xpTotal || 0), kills: S.stats.kills, pw: Math.round(powerOf(Dd, 50)), g: S.bestG });
    if (S.hist.length > 180) S.hist.splice(0, S.hist.length - 180);
  }

  // internal listener: contracts follow game events
  on((t, p) => {
    switch (t) {
      case 'kill': contractTrack('kills'); if (p.mob.kind === 'elite') contractTrack('elites'); if (p.mob.kind === 'boss') contractTrack('bosses'); break;
      case 'dmg': if (p.to === 'mob' && p.crit) contractTrack('crits'); break;
      case 'cast': contractTrack('casts'); break;
      case 'upgrade': contractTrack('upgrades'); break;
      case 'dungeonEnd': if (p.win) contractTrack('dungeon'); break;
      case 'petFeed': contractTrack('feed'); break;
      case 'worldBossEnd': contractTrack('worldboss'); break;
    }
  });

  // ------------------------------------------------------------------ main tick
  function tick(dt) {
    if (!C) return;
    S.stats.playTime += dt;
    const h = C.hero;
    // pending delayed hits (animation sync)
    for (let i = C.pend.length - 1; i >= 0; i--) { const p = C.pend[i]; p.t -= dt; if (p.t <= 0) { C.pend.splice(i, 1); p.fn(); } }
    // passive gathering from cleared zones
    gather(dt);
    if (h.dead) {
      h.deadT -= dt;
      if (h.deadT <= 0) { h.dead = false; h.hp = Dd.maxHp; h.dots = []; h.stun = 0; h.shield = 0; h.buffs = {}; C.spawnT = 0.8; emit('heroRevive'); }
      return;
    }
    // buffs, cooldowns, statuses
    for (const k in h.cds) if (h.cds[k] > 0) h.cds[k] -= dt;
    for (const k in h.buffs) { h.buffs[k].t -= dt; if (h.buffs[k].t <= 0) delete h.buffs[k]; }
    if (h.shieldT > 0) { h.shieldT -= dt; if (h.shieldT <= 0) h.shield = 0; }
    if (h.stun > 0) h.stun -= dt;
    if (h.frost > 0) h.frost -= dt;
    tickDots(h.dots, dt, d => hurtHero(d.v, d.type));
    if (h.dead) return;
    h.hp = Math.min(Dd.maxHp, h.hp + Dd.maxHp * Dd.regen / 100 * dt * (C.mob && !C.mob.dead ? 1 : 6) * (Dd.fx.second && h.hp < Dd.maxHp * 0.5 ? 1 + Dd.fx.second : 1));
    if (!C.dayAt || S.stats.playTime > C.dayAt) { C.dayAt = S.stats.playTime + 10; refreshDaily(); refreshExped(); histTick(); }
    petTick(dt);

    // timers for special modes
    if (C.mode === 'dungeon') { C.dungeon.t -= dt; if (C.dungeon.t <= 0) { finishDungeon(false); return; } }
    if (C.mode === 'worldboss' && C.wb) { C.wb.t -= dt; if (C.wb.t <= 0) { finishWorldBoss(false); return; } }
    if (C.mode === 'tower' && C.tower && C.mob && !C.mob.dead && C.mob.walkT <= 0) { C.tower.t -= dt; if (C.tower.t <= 0) { finishTower('time'); return; } }

    const mob = C.mob;
    if (!mob || mob.dead) {
      C.spawnT -= dt;
      if (C.spawnT <= 0) spawnNext();
      return;
    }
    if (mob.walkT > 0) { mob.walkT -= dt; return; }
    if (mob.kind === 'boss' && C.mode === 'stage') {
      C.bossT -= dt;
      if (C.bossT <= 0) {
        emit('bossTimeout', { mob });
        S.g = Math.max(1, S.g - 1); S.stageKills = 0; S.retreatUntil = S.stats.playTime + 40; C.mob = null; C.spawnT = 1;
        emit('stage', { g: S.g, retreat: true });
        return;
      }
    }
    // skills
    if (S.autoSkills) for (const sk of CLASSES[S.cls].skills) castSkill(sk, false);
    // hero auto-attack
    if (h.stun <= 0) {
      h.atkT -= dt * (h.frost > 0 ? 0.65 : 1);
      if (h.atkT <= 0) {
        h.atkT += 1 / Dd.aspd;
        const ranged = CLASSES[S.cls].range;
        emit('heroAttack', { ranged });
        C.pend.push({ t: ranged === 'melee' ? 0.16 : 0.28, fn: () => heroDamage(1, { kind: 'hit' }) });
      }
    }
    // mob
    if (!C.mob || C.mob.dead) return;
    tickDots(mob.dots, dt, d => dealToMob(d.v, false, d.type));
    if (!C.mob || C.mob.dead) return;
    mobTimed(dt);
    if (mob.stun > 0) { mob.stun -= dt; return; }
    mob.atkT -= dt * mob.spd;
    if (mob.atkT <= 0) { mob.atkT += 1; mobAttack(); }
  }

  function gather(dt) {
    const rate = (1 / 90) * (1 + 0.5 * S.gatherUp);
    for (let z = 0; z < ZONES.length; z++) {
      if (!zoneCleared(z)) continue;
      S.gatherAcc[z] += dt * rate;
      if (S.gatherAcc[z] >= 1) { const n = Math.floor(S.gatherAcc[z]); S.gatherAcc[z] -= n; S.mats[z] += n; }
    }
    // key regeneration (1 every 3 h, up to 3)
    if (S.keys >= 3) S.keyRegenAt = now();
    else if (now() - S.keyRegenAt > 3 * 3600e3) { S.keys++; S.keyRegenAt = now(); }
  }

  // ------------------------------------------------------------------ offline progress
  function estimateFarm(g) {
    const Z = ZONES[zoneIdx(g)];
    const hpAvg = BAL.mHp(g) * (Z.mobs.reduce((a, id) => a + MONSTERS[id].hp, 0) / Z.mobs.length);
    const atkAvg = BAL.mAtk(g);
    const dps = Dd.atk * Dd.aspd * (1 + Math.min(Dd.critC, 100) / 100 * (Dd.critD / 100 - 1)) * 1.25;
    const ttk = hpAvg / dps;
    const taken = atkAvg * (1 - drAt(Dd.armor, g)) / 1.6 * (1 - Dd.dodge / 100);
    const sustain = Dd.maxHp * Dd.regen / 100 + dps * Dd.ls / 100;
    const ok = taken <= sustain || Dd.maxHp / Math.max(1e-9, taken - sustain) > ttk * 3;
    return { ttk, ok };
  }
  function offline(seconds) {
    const capH = Math.min(S.settings.offlineCap, BAL.offlineBaseHours + tal('nomad') * 2) + (Dd.fx.nomad || 0);
    const t = Math.min(seconds, capH * 3600);
    if (t < 30) return null;
    let g = isBossStage(S.g) ? S.g - 1 : S.g;
    let est = estimateFarm(g);
    while (!est.ok && g > 1) { g--; if (isBossStage(g)) g--; est = estimateFarm(Math.max(1, g)); }
    g = Math.max(1, g);
    const kills = Math.floor(t / (est.ttk + BAL.respawn + 0.3) * (1 + 0.04 * (Dd.fx.nomad || 0)));
    const lv0 = S.level;
    const goldG = gainGold(BAL.mGold(g) * kills);
    const xpG = gainXp(BAL.mXp(g) * kills);
    const z = zoneIdx(g);
    const matsG = Math.floor(kills * BAL.matChance);
    S.mats[z] += matsG;
    // gathering (only the part beyond live ticking)
    const gathered = ZONES.map(() => 0);
    const rate = (1 / 90) * (1 + 0.5 * S.gatherUp);
    for (let zz = 0; zz < ZONES.length; zz++) if (zoneCleared(zz)) { const n = Math.floor(t * rate); S.mats[zz] += n; gathered[zz] = n; }
    // items: roll real drops, capped
    const nDrops = Math.floor(kills * BAL.dropChance * (1 + Dd.mf / 400));
    const items = [];
    const rolls = Math.min(nDrops, 60);
    let soldGold = 0;
    for (let i = 0; i < rolls; i++) {
      const it = makeItem(g, rollRarity(Dd.mf));
      if (it.rarity >= 1 || S.autoSell === 0) items.push(it); else { const v = BAL.sellValue(it); soldGold += v; }
    }
    items.sort((a, b) => b.rarity - a.rarity);
    const kept = [];
    for (const it of items) { const k = addItem(it, 'offline'); if (k) kept.push(it); }
    if (soldGold) gainGold(soldGold, true);
    S.stats.kills += kills;
    S.bestiary[Z_mob(g)] = (S.bestiary[Z_mob(g)] || 0) + kills;
    recompute();
    return { seconds: t, rawSeconds: seconds, capH, kills, gold: goldG + soldGold, xp: xpG, levels: S.level - lv0, mats: matsG, z, gathered, items: kept, g };
  }
  const Z_mob = g => ZONES[zoneIdx(g)].mobs[0];

  // ------------------------------------------------------------------ quests & achievements
  function questProgress(qi, base) {
    const q = D.QUESTS[qi], st = S.stats;
    const eqMax = Math.max(-1, ...Object.values(S.equip).map(x => x ? x.rarity : -1));
    const upMaxEq = Math.max(0, ...Object.values(S.equip).map(x => x ? x.up : 0));
    switch (q.t) {
      case 'kill': return st.kills - base.kills;
      case 'equip': return st.equips - base.equips;
      case 'stage': return S.bestG >= q.n ? q.n : S.bestG;
      case 'stat': return st.statSpent - base.statSpent;
      case 'skill': return st.skillUps - base.skillUps;
      case 'boss': return S.bestG > q.n * 10 ? q.n : 0;
      case 'upgrade': return st.upgrades - base.upgrades;
      case 'level': return S.level;
      case 'fuse': return st.fusions - base.fusions;
      case 'dungeon': return st.dungeons - base.dungeons;
      case 'rarity': return eqMax >= q.n ? q.n : 0;
      case 'worldboss': return st.worldboss - base.worldboss;
      case 'ascend': return S.ascensions;
      case 'upgradeLvl': return upMaxEq;
    }
    return 0;
  }
  function refillQuests() {
    while (S.quests.active.length < 3 && S.quests.next < D.QUESTS.length) {
      S.quests.active.push({ i: S.quests.next, base: Object.assign({}, S.stats) });
      S.quests.next++;
    }
  }
  function questState(a) { const q = D.QUESTS[a.i]; const p = Math.min(q.n, questProgress(a.i, a.base)); return { q, p, done: p >= q.n }; }
  function claimQuest(k) {
    const a = S.quests.active[k]; if (!a) return false;
    const st = questState(a); if (!st.done) return false;
    const rw = st.q.rw;
    if (rw.gold) gainGold(rw.gold * Math.pow(1.0, 0), true);
    if (rw.gems) S.gems += rw.gems;
    if (rw.keys) S.keys += rw.keys;
    S.quests.active.splice(k, 1); refillQuests();
    emit('questDone', { q: st.q, rw }); return true;
  }
  function checkAch() {
    const st = S.stats;
    const val = a => ({ kills: st.kills, level: S.level, bosses: st.bosses, maxG: S.bestG, found: st.found, crits: st.crits, upMax: st.upMax, fusions: st.fusions, ascensions: S.ascensions, dungeons: st.dungeons, worldboss: st.worldboss, goldTotal: st.goldTotal, bestiary: Object.keys(S.bestiary).length,
      tower: S.tower.best, pets: Object.keys(S.pets.owned).length, petMax: Math.max(0, ...Object.values(S.pets.owned).map(o => o.lvl)), contracts: st.contracts || 0,
      loginTotal: S.login.total || 0, expeds: st.expeds || 0, mastery: Object.values(S.mastery).reduce((x, v) => x + v, 0), ultimates: D.MASTERY.filter(n => n.row === 5 && S.mastery[n.id]).length,
      uniques: Object.keys(S.uniques).length, setsDone: D.setsDone(S), bounties: st.bounties || 0, midas: st.midas || 0 })[a.t];
    let changed = false;
    for (const a of D.ACH) if (!S.ach[a.id] && val(a) >= a.n) { S.ach[a.id] = now(); changed = true; emit('ach', { a }); }
    if (changed) recompute();
    // feature unlocks
    for (const k in D.UNLOCKS) if (!S.unlocked[k] && D.UNLOCKS[k].test(S)) { S.unlocked[k] = 1; emit('unlock', { k }); }
  }

  // ------------------------------------------------------------------ ascension
  // Souls reward only the ground conquered during this run: a head start (talent « Départ éclair ») gives nothing by itself,
  // otherwise starting at zone 6+ would allow ascending again and again for free.
  function soulsPreview() { return S.maxG > 40 ? Math.max(0, BAL.souls(S.maxG) - BAL.souls(S.runStart || 1)) : 0; }
  function ascend(newCls) {
    const gain = soulsPreview(); if (gain <= 0) return false;
    S.souls += gain; S.ascensions++;
    const keep = { name: S.name, souls: S.souls, talents: S.talents, ascensions: S.ascensions, ach: S.ach, stats: S.stats, bestiary: S.bestiary, collection: S.collection, uniques: S.uniques, setsFound: S.setsFound, gems: S.gems, keys: S.keys, mats: S.mats, quests: S.quests, settings: S.settings, bestG: S.bestG, zonesSeen: S.zonesSeen, unlocked: S.unlocked, worldBossNext: S.worldBossNext, itemSeq: S.itemSeq, pets: S.pets, eggs: S.eggs, eggZones: S.eggZones, daily: S.daily, login: S.login, tower: S.tower, exped: S.exped, profile: S.profile, cosmetics: S.cosmetics, seenVersion: S.seenVersion, hist: S.hist, seenTips: S.seenTips, potions: S.potions, bagUp: S.bagUp, gatherUp: S.gatherUp, created: S.created };
    const cls = newCls || S.cls;
    S = Object.assign(newState(S.name, cls), keep);
    S.skillPts = tal('mastery');
    S.skills[CLASSES[cls].skills[0].id] = 1;
    if (tal('treasure')) S.gold = Math.floor(1000 * Math.pow(4, tal('treasure')));
    const startZ = Math.min(tal('head'), Math.floor((S.bestG - 1) / 10));
    S.g = S.maxG = S.runStart = startZ * 10 + 1;
    recompute();
    if (startZ > 0) { // catch-up gear so a later start is playable
      const w = makeItem(S.g, Math.min(4, 1 + Math.floor(tal('head') / 2)), 'weapon'); w.req = 1; S.equip.weapon = w;
      const a = makeItem(S.g, Math.min(4, 1 + Math.floor(tal('head') / 2)), 'armor'); a.req = 1; S.equip.armor = a;
      recompute();
    }
    startCombat();
    emit('ascended', { gain }); return true;
  }
  function buyTalent(id) {
    const t = D.TALENTS.find(x => x.id === id); const r = tal(id);
    if (!t || r >= t.max) return false;
    const c = t.cost(r); if (S.souls < c) { emit('toast', { kind: 'bad', text: 'Éclats d\'âme insuffisants' }); return false; }
    S.souls -= c; S.talents[id] = r + 1; recompute(); emit('talent', { id }); return true;
  }

  // ------------------------------------------------------------------ init / persistence helpers
  function load(state) { S = migrate(state);
    if (S.runStart === undefined) S.runStart = S.ascensions > 0 ? Math.min(tal('head'), Math.floor((S.bestG - 1) / 10)) * 10 + 1 : 1; refillQuests(); recompute(); startCombat(); refreshDaily(); refreshExped(); towerSeasonFix(); return S; }
  function create(name, cls) { S = newState(name, cls); S.skills[CLASSES[cls].skills[0].id] = 1; refillQuests(); recompute(); startCombat(); refreshDaily(); refreshExped(); towerSeasonFix(); return S; }
  function serialize() { S.lastSave = now(); return JSON.stringify(S); }

  return {
    on, emit, fmt, fmtTime, rnd, pick, clamp,
    get S() { return S; }, get D() { return Dd; }, get C() { return C; },
    create, load, serialize, migrate, recompute, computeStats, powerOf, compare, drAt,
    zoneIdx, stageOf, stageLabel, isBossStage, zoneCleared, invCap, canEquip, itemMain,
    setPieces, tick, setStage, challengeBoss, castSkill, skillRank, rankUp, allocate, autoAllocate, respec,
    equipFromInv, unequip, sellItem, sellBelow, findItem, upgradeItem, fuse, fuseCost, enchant, craft, buy,
    startDungeon, startWorldBoss, offline, questState, claimQuest, refillQuests, checkAch,
    soulsPreview, ascend, buyTalent, train, trainCost, tal, boostActive, makeItem, rollRarity, addItem, startCombat,
    dayKey, seasonKey, weeklyZone, mRank, masterySpent, masteryCanUp, masteryUp, masteryReset, masteryResetCost,
    hatchEgg, petFeed, petFeedCost, petSetActive, petOwned, refreshDaily, claimContract, claimDailyChest, claimLogin, contractGold,
    buyCosmetic, startTower, finishTower, towerStartFloor, towerZone, refreshExped, expedSlots, expedDur, expedSend, expedCollect, profileUnlocks, setProfile,
  };
})();
if (typeof module !== 'undefined') module.exports = Engine;
