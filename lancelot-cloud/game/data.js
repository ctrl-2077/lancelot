// ============================================================================
// DATA — every number that shapes the game lives here (balance is centralised)
// ============================================================================
const DATA = (() => {
  const RARITIES = [
    { id: 0, name: 'Commun', color: '#cfc8b8', glow: 'rgba(207,200,184,0)', mult: 1.0, affixes: 0, w: 640 },
    { id: 1, name: 'Peu commun', color: '#62d46a', glow: 'rgba(98,212,106,.45)', mult: 1.28, affixes: 1, w: 250 },
    { id: 2, name: 'Rare', color: '#4fa9ff', glow: 'rgba(79,169,255,.55)', mult: 1.65, affixes: 2, w: 85 },
    { id: 3, name: 'Épique', color: '#c06bff', glow: 'rgba(192,107,255,.6)', mult: 2.15, affixes: 3, w: 20 },
    { id: 4, name: 'Légendaire', color: '#ffa733', glow: 'rgba(255,167,51,.7)', mult: 2.9, affixes: 4, w: 4.2 },
    { id: 5, name: 'Mythique', color: '#ff4466', glow: 'rgba(255,68,102,.8)', mult: 3.9, affixes: 5, w: 0.7 },
  ];

  const SLOTS = [
    { id: 'weapon', name: 'Arme' }, { id: 'helm', name: 'Casque' }, { id: 'armor', name: 'Armure' },
    { id: 'boots', name: 'Bottes' }, { id: 'amulet', name: 'Amulette' }, { id: 'ring', name: 'Anneau' },
  ];

  // Raven Fantasy Icons [row, col], one per rarity (commun → mythique)
  const ICONS = {
    sword: [[111, 0], [99, 3], [104, 3], [108, 4], [105, 0], [107, 4]],
    hammer: [[111, 9], [97, 3], [102, 3], [104, 1], [106, 9], [99, 1]],
    staff: [[111, 5], [98, 2], [103, 2], [106, 14], [105, 9], [106, 15]],
    bow: [[111, 4], [99, 9], [104, 9], [109, 5], [112, 13], [112, 12]],
    dagger: [[111, 6], [99, 7], [104, 7], [107, 7], [112, 1], [107, 3]],
    helm: [[119, 0], [119, 4], [122, 4], [119, 10], [119, 6], [114, 7]],
    armor: [[120, 0], [126, 0], [116, 0], [123, 1], [120, 6], [130, 3]],
    boots: [[121, 0], [121, 4], [124, 4], [127, 4], [121, 6], [135, 3]],
    amulet: [[129, 0], [115, 6], [136, 0], [136, 4], [136, 1], [136, 5]],
    ring: [[115, 2], [115, 3], [128, 12], [115, 5], [128, 13], [136, 9]],
  };
  // items.zip (16x16, packed 32 per row in items16.png): icon pools per family, [row, col, 'x']
  const X = n => [Math.floor(n / 32), n % 32, 'x'];
  const ICON16 = {
    sword: [1, 3, 4, 5, 6, 7, 10, 11, 12, 14, 17, 19, 20],
    dagger: [2, 8, 9, 15, 18, 122, 123],
    hammer: [61, 62, 64, 65, 67, 68, 69, 71, 72, 73, 74, 75, 132],
    staff: [127, 128, 129, 130, 131, 133, 134, 137, 138, 139, 141, 142, 143, 145, 146, 883, 884, 886, 895, 900],
    bow: [147, 148, 149, 150, 151, 186, 187, 188, 189, 190, 191],
    helm: [202, 203, 204, 206, 215, 216, 218, 219, 295, 296, 297, 298, 299, 300, 301, 878, 879],
    armor: [221, 222, 224, 225, 226, 227, 228, 229, 231, 232, 233, 234, 235, 236, 237, 238, 239, 240, 318, 319, 320, 875],
    boots: [261, 262, 263, 264, 265, 267, 268, 269, 270, 271, 272, 276, 277, 278],
    amulet: [166, 167, 168, 170, 867, 868, 888, 890],
    ring: [535, 538, 548, 872, 873, 894],
  };

  // Special effects shared by sets and unique legendaries (engine hooks in heroDamage / hurtHero / killMob)
  const FX = {
    echo: { name: 'Écho', d: v => `${Math.round(v * 100)} % de chances qu'un coup critique frappe une seconde fois (50 % des dégâts).` },
    execute: { name: 'Exécution', d: v => `+${Math.round(v * 100)} % de dégâts contre les ennemis sous 30 % de vie.` },
    bossDmg: { name: 'Tueur de titans', d: v => `+${Math.round(v * 100)} % de dégâts contre les élites et les boss.` },
    thorns: { name: 'Épines', d: v => `Renvoie ${Math.round(v * 100)} % des dégâts subis à l'attaquant.` },
    firstStrike: { name: 'Premier sang', d: v => `Le premier coup contre chaque ennemi inflige ×${v} dégâts.` },
    lastStand: { name: 'Dernier rempart', d: v => `Sous 35 % de vie : +${Math.round(v * 100)} % de dégâts et −25 % de dégâts subis.` },
    siphon: { name: 'Siphon d\'âme', d: v => `Chaque ennemi vaincu rend ${Math.round(v * 100)} % de la vie max.` },
    reap: { name: 'Moisson', d: v => `Les ennemis normaux sous ${Math.round(v * 100)} % de vie sont fauchés d'un coup.` },
    rebirth: { name: 'Renaissance', d: () => `Un coup fatal vous laisse à 30 % de vie au lieu de vous tuer (une fois par minute).` },
  };
  const STATK = { dmg: 'Dégâts', critC: 'Chance critique', critD: 'Dégâts critiques', aspd: 'Vitesse d\'attaque', hpPct: 'Vie max', gold: 'Or trouvé', xp: 'Expérience', ls: 'Vol de vie', mf: 'Découverte', cdr: 'Recharge', regen: 'Régénération', dodge: 'Esquive', skillPow: 'Puissance des compétences', armorPct: 'Armure' };

  // Item sets: one per region, dropped by that region's elites, bosses and crypt (épique or better)
  const SETS = {
    forest: { z: 0, name: 'Écorce de l\'Ancien', of: 'de l\'Ancien', icon: 230, b: [[2, { hpPct: 12, regen: 1.5 }], [4, {}, { siphon: 0.03 }], [6, { dmg: 20 }, { thorns: 0.25 }]] },
    village: { z: 1, name: 'Butin de Grokk', of: 'du Pillard', icon: 169, b: [[2, { gold: 20 }], [4, { dmg: 15, aspd: 8 }], [6, {}, { firstStrike: 3 }]] },
    dungeon: { z: 2, name: 'Linceul du Liche', of: 'du Liche', icon: 146, b: [[2, { cdr: 8 }], [4, { skillPow: 0.25 }], [6, {}, { echo: 0.25 }]] },
    mountains: { z: 3, name: 'Peau du Wendigo', of: 'du Wendigo', icon: 218, b: [[2, { armorPct: 20 }], [4, { hpPct: 20 }], [6, {}, { lastStand: 0.4 }]] },
    desert: { z: 4, name: 'Regard de Méduse', of: 'de la Gorgone', icon: 540, b: [[2, { critC: 5 }], [4, { critD: 40 }], [6, {}, { execute: 1.0 }]] },
    swamp: { z: 5, name: 'Venin du Marais', of: 'des Tourbières', icon: 867, b: [[2, { ls: 3 }], [4, { regen: 4, hpPct: 10 }], [6, { ls: 4 }, { thorns: 0.4 }]] },
    deadrealm: { z: 6, name: 'Faux de la Faucheuse', of: 'de la Faucheuse', icon: 111, b: [[2, { xp: 20 }], [4, { dodge: 8 }], [6, {}, { reap: 0.15 }]] },
    castle: { z: 7, name: 'Couronne d\'Azgaroth', of: 'd\'Azgaroth', icon: 214, b: [[2, { dmg: 15 }], [4, {}, { bossDmg: 0.3 }], [6, { aspd: 25, critD: 60 }]] },
    celestial: { z: 8, name: 'Ailes du Séraphin', of: 'du Séraphin', icon: 545, b: [[2, { mf: 30 }], [4, { hpPct: 15, dmg: 15 }], [6, {}, { rebirth: 1 }]] },
  };
  // Unique legendaries: fixed name, icon and power; minimum item level so they stay a goal
  const UNIQUES = {
    fendeciel: { name: 'Fendeciel', slot: 'weapon', fam: 'sword', icon: 13, min: 15, fx: { echo: 0.35 }, lore: 'On raconte qu\'elle a fendu un nuage d\'orage en deux.' },
    aube: { name: 'Marteau de l\'Aube', slot: 'weapon', fam: 'hammer', icon: 63, min: 15, fx: { siphon: 0.04 }, st: { hpPct: 10 }, lore: 'Chaque coup sonne comme une cloche de matines.' },
    merlin: { name: 'Bâton de Merlin', slot: 'weapon', fam: 'staff', icon: 144, min: 15, st: { skillPow: 0.4, cdr: 10 }, lore: 'L\'enchanteur l\'a oublié dans un chêne. Le chêne s\'en souvient.' },
    artemis: { name: 'Arc d\'Artémis', slot: 'weapon', fam: 'bow', icon: 192, min: 15, fx: { firstStrike: 4 }, lore: 'La première flèche ne manque jamais son cœur.' },
    vipere: { name: 'Croc de la Vipère', slot: 'weapon', fam: 'dagger', icon: 16, min: 15, fx: { execute: 1.5 }, lore: 'Le poison ne tue pas vite. Il tue sûrement.' },
    lancelot: { name: 'Heaume de Lancelot', slot: 'helm', icon: 205, min: 30, fx: { rebirth: 1 }, lore: 'Le premier chevalier ne tombe jamais deux fois.' },
    graal: { name: 'Cuirasse du Graal', slot: 'armor', icon: 223, min: 30, fx: { thorns: 0.5 }, lore: 'Qui la frappe se blesse de sa propre colère.' },
    morgane: { name: 'Manteau de Morgane', slot: 'armor', icon: 876, min: 45, fx: { lastStand: 0.6 }, lore: 'La fée l\'a tissé de crépuscule et de rancune.' },
    lieues: { name: 'Bottes de sept lieues', slot: 'boots', icon: 266, min: 20, st: { aspd: 20, dodge: 6 }, lore: 'Un pas, une vallée. Deux pas, un royaume.' },
    dragon: { name: 'Cœur de dragon', slot: 'amulet', icon: 869, min: 35, fx: { bossDmg: 0.4 }, lore: 'Il bat encore, lentement, une fois par siècle.' },
    dame: { name: 'Larme de la Dame du Lac', slot: 'amulet', icon: 870, min: 25, st: { regen: 6, hpPct: 15 }, lore: 'Une goutte du lac où dort Excalibur.' },
    fee: { name: 'Anneau de Morgane', slot: 'ring', icon: 561, min: 50, fx: { reap: 0.15 }, lore: 'Il murmure le nom de ceux qui vont tomber.' },
    arthur: { name: 'Sceau d\'Arthur', slot: 'ring', icon: 892, min: 20, st: { gold: 40, mf: 40 }, lore: 'Le roi scellait ses lois avec. Les marchands s\'inclinent encore.' },
    azhul: { name: 'Œil d\'Azhul', slot: 'ring', icon: 559, min: 60, st: { critD: 80, critC: 4 }, lore: 'Arraché au dragon ancestral. Il voit les points faibles.' },
  };
  const UI_ICONS = {
    str: [41, 0], def: [41, 7], vit: [41, 2], int: [41, 3], luk: [41, 11], atk: [41, 14], spd: [41, 10],
    star: [0, 11], gold: [10, 10], gem: [10, 0], key: [4, 7], potion: [17, 4], mf: [7, 7], bag: [0, 0],
    gear: [0, 1], chest: [0, 5], map: [0, 7], book: [0, 8], quest: [0, 12], trophy: [0, 14], house: [0, 15],
    mountain: [1, 2], cave: [1, 7], castle: [2, 3], church: [2, 4], money: [9, 15], skull: [53, 13],
    soul: [48, 6], anvil: [7, 12], scroll: [18, 9], heart: [41, 2], shield: [41, 7], crit: [41, 15],
    boss: [53, 15], xp: [41, 5], clock: [20, 12], portal: [20, 14], crown: [8, 4],
  };

  // Base names per weapon family & tier (tier = floor(ilvl / 10))
  const BASES = {
    sword: ['Épée courte', 'Lame de fer', 'Épée longue', 'Espadon', 'Lame runique', 'Flamberge', 'Épée d\'apparat', 'Lame des rois', 'Épée astrale', 'Lame céleste'],
    hammer: ['Gourdin', 'Masse ferrée', 'Marteau de guerre', 'Fléau', 'Masse bénie', 'Marteau sacré', 'Étoile du matin', 'Masse du jugement', 'Marteau astral', 'Marteau céleste'],
    staff: ['Bâton noueux', 'Baguette', 'Bâton de chêne', 'Bâton orné', 'Sceptre runique', 'Bâton d\'arcane', 'Sceptre d\'onyx', 'Bâton du vide', 'Sceptre astral', 'Bâton céleste'],
    bow: ['Arc court', 'Arc de chasse', 'Arc long', 'Arc composite', 'Arc elfique', 'Arc de corne', 'Arc runique', 'Arc des tempêtes', 'Arc astral', 'Arc céleste'],
    dagger: ['Couteau', 'Dague', 'Stylet', 'Kriss', 'Dague runique', 'Lame d\'ombre', 'Croc de vipère', 'Murmure', 'Dague astrale', 'Dague céleste'],
    helm: ['Capuche', 'Casque de cuir', 'Camail', 'Heaume', 'Heaume runique', 'Grand heaume', 'Couronne d\'acier', 'Heaume du vide', 'Diadème astral', 'Heaume céleste'],
    armor: ['Tunique', 'Cuirasse de cuir', 'Cotte de mailles', 'Brigandine', 'Armure runique', 'Plastron', 'Harnois', 'Armure du vide', 'Armure astrale', 'Armure céleste'],
    boots: ['Sandales', 'Bottes de cuir', 'Bottes cloutées', 'Grèves', 'Bottes runiques', 'Solerets', 'Bottes d\'ombre', 'Pas du vide', 'Bottes astrales', 'Bottes célestes'],
    amulet: ['Pendentif', 'Médaillon', 'Talisman', 'Amulette', 'Torque runique', 'Collier d\'onyx', 'Phylactère', 'Cœur du vide', 'Amulette astrale', 'Étoile céleste'],
    ring: ['Anneau', 'Bague de fer', 'Chevalière', 'Anneau d\'argent', 'Anneau runique', 'Bague d\'onyx', 'Sceau ancien', 'Anneau du vide', 'Anneau astral', 'Anneau céleste'],
  };
  const PREFIX = { str: 'brutal', int: 'ésotérique', vit: 'robuste', def: 'renforcé', luk: 'chanceux', dmg: 'cruel', critC: 'précis', critD: 'meurtrier', aspd: 'vif', hpPct: 'vigoureux', gold: 'doré', xp: 'savant', ls: 'vampirique', mf: 'fouineur', cdr: 'fluide', regen: 'vivace' };
  const SUFFIX = ['', '', ' des Anciens', ' du Crépuscule', ' de la Légende', ' de l\'Éternité'];

  // Affixes: v(ilvl) returns the max roll before rarity multiplier
  const AFFIXES = {
    str: { name: 'Force', fmt: 'flat', v: i => 2 + i * 0.6 },
    int: { name: 'Intelligence', fmt: 'flat', v: i => 2 + i * 0.6 },
    vit: { name: 'Vitalité', fmt: 'flat', v: i => 2 + i * 0.6 },
    def: { name: 'Défense', fmt: 'flat', v: i => 2 + i * 0.6 },
    luk: { name: 'Chance', fmt: 'flat', v: i => 2 + i * 0.5 },
    dmg: { name: 'Dégâts', fmt: 'pct', v: () => 6 },
    critC: { name: 'Chance critique', fmt: 'pct', v: () => 2.4 },
    critD: { name: 'Dégâts critiques', fmt: 'pct', v: () => 14 },
    aspd: { name: 'Vitesse d\'attaque', fmt: 'pct', v: () => 5 },
    hpPct: { name: 'Vie max', fmt: 'pct', v: () => 6 },
    gold: { name: 'Or trouvé', fmt: 'pct', v: () => 10 },
    xp: { name: 'Expérience', fmt: 'pct', v: () => 7 },
    ls: { name: 'Vol de vie', fmt: 'pct', v: () => 1.2 },
    mf: { name: 'Découverte d\'objets', fmt: 'pct', v: () => 8 },
    cdr: { name: 'Récupération', fmt: 'pct', v: () => 3 },
    regen: { name: 'Régénération /s', fmt: 'pct', v: () => 0.35 },
  };

  const STATS = [
    { id: 'str', name: 'Force', short: 'FOR', desc: 'Puissance des attaques physiques. +1,5 % dégâts par point pour les classes martiales.' },
    { id: 'def', name: 'Défense', short: 'DÉF', desc: 'Réduit les dégâts subis. 1 point = 1,5 armure.' },
    { id: 'vit', name: 'Vitalité', short: 'VIT', desc: 'Augmente la vie maximale (+8 PV et +0,5 % par point).' },
    { id: 'int', name: 'Intelligence', short: 'INT', desc: 'Puissance des compétences (+0,5 % par point) et récupération.' },
    { id: 'luk', name: 'Chance', short: 'CHA', desc: 'Critiques (+0,1 % par point), or et découverte d\'objets rares.' },
  ];

  // ---------------------------------------------------------------- classes
  const CLASSES = {
    warrior: {
      name: 'Guerrier', sprite: { anim: 'soldier' }, weapon: 'sword', primary: 'str', aspd: 1.05, atkMult: 1.0, hpMult: 1.15, range: 'melee',
      base: { str: 8, def: 6, vit: 8, int: 2, luk: 3 }, growth: { str: 2, def: 1, vit: 2, int: 0, luk: 0 },
      desc: 'Un vétéran indestructible. Frappe large, encaisse tout et se soigne en combattant.',
      skills: [
        { id: 'whirl', name: 'Frappe tournoyante', icon: [45, 4], cd: 6, lvl: 1, kind: 'multi', hits: 3, pow: r => 0.8 + 0.12 * r, fx: 'slash', desc: r => `Trois coups rapides de ${pct(0.8 + 0.12 * r)} des dégâts.` },
        { id: 'warcry', name: 'Cri de guerre', icon: [54, 3], cd: 20, lvl: 6, kind: 'buff', buff: 'atk', dur: 8, pow: r => 0.3 + 0.05 * r, fx: 'atkup', desc: r => `+${pct(0.3 + 0.05 * r)} de dégâts pendant 8 s.` },
        { id: 'ironskin', name: 'Peau de fer', icon: [53, 4], cd: 25, lvl: 14, kind: 'shield', dur: 10, pow: r => 0.25 + 0.03 * r, fx: 'defup', desc: r => `Bouclier de ${pct(0.25 + 0.03 * r)} de la vie max (10 s).` },
      ],
      passive: { id: 'bloodlust', name: 'Soif de sang', icon: [46, 6], desc: r => `+${(r * 1).toFixed(0)} % de vol de vie.`, apply: (s, r) => { s.ls += r * 1; } },
    },
    mage: {
      name: 'Mage', sprite: { sheet: 'rogues', r: 4, c: 1 }, weapon: 'staff', primary: 'int', aspd: 0.8, atkMult: 1.15, hpMult: 0.9, range: 'cast',
      base: { str: 2, def: 3, vit: 5, int: 10, luk: 4 }, growth: { str: 0, def: 1, vit: 1, int: 2, luk: 1 },
      desc: 'Érudit des arcanes. Fragile, mais ses sorts pulvérisent des hordes entières.',
      skills: [
        { id: 'fireball', name: 'Boule de feu', icon: [47, 9], cd: 5, lvl: 1, kind: 'nuke', pow: r => 2.2 + 0.25 * r, dot: { type: 'burn', dur: 3, pow: 0.2 }, fx: 'explode', proj: 'fire', desc: r => `${pct(2.2 + 0.25 * r)} de dégâts et brûlure (20 %/s, 3 s).` },
        { id: 'thunder', name: 'Foudre', icon: [49, 2], cd: 9, lvl: 6, kind: 'nuke', pow: r => 3.5 + 0.4 * r, stun: { chance: 0.35, dur: 1.5 }, fx: 'lightning', desc: r => `${pct(3.5 + 0.4 * r)} de dégâts, 35 % d'étourdir 1,5 s.` },
        { id: 'barrier', name: 'Barrière arcanique', icon: [48, 4], cd: 22, lvl: 14, kind: 'shield', dur: 10, pow: r => 0.3 + 0.04 * r, fx: 'absorb', desc: r => `Bouclier de ${pct(0.3 + 0.04 * r)} de la vie max (10 s).` },
      ],
      passive: { id: 'arcana', name: 'Arcanes profondes', icon: [46, 0], desc: r => `+${r * 4} % de puissance des compétences.`, apply: (s, r) => { s.skillPow += r * 0.04; } },
    },
    archer: {
      name: 'Archer', sprite: { sheet: 'rogues', r: 0, c: 2 }, weapon: 'bow', primary: 'luk', aspd: 1.3, atkMult: 0.85, hpMult: 0.95, range: 'ranged',
      base: { str: 4, def: 3, vit: 5, int: 3, luk: 10 }, growth: { str: 1, def: 1, vit: 1, int: 0, luk: 2 },
      desc: 'Œil de faucon et flèches véloces. Le roi des coups critiques.',
      skills: [
        { id: 'pierce', name: 'Tir perçant', icon: [52, 6], cd: 5, lvl: 1, kind: 'nuke', pow: r => 2.2 + 0.25 * r, critBonus: 0.5, fx: 'hity', proj: 'arrow', desc: r => `${pct(2.2 + 0.25 * r)} de dégâts, +50 % de chance critique.` },
        { id: 'rain', name: 'Pluie de flèches', icon: [51, 4], cd: 12, lvl: 6, kind: 'multi', hits: 6, pow: r => 0.7 + 0.08 * r, fx: 'hit', proj: 'arrow', desc: r => `Six flèches de ${pct(0.7 + 0.08 * r)} des dégâts.` },
        { id: 'hawkeye', name: 'Œil de faucon', icon: [41, 15], cd: 20, lvl: 14, kind: 'buff', buff: 'crit', dur: 8, pow: r => 25 + 3 * r, fx: 'haste', desc: r => `+${25 + 3 * r} % de chance critique pendant 8 s.` },
      ],
      passive: { id: 'precision', name: 'Précision', icon: [45, 15], desc: r => `+${r * 5} % de dégâts critiques.`, apply: (s, r) => { s.critD += r * 5; } },
    },
    paladin: {
      name: 'Paladin', sprite: { sheet: 'rogues', r: 2, c: 4 }, weapon: 'hammer', primary: 'str', aspd: 0.95, atkMult: 1.3, hpMult: 1.25, range: 'melee',
      base: { str: 7, def: 8, vit: 9, int: 4, luk: 2 }, growth: { str: 1, def: 2, vit: 2, int: 1, luk: 0 },
      desc: 'Chevalier de la lumière. Soins, protections et châtiments sacrés.',
      skills: [
        { id: 'smite', name: 'Châtiment sacré', icon: [47, 13], cd: 5, lvl: 1, kind: 'nuke', pow: r => 2.4 + 0.3 * r, fx: 'light', desc: r => `${pct(2.4 + 0.3 * r)} de dégâts sacrés.` },
        { id: 'heal', name: 'Lumière guérisseuse', icon: [41, 13], cd: 12, lvl: 6, kind: 'heal', pow: r => 0.25 + 0.03 * r, fx: 'heal', desc: r => `Rend ${pct(0.25 + 0.03 * r)} de la vie max. Lancé sous 65 % de vie.` },
        { id: 'aura', name: 'Aura bénie', icon: [53, 9], cd: 24, lvl: 14, kind: 'buff', buff: 'dr', dur: 10, pow: r => 0.3 + 0.02 * r, fx: 'defup', desc: r => `−${pct(0.3 + 0.02 * r)} de dégâts subis pendant 10 s.` },
      ],
      passive: { id: 'faith', name: 'Foi inébranlable', icon: [41, 2], desc: r => `+${r * 3} % de vie max, d'armure et de dégâts.`, apply: (s, r) => { s.hpPct += r * 3; s.armorPct += r * 3; s.dmg += r * 3; } },
    },
    assassin: {
      name: 'Assassin', sprite: { sheet: 'rogues', r: 0, c: 3 }, weapon: 'dagger', primary: 'str', aspd: 1.45, atkMult: 0.88, hpMult: 0.9, range: 'melee',
      base: { str: 7, def: 3, vit: 5, int: 3, luk: 7 }, growth: { str: 2, def: 0, vit: 1, int: 0, luk: 2 },
      desc: 'Lame silencieuse. Poisons, esquives et exécutions spectaculaires.',
      skills: [
        { id: 'venom', name: 'Lame empoisonnée', icon: [52, 0], cd: 5, lvl: 1, kind: 'nuke', pow: r => 1.2, dot: { type: 'poison', dur: 5, pow: 0.3 }, dotScale: r => 0.3 + 0.05 * r, fx: 'poison', desc: r => `120 % de dégâts et poison (${pct(0.3 + 0.05 * r)}/s, 5 s).` },
        { id: 'shadowstep', name: 'Pas de l\'ombre', icon: [46, 13], cd: 15, lvl: 6, kind: 'buff', buff: 'shadow', dur: 6, pow: r => 3 + Math.floor(r / 4), fx: 'warp', desc: r => `${3 + Math.floor(r / 4)} attaques critiques garanties, +30 % d'esquive (6 s).` },
        { id: 'execute', name: 'Exécution', icon: [53, 13], cd: 10, lvl: 14, kind: 'nuke', pow: r => 3 + 0.3 * r, execute: 0.3, fx: 'skull', desc: r => `${pct(3 + 0.3 * r)} de dégâts, triplés sous 30 % de vie.` },
      ],
      passive: { id: 'shadows', name: 'Ombres', icon: [47, 0], desc: r => `+${(r * 1.5).toFixed(1)} % d'esquive.`, apply: (s, r) => { s.dodge += r * 1.5; } },
    },
  };
  function pct(x) { return Math.round(x * 100) + ' %'; }

  // ---------------------------------------------------------------- monsters
  // sprite: {sheet:'monsters', r, c} (32rogues 32px) or {anim:'orc'} (Tiny RPG 100px frames)
  const M = (r, c) => ({ sheet: 'monsters', r, c });
  const R = (r, c) => ({ sheet: 'rogues', r, c });
  const Q = (rpg, i, big) => (big ? { rpg, i, big } : { rpg, i }); // 48x48 RPG sheets (orcs, undead, dinos, dragons)
  const MONSTERS = {
    rat: { name: 'Rat géant', s: M(6, 11), hp: 0.8, atk: 0.8, lore: 'Gras de grain volé, il ronge même les racines des chênes millénaires.' },
    bat: { name: 'Chauve-souris', s: M(6, 6), hp: 0.7, atk: 0.9, lore: 'Elle chasse au crépuscule et suit l\'odeur du sang frais.' },
    slime: { name: 'Petite gelée', s: M(2, 0), hp: 0.9, atk: 0.7, lore: 'Une flaque vivante. Elle digère lentement ce qu\'elle touche.' },
    spiderling: { name: 'Araignée sylvestre', s: M(6, 9), hp: 0.8, atk: 1.0, lore: 'Les nouvelles-nées de la Mère-Araignée tissent sous les fougères.' },
    wolf: { name: 'Loup sinistre', s: M(6, 10), hp: 1.1, atk: 1.1, lore: 'Meute affamée descendue des crêtes depuis que la forêt s\'est tue.' },
    spirit: { name: 'Esprit des bois', s: M(7, 5), hp: 1.0, atk: 1.0, lore: 'Gardien corrompu d\'une clairière oubliée.' },
    myconid: { name: 'Myconide ancien', s: M(10, 1), hp: 1.6, atk: 1.1, lore: 'Ses spores endorment les voyageurs pour l\'éternité.' },
    broodmother: { name: 'Mère-Araignée', s: M(6, 8), hp: 1, atk: 1, lore: 'Plus vieille que les chênes, elle règne sur la Forêt ancienne.' },

    goblin: { name: 'Gobelin pillard', s: M(0, 2), hp: 0.9, atk: 1.0, lore: 'Petit, rapide, et toujours en bande.' },
    gobarcher: { name: 'Archer gobelin', s: M(0, 5), hp: 0.8, atk: 1.2, lore: 'Il vise mal, mais il tire beaucoup.' },
    kobold: { name: 'Kobold', s: M(9, 1), hp: 1.0, atk: 0.9, lore: 'Ces chiens-lézards fouillent les caves du village.' },
    bandit: { name: 'Bandit', s: R(0, 4), hp: 1.1, atk: 1.1, lore: 'Ancien villageois devenu détrousseur.' },
    zombie: { name: 'Villageois revenu', s: M(4, 4), hp: 1.3, atk: 0.9, lore: 'Il erre encore entre sa maison et le puits.' },
    brute: { name: 'Brute gobeline', s: M(0, 7), hp: 1.6, atk: 1.2, lore: 'Le muscle de la bande. Le cerveau est ailleurs.' },
    grokk: { name: 'Grokk le Pillard', s: { anim: 'orc' }, hp: 1, atk: 1, lore: 'Chef orc qui a mis le village à sac. Sa hache n\'a jamais connu de pierre à aiguiser.' },

    skeleton: { name: 'Squelette', s: M(4, 0), hp: 1.0, atk: 1.0, lore: 'Gardien d\'os qui ne connaît plus le repos.' },
    skelarcher: { name: 'Archer squelette', s: M(4, 1), hp: 0.9, atk: 1.2, lore: 'Ses flèches sifflent dans les couloirs.' },
    ghoul: { name: 'Goule', s: M(4, 5), hp: 1.2, atk: 1.1, lore: 'Dévoreuse de cadavres, attirée par le bruit des combats.' },
    cultist: { name: 'Cultiste', s: M(5, 3), hp: 1.0, atk: 1.2, lore: 'Il psalmodie le nom d\'un dieu enfoui.' },
    deathknight: { name: 'Chevalier de la mort', s: M(4, 3), hp: 1.6, atk: 1.3, lore: 'Lié par serment au Liche, pour toujours.' },
    lich: { name: 'Malakar le Liche', s: M(4, 2), hp: 1, atk: 1, lore: 'Archimage qui a troqué son âme contre l\'éternité. Il garde le Donjon maudit.' },

    ettin: { name: 'Ettin', s: M(1, 0), hp: 1.3, atk: 1.1, lore: 'Deux têtes, aucune idée.' },
    golem: { name: 'Golem de roche', s: M(7, 2), hp: 1.5, atk: 0.9, lore: 'La montagne elle-même s\'est levée.' },
    harpy: { name: 'Harpie', s: M(7, 8), hp: 0.8, atk: 1.2, lore: 'Ses cris déclenchent les avalanches.' },
    barbarian: { name: 'Barbare des neiges', s: R(3, 1), hp: 1.1, atk: 1.2, lore: 'Il ne craint ni le froid ni les héros.' },
    troll: { name: 'Troll', s: M(1, 2), hp: 1.4, atk: 1.1, lore: 'Il se régénère tant qu\'on ne le brûle pas.' },
    ettin2: { name: 'Ettin bicéphale', s: M(1, 1), hp: 1.7, atk: 1.2, lore: 'Les deux têtes sont enfin d\'accord : vous écraser.' },
    wendigo: { name: 'Wendigo du Col', s: M(7, 1), hp: 1, atk: 1, lore: 'Faim éternelle sous un crâne de cerf. Son souffle gèle le sang.' },

    ant: { name: 'Fourmi géante', s: M(6, 4), hp: 1.1, atk: 1.0, lore: 'Une ouvrière de la taille d\'un cheval.' },
    centipede: { name: 'Mille-pattes', s: M(6, 0), hp: 0.9, atk: 1.2, lore: 'Il surgit du sable brûlant.' },
    lizard: { name: 'Homme-lézard', s: M(8, 0), hp: 1.1, atk: 1.1, lore: 'Gardien des ruines ensablées.' },
    basilisk: { name: 'Basilic', s: M(8, 4), hp: 1.3, atk: 1.1, lore: 'Ne croisez jamais son regard.' },
    naga: { name: 'Naga', s: M(7, 4), hp: 1.2, atk: 1.2, lore: 'Prêtresse serpent d\'un temple oublié.' },
    manticore: { name: 'Manticore', s: M(6, 3), hp: 1.7, atk: 1.3, lore: 'Lion, scorpion, et très mauvaise humeur.' },
    medusa: { name: 'Reine Gorgone', s: M(7, 9), hp: 1, atk: 1, lore: 'Son palais est peuplé de statues qui furent des héros.' },

    bigslime: { name: 'Gelée toxique', s: M(2, 1), hp: 1.2, atk: 0.9, lore: 'Elle brûle tout ce qu\'elle englobe.' },
    lamprey: { name: 'Lamproie des marais', s: M(6, 1), hp: 1.0, atk: 1.2, lore: 'Une bouche ronde, mille dents.' },
    worm: { name: 'Ver géant', s: M(6, 2), hp: 1.4, atk: 1.0, lore: 'Il remue la vase depuis des siècles.' },
    hag: { name: 'Sorcière des marais', s: M(5, 4), hp: 1.0, atk: 1.3, lore: 'Elle échange des remèdes contre des années de vie.' },
    cockatrice: { name: 'Cocatrix', s: M(8, 3), hp: 1.1, atk: 1.2, lore: 'Mi-coq, mi-serpent, entièrement agaçante.' },
    slimebody: { name: 'Amas gélatineux', s: M(2, 3), hp: 1.8, atk: 1.2, lore: 'Des gelées fusionnées en une seule masse affamée.' },
    abomination: { name: 'Abomination du Marais', s: { anim: 'blood' }, hp: 1, atk: 1, lore: 'Une masse de chair et de sang née des eaux empoisonnées.' },

    banshee: { name: 'Banshee', s: M(5, 0), hp: 0.9, atk: 1.3, lore: 'Son cri annonce une mort prochaine.' },
    wraith: { name: 'Spectre', s: M(5, 2), hp: 1.0, atk: 1.2, lore: 'Une ombre qui a oublié son nom.' },
    monk: { name: 'Moine sans visage', s: M(3, 0), hp: 1.2, atk: 1.1, lore: 'Il a fait vœu de silence… et de cruauté.' },
    ghoul2: { name: 'Goule affamée', s: M(4, 5), hp: 1.3, atk: 1.2, lore: 'Plus maigre, plus rapide, plus affamée.' },
    cardinal: { name: 'Cardinal impie', s: M(3, 1), hp: 1.8, atk: 1.3, lore: 'Il bénit les morts pour qu\'ils se relèvent.' },
    reaper: { name: 'La Faucheuse', s: M(5, 1), hp: 1, atk: 1, lore: 'Elle n\'attend personne. Tout le monde finit par venir à elle.' },

    imp: { name: 'Diablotin', s: M(11, 1), hp: 0.9, atk: 1.2, lore: 'Messager ricanant des fosses infernales.' },
    minotaur: { name: 'Minotaure', s: M(7, 7), hp: 1.5, atk: 1.2, lore: 'Gardien des couloirs du château.' },
    drake: { name: 'Drake', s: M(8, 1), hp: 1.3, atk: 1.3, lore: 'Jeune dragon nourri aux cendres.' },
    writhing: { name: 'Masse grouillante', s: M(12, 1), hp: 1.2, atk: 1.1, lore: 'Une horreur qui ne devrait pas exister.' },
    lycan: { name: 'Lycanthrope', s: M(6, 5), hp: 1.2, atk: 1.3, lore: 'La lune rouge brille en permanence ici.' },
    horror: { name: 'Horreur rampante', s: M(12, 2), hp: 1.8, atk: 1.4, lore: 'Ce qui reste d\'un héros qui a regardé trop longtemps.' },
    azgaroth: { name: 'Azgaroth, Seigneur Démon', s: { anim: 'demon' }, hp: 1, atk: 1, lore: 'Prince des fosses, il a fait de ce château son trône.' },

    angel: { name: 'Gardien astral', s: M(11, 0), hp: 1.2, atk: 1.2, lore: 'Il protège les portes du ciel contre les mortels.' },
    centaur: { name: 'Centaure stellaire', s: M(7, 3), hp: 1.2, atk: 1.2, lore: 'Archer des constellations.' },
    harpy2: { name: 'Harpie des nuées', s: M(7, 8), hp: 1.0, atk: 1.3, lore: 'Elle niche dans les nuages d\'or.' },
    spirit2: { name: 'Esprit céleste', s: M(7, 5), hp: 1.1, atk: 1.2, lore: 'Une lueur pure… et hostile.' },
    writhingh: { name: 'Écho du vide', s: M(12, 2), hp: 1.3, atk: 1.3, lore: 'Une fissure dans le ciel a laissé passer ceci.' },
    dragonling: { name: 'Dragon d\'éther', s: M(8, 2), hp: 1.9, atk: 1.4, lore: 'Né d\'une étoile mourante.' },
    seraph: { name: 'Séraphin déchu', s: M(11, 0), hp: 1, atk: 1, lore: 'Le premier des anges, le dernier rempart avant l\'Ascension.' },

    // -------- additional bestiary (Orcs, undead NPCs, AnthroDinos, DragonClan packs)
    raptor: { name: 'Raptor d\'ombre', s: Q('dinos', 5), hp: 0.9, atk: 1.2, lore: 'Il chasse en silence entre les racines, plus vite qu\'un cheval au galop.' },
    fernsaur: { name: 'Saurien des fougères', s: Q('dinos', 3), hp: 1.1, atk: 0.9, lore: 'Herbivore placide… jusqu\'à ce qu\'on piétine ses œufs.' },
    orcgrunt: { name: 'Orc maraudeur', s: Q('orcs', 0), hp: 1.2, atk: 1.0, lore: 'Simple soldat de Grokk, il pille d\'abord et réfléchit rarement.' },
    orcraider: { name: 'Pillard encapuchonné', s: Q('orcs', 1), hp: 1.0, atk: 1.2, lore: 'Il met le feu aux granges avant que l\'alarme ne sonne.' },
    orcling: { name: 'Orquelet', s: Q('orcs', 4), hp: 0.8, atk: 1.0, lore: 'Trop jeune pour la guerre, assez vieux pour mordre.' },
    orcshaman: { name: 'Chaman tribal', s: Q('orcs', 7), hp: 0.9, atk: 1.3, lore: 'Il lit l\'avenir dans les cendres des maisons brûlées.' },
    orclieutenant: { name: 'Lieutenant de Grokk', s: Q('orcs', 2), hp: 1.7, atk: 1.2, lore: 'Un œil de fer, une armure volée à un chevalier, et aucune pitié.' },
    boneknight: { name: 'Chevalier d\'os', s: Q('undead', 0), hp: 1.3, atk: 1.0, lore: 'Son armure tient encore debout ; ce qu\'il y a dedans, à peine.' },
    bonewalker: { name: 'Ossuaire ambulant', s: Q('undead', 5), hp: 0.9, atk: 1.0, lore: 'Assemblé à la hâte avec les os de trois défunts.' },
    acolyte: { name: 'Acolyte du Liche', s: Q('undead', 2), hp: 1.0, atk: 1.3, lore: 'Il récite les incantations que son maître a oubliées.' },
    peakorc: { name: 'Orc des cimes', s: Q('orcs', 3), hp: 1.3, atk: 1.1, lore: 'Ses cornes de bélier sont des trophées, pas un casque.' },
    frostdrake: { name: 'Drakonide de givre', s: Q('dragons', 0), hp: 1.2, atk: 1.2, lore: 'Né sous la glace, il respire un brouillard qui fige les lames.' },
    draugr: { name: 'Draugr', s: Q('undead', 4), hp: 1.2, atk: 1.2, lore: 'Guerrier enseveli sous la neige, réveillé par le froid du Wendigo.' },
    trike: { name: 'Tricératops cuirassé', s: Q('dinos', 2), hp: 1.6, atk: 1.0, lore: 'Trois cornes, une carapace, aucune envie de reculer.' },
    lizardlord: { name: 'Seigneur lézard', s: Q('dinos', 0), hp: 1.2, atk: 1.2, lore: 'Il porte la cape des rois qui régnaient avant le sable.' },
    ankylo: { name: 'Ankylo des dunes', s: Q('dinos', 1), hp: 1.6, atk: 0.9, lore: 'Sa queue-massue fend les rochers comme du pain sec.' },
    sauropriest: { name: 'Prêtre sauropode', s: Q('dinos', 7), hp: 1.0, atk: 1.3, lore: 'Gardien des rites solaires du temple enseveli.' },
    bogdrake: { name: 'Dragonnet des tourbières', s: Q('dragons', 1), hp: 1.0, atk: 1.1, lore: 'Il se cache sous sa capuche de mousse et attend les imprudents.' },
    spitter: { name: 'Dilopho cracheur', s: Q('dinos', 6), hp: 1.0, atk: 1.3, lore: 'Sa collerette se déploie juste avant le jet d\'acide.' },
    pteron: { name: 'Ptérodon', s: Q('dinos', 4), hp: 0.9, atk: 1.2, lore: 'Il fond sur sa proie depuis la brume des marais.' },
    phantom: { name: 'Fantôme errant', s: Q('undead', 3), hp: 0.9, atk: 1.3, lore: 'Une âme perdue qui cherche encore la sortie.' },
    sackhead: { name: 'Épouvantail maudit', s: Q('undead', 1), hp: 1.2, atk: 1.1, lore: 'Sous le sac, il n\'y a plus de visage. Seulement la faim.' },
    vampire: { name: 'Comte vampire', s: Q('undead', 7), hp: 1.3, atk: 1.3, lore: 'Il reçoit ses invités au crépuscule. Ils ne repartent jamais.' },
    blackdrake: { name: 'Drakonide noir', s: Q('dragons', 4), hp: 1.3, atk: 1.3, lore: 'Garde personnel d\'Azgaroth, forgé dans la suie des fosses.' },
    ashwyvern: { name: 'Wyverne de cendre', s: Q('dragons', 5), hp: 1.2, atk: 1.3, lore: 'Ses ailes soulèvent des tempêtes de braises.' },
    darklord: { name: 'Seigneur des ténèbres', s: Q('undead', 6), hp: 1.9, atk: 1.4, lore: 'Il a vendu sa couronne au démon et gardé la colère.' },
    warlord: { name: 'Seigneur de guerre orc', s: Q('orcs', 6), hp: 1.4, atk: 1.2, lore: 'Mercenaire au service du château, payé en âmes.' },
    azuredrake: { name: 'Dragon d\'azur', s: Q('dragons', 7), hp: 1.2, atk: 1.3, lore: 'Il nage entre les nuages comme un poisson dans l\'eau.' },
    duskdrake: { name: 'Drakonide crépusculaire', s: Q('dragons', 3), hp: 1.3, atk: 1.2, lore: 'Sentinelle des marches célestes, entre jour et nuit.' },
    ironwyrm: { name: 'Wyrm de fer', s: Q('dragons', 6), hp: 1.4, atk: 1.3, lore: 'Ses écailles ont été forgées par les dieux eux-mêmes.' },
    dragonking: { name: 'Roi dragon écarlate', s: Q('dragons', 2), hp: 2.0, atk: 1.4, lore: 'Héritier d\'Azhul, il garde la route du ciel couronne sur la tête.' },
    orcbrute: { name: 'Orc écorcheur', s: Q('orcs', 5), hp: 1.3, atk: 1.2, lore: 'Il collectionne les casques de ses victimes.' },

    worldboss: { name: 'Azhul, Dragon ancestral', s: Q('dragons', 2, 2.2), hp: 1, atk: 1, lore: 'Il se réveille à intervalles réguliers pour brûler un royaume. Tous les héros s\'unissent alors.' },
  };

  // ---------------------------------------------------------------- zones
  // scene: rendering recipe consumed by render.js (tile coordinates refer to 32rogues tiles.png)
  const ZONES = [
    {
      id: 'forest', name: 'Forêt ancienne', icon: [1, 15], mat: { name: 'Mousse ancienne', icon: [15, 4] },
      mobs: ['rat', 'bat', 'slime', 'spiderling', 'wolf', 'spirit', 'raptor', 'fernsaur'], elite: 'myconid', boss: 'broodmother',
      bossMech: ['poison', 'enrage'], lore: 'Une forêt plus vieille que les royaumes. Depuis que la Mère-Araignée s\'y est éveillée, plus aucun oiseau n\'y chante.',
      scene: { sky: ['#13261f', '#2f5a41', '#7fae7a'], ground: '#2b4a2a', floor: [14, 1, 3], outdoor: true, trees: ['tree1', 'tree2'], bushes: ['bush1', 'bush3'], decor: [[25, 2], [25, 1], [20, 0], [20, 1], [19, 13]], tint: 'rgba(20,50,30,.25)', particles: 'firefly', clouds: true },
    },
    {
      id: 'village', name: 'Village abandonné', icon: [2, 0], mat: { name: 'Lingot terni', icon: [13, 8] },
      mobs: ['goblin', 'gobarcher', 'kobold', 'bandit', 'zombie', 'orcgrunt', 'orcraider', 'orcling', 'orcshaman', 'brute'], elite: 'orclieutenant', boss: 'grokk',
      bossMech: ['heavy', 'enrage'], lore: 'Les orcs de Grokk ont incendié les granges. Seules les fumées et les morts y vivent encore.',
      scene: { sky: ['#221726', '#6b3a3f', '#e28a55'], ground: '#4a3527', floor: [8, 4, 6], outdoor: true, houses: ['black_house1', 'red_house2', 'black_tower', 'red_house1'], bushes: ['bush2'], decor: [[17, 4], [21, 0], [17, 6], [17, 2], [21, 1]], tint: 'rgba(80,30,20,.18)', particles: 'ember', clouds: true },
    },
    {
      id: 'dungeon', name: 'Donjon maudit', icon: [1, 7], mat: { name: 'Os maudit', icon: [13, 13] },
      mobs: ['skeleton', 'skelarcher', 'ghoul', 'cultist', 'rat', 'boneknight', 'bonewalker', 'acolyte'], elite: 'deathknight', boss: 'lich',
      bossMech: ['boneshield', 'drain'], lore: 'Sous la colline, les couloirs du Liche s\'étendent sans fin. Les torches y brûlent sans que personne ne les allume.',
      scene: { wall: [2, 1], wall2: [2, 2], ground: '#1c1a22', floor: [9, 1, 3], outdoor: false, torches: true, decor: [[17, 0], [17, 2], [21, 1], [17, 4]], tint: 'rgba(10,8,20,.35)', particles: 'dust' },
    },
    {
      id: 'mountains', name: 'Montagnes gelées', icon: [1, 2], mat: { name: 'Cristal de givre', icon: [13, 3] },
      mobs: ['ettin', 'golem', 'harpy', 'barbarian', 'wolf', 'troll', 'peakorc', 'frostdrake', 'draugr', 'trike'], elite: 'ettin2', boss: 'wendigo',
      bossMech: ['frost', 'regen'], lore: 'Le col du Nord est pris dans une tempête qui ne s\'arrête jamais. Quelque chose d\'affamé y rôde.',
      scene: { sky: ['#0f1a2e', '#3d5a85', '#b8d3ef'], ground: '#9fb6cf', floor: [12, 1, 3], outdoor: true, peaks: '#5c7699', rocks: ['rock1', 'rock2'], decor: [[18, 0], [18, 1], [25, 3], [25, 2]], tint: 'rgba(160,200,255,.12)', particles: 'snow', clouds: true, frost: true },
    },
    {
      id: 'desert', name: 'Désert oublié', icon: [1, 5], mat: { name: 'Ambre solaire', icon: [10, 3] },
      mobs: ['ant', 'centipede', 'lizard', 'basilisk', 'naga', 'lizardlord', 'ankylo', 'sauropriest'], elite: 'manticore', boss: 'medusa',
      bossMech: ['petrify', 'poison'], lore: 'Un empire entier dort sous les dunes. Ses statues regardent encore vers le palais de la Gorgone.',
      scene: { sky: ['#5a2f1f', '#d97a3c', '#ffd58a'], ground: '#c99a5b', floor: [8, 4, 6], outdoor: true, dunes: '#b9824a', rocks: ['rock3', 'rock4'], decor: [[18, 0], [21, 0], [19, 2], [21, 1]], tint: 'rgba(255,170,80,.08)', particles: 'sand' },
    },
    {
      id: 'swamp', name: 'Marais toxiques', icon: [1, 3], mat: { name: 'Spore vénéneuse', icon: [15, 8] },
      mobs: ['bigslime', 'lamprey', 'worm', 'hag', 'cockatrice', 'myconid', 'bogdrake', 'spitter', 'pteron'], elite: 'slimebody', boss: 'abomination',
      bossMech: ['lifesteal', 'poison'], lore: 'Les eaux ont viré au vert le jour où l\'Abomination est née. Les brumes empoisonnent jusqu\'aux souvenirs.',
      scene: { sky: ['#0b140e', '#1f3a24', '#4b6b3a'], ground: '#1d2e1c', floor: [7, 4, 6], outdoor: true, trees: ['tree3', 'tree4'], bubbles: true, decor: [[22, 2], [22, 3], [20, 1], [20, 0], [25, 0]], tint: 'rgba(60,120,40,.2)', particles: 'bubble', fog: true },
    },
    {
      id: 'deadrealm', name: 'Royaume des morts', icon: [53, 13], mat: { name: 'Essence spectrale', icon: [14, 0] },
      mobs: ['banshee', 'wraith', 'monk', 'ghoul2', 'skeleton', 'zombie', 'phantom', 'sackhead', 'vampire'], elite: 'cardinal', boss: 'reaper',
      bossMech: ['execute', 'drain'], lore: 'La frontière entre les vivants et les morts s\'est effacée. Ici, la Faucheuse moissonne les âmes errantes.',
      scene: { sky: ['#07060d', '#1d1830', '#4a3e66'], ground: '#1a1622', floor: [10, 4, 6], outdoor: true, decor: [[23, 0], [23, 3], [21, 0], [21, 1], [23, 4]], tint: 'rgba(60,40,120,.22)', particles: 'wisp', fog: true, moon: true },
    },
    {
      id: 'castle', name: 'Château démoniaque', icon: [2, 3], mat: { name: 'Cendre infernale', icon: [12, 14] },
      mobs: ['imp', 'minotaur', 'drake', 'writhing', 'lycan', 'cultist', 'blackdrake', 'ashwyvern', 'warlord', 'orcbrute', 'horror'], elite: 'darklord', boss: 'azgaroth',
      bossMech: ['burn', 'enrage'], lore: 'Forteresse taillée dans la roche volcanique. Les flammes y obéissent à Azgaroth.',
      scene: { wall: [3, 1], wall2: [4, 1], ground: '#2a0f10', floor: [11, 1, 3], outdoor: false, braziers: true, decor: [[16, 14], [17, 4], [21, 0]], tint: 'rgba(160,20,10,.22)', particles: 'ember' },
    },
    {
      id: 'celestial', name: 'Dimension céleste', icon: [11, 9], mat: { name: 'Poussière d\'étoile', icon: [10, 9] },
      mobs: ['angel', 'centaur', 'harpy2', 'spirit2', 'writhingh', 'dragonling', 'azuredrake', 'duskdrake', 'ironwyrm'], elite: 'dragonking', boss: 'seraph',
      bossMech: ['breath', 'boneshield', 'enrage'], lore: 'Au-delà des nuages, un royaume de lumière froide. Le Séraphin déchu y attend celui qui osera l\'Ascension.',
      scene: { sky: ['#0d0a2b', '#3a2a7a', '#d0a8ff'], ground: '#5a4fa0', floor: [13, 1, 3], outdoor: true, stars: true, clouds: true, cloudFloor: true, decor: [], tint: 'rgba(200,170,255,.10)', particles: 'star' },
    },
  ];

  const BOSS_MECH = {
    poison: { name: 'Morsure venimeuse', desc: 'Empoisonne toutes les 3 attaques.' },
    enrage: { name: 'Rage', desc: 'Sous 40 % de vie : +60 % de vitesse d\'attaque.' },
    heavy: { name: 'Coup écrasant', desc: 'Toutes les 4 attaques : 250 % de dégâts.' },
    boneshield: { name: 'Bouclier d\'os', desc: 'Se protège toutes les 8 s (12 % de sa vie).' },
    drain: { name: 'Drain de vie', desc: 'Se soigne de 50 % des dégâts infligés.' },
    frost: { name: 'Souffle glacial', desc: 'Gèle le héros : −35 % de vitesse d\'attaque.' },
    regen: { name: 'Régénération', desc: 'Régénère 1 % de sa vie par seconde.' },
    petrify: { name: 'Regard pétrifiant', desc: 'Pétrifie le héros 2 s toutes les 10 s.' },
    lifesteal: { name: 'Festin sanglant', desc: 'Vole 30 % des dégâts infligés.' },
    execute: { name: 'Moisson', desc: 'Dégâts doublés si le héros a moins de 40 % de vie.' },
    burn: { name: 'Flammes infernales', desc: 'Embrase le héros toutes les 5 s.' },
    breath: { name: 'Souffle stellaire', desc: 'Toutes les 7 s : 300 % de dégâts et brûlure.' },
  };

  const ELITE_AFFIX = [
    { id: 'tough', name: 'Robuste', hp: 1.6 }, { id: 'swift', name: 'Rapide', spd: 1.4 },
    { id: 'vamp', name: 'Vampirique', ls: 0.25 }, { id: 'thorns', name: 'Épineux', thorns: 0.1 }, { id: 'brutal', name: 'Brutal', atk: 1.5 },
  ];

  // ---------------------------------------------------------------- balance curves
  const BAL = {
    killsPerStage: 6, bossTime: 30, respawn: 0.55, heroRespawn: 2.5,
    mHp: g => 28 * Math.pow(1.215, g - 1), mAtk: g => 3.6 * Math.pow(1.19, g - 1),
    mGold: g => 2.2 * Math.pow(1.16, g - 1), mXp: g => 4 * Math.pow(1.142, g - 1),
    armorK: g => 12 * Math.pow(1.105, g - 1), // armor needed for 50 % reduction
    eliteHp: 3, eliteAtk: 1.35, bossHp: 8, bossAtk: 1.5, bossGold: 12, bossXp: 10, eliteGold: 3, eliteXp: 3,
    xpNeed: L => Math.floor(14 * Math.pow(1.142, L - 1) * (1 + L * 0.08)),
    statPointsPerLevel: 5,
    itemAtk: i => 5 * Math.pow(1.105, i - 1), itemDef: i => 3 * Math.pow(1.105, i - 1), itemHp: i => 16 * Math.pow(1.105, i - 1),
    dropChance: 0.11, matChance: 0.14, upgradeMax: 10,
    upgradeCost: (it) => Math.floor(45 * Math.pow(1.145, it.ilvl - 1) * Math.pow(1.6, it.up) * (1 + it.rarity * 0.35)),
    upgradeMat: (it) => Math.ceil((it.up + 1) * (1 + it.rarity) * 0.6),
    sellValue: (it) => Math.floor(4 * Math.pow(1.12, it.ilvl - 1) * (1 + it.rarity * it.rarity * 0.8) * (1 + it.up * 0.3)),
    craftCost: (g) => Math.floor(60 * Math.pow(1.14, g - 1)), enchantCost: (it) => Math.floor(30 * Math.pow(1.13, it.ilvl - 1) * (1 + it.rarity)),
    respecCost: L => Math.floor(50 * Math.pow(1.1, L)),
    offlineBaseHours: 8, worldBossEvery: 20 * 60, worldBossTime: 45,
    souls: maxG => maxG <= 40 ? 0 : Math.floor(Math.pow((maxG - 40) / 10 + 1.5, 2.3) * 3),
  };

  const SHOP = [
    { id: 'potion', name: 'Potion de soin', icon: [17, 4], cur: 'gold', cost: s => Math.floor(40 * Math.pow(1.13, s.maxG - 1)), desc: 'Bue automatiquement sous 30 % de vie : rend 50 %.', max: 20 },
    { id: 'bag', name: 'Sacoche de cuir', icon: [0, 0], cur: 'gold', cost: s => Math.floor(500 * Math.pow(2.2, s.bagUp)), desc: '+6 emplacements d\'inventaire.', max: 11 },
    { id: 'xpboost', name: 'Parchemin de sagesse', icon: [18, 9], cur: 'gems', cost: () => 25, desc: 'Expérience ×2 pendant 30 min.' },
    { id: 'goldboost', name: 'Bourse enchantée', icon: [9, 15], cur: 'gems', cost: () => 25, desc: 'Or ×2 pendant 30 min.' },
    { id: 'key', name: 'Clé de donjon', icon: [4, 7], cur: 'gems', cost: () => 15, desc: 'Ouvre un donjon.' },
    { id: 'gatherer', name: 'Comptoir de collecte', icon: [7, 12], cur: 'gold', cost: s => Math.floor(800 * Math.pow(2.6, s.gatherUp)), desc: '+50 % de matériaux récoltés passivement.', max: 15 },
    { id: 'chest', name: 'Coffre du marchand', icon: [0, 5], cur: 'gems', cost: () => 40, desc: 'Un objet rare ou mieux de votre zone.' },
  ];

  // Gold sink: permanent trainings for the current run (reset on Ascension)
  const TRAINING = [
    { id: 'atk', name: 'Maniement d\'armes', icon: [41, 14], cost: n => Math.floor(40 * Math.pow(1.135, n)), per: 6, desc: n => `+${n * 6} % de dégâts` },
    { id: 'hp', name: 'Endurance', icon: [41, 2], cost: n => Math.floor(40 * Math.pow(1.135, n)), per: 6, desc: n => `+${n * 6} % de vie` },
    { id: 'gold', name: 'Marchandage', icon: [10, 10], cost: n => Math.floor(120 * Math.pow(1.2, n)), per: 4, desc: n => `+${n * 4} % d'or` },
  ];

  const TALENTS = [
    { id: 'power', name: 'Puissance ancestrale', icon: [41, 14], max: 50, cost: r => Math.ceil(1 * Math.pow(1.35, r)), desc: r => `Dégâts ×${Math.pow(1.2, r).toFixed(2)}` },
    { id: 'vigor', name: 'Vigueur des anciens', icon: [41, 2], max: 50, cost: r => Math.ceil(1 * Math.pow(1.35, r)), desc: r => `Vie ×${Math.pow(1.2, r).toFixed(2)}` },
    { id: 'fortune', name: 'Fortune', icon: [10, 10], max: 30, cost: r => Math.ceil(1 * Math.pow(1.4, r)), desc: r => `+${r * 25} % d'or` },
    { id: 'wisdom', name: 'Sagesse', icon: [18, 9], max: 30, cost: r => Math.ceil(1 * Math.pow(1.4, r)), desc: r => `+${r * 20} % d'expérience` },
    { id: 'luck', name: 'Bonne étoile', icon: [41, 11], max: 20, cost: r => Math.ceil(2 * Math.pow(1.45, r)), desc: r => `+${r * 15} % de découverte d'objets` },
    { id: 'haste', name: 'Célérité', icon: [41, 10], max: 15, cost: r => Math.ceil(3 * Math.pow(1.5, r)), desc: r => `+${r * 4} % de vitesse d'attaque` },
    { id: 'nomad', name: 'Veilleur nocturne', icon: [20, 12], max: 8, cost: r => Math.ceil(3 * Math.pow(1.6, r)), desc: r => `+${r * 2} h de progression hors ligne` },
    { id: 'head', name: 'Départ éclair', icon: [1, 2], max: 6, cost: r => Math.ceil(5 * Math.pow(1.8, r)), desc: r => `Recommence à la zone ${r + 1} (si déjà atteinte). Les éclats ne comptent que la progression au-delà du point de départ.` },
    { id: 'mastery', name: 'Maîtrise', icon: [0, 8], max: 10, cost: r => Math.ceil(4 * Math.pow(1.6, r)), desc: r => `+${r} point(s) de compétence au départ` },
    { id: 'treasure', name: 'Trésor caché', icon: [0, 5], max: 6, cost: r => Math.ceil(6 * Math.pow(2, r)), desc: r => r ? `Commence avec ${(1000 * Math.pow(4, r)).toLocaleString('fr-FR')} or` : 'Commence avec de l\'or' },
  ];

  // Quest chain — introduces systems one at a time. t: type, n: target, rw: reward
  const QUESTS = [
    { t: 'kill', n: 5, name: 'Premier sang', desc: 'Vaincre 5 monstres', rw: { gold: 30 } },
    { t: 'equip', n: 1, name: 'Bien équipé', desc: 'Équiper un objet', rw: { gold: 50 } },
    { t: 'stage', n: 5, name: 'Sous les fougères', desc: 'Atteindre l\'étape 1-5', rw: { gold: 120, gems: 5 } },
    { t: 'stat', n: 5, name: 'Entraînement', desc: 'Répartir 5 points de caractéristique', rw: { gold: 150 } },
    { t: 'skill', n: 1, name: 'Premier talent', desc: 'Améliorer une compétence', rw: { gold: 200 } },
    { t: 'boss', n: 1, name: 'La Mère-Araignée', desc: 'Vaincre le boss de la Forêt ancienne', rw: { gold: 500, gems: 10, keys: 1 } },
    { t: 'upgrade', n: 1, name: 'Chez le forgeron', desc: 'Améliorer un objet à la forge', rw: { gold: 600 } },
    { t: 'level', n: 15, name: 'Aguerri', desc: 'Atteindre le niveau 15', rw: { gems: 10 } },
    { t: 'kill', n: 200, name: 'Chasseur', desc: 'Vaincre 200 monstres', rw: { gold: 1500 } },
    { t: 'boss', n: 2, name: 'Le Pillard', desc: 'Vaincre Grokk le Pillard', rw: { gold: 2500, gems: 15, keys: 1 } },
    { t: 'fuse', n: 1, name: 'Alchimie', desc: 'Fusionner trois objets', rw: { gems: 10 } },
    { t: 'dungeon', n: 1, name: 'Profondeurs', desc: 'Terminer un donjon', rw: { gems: 15, keys: 1 } },
    { t: 'rarity', n: 3, name: 'Éclat violet', desc: 'Équiper un objet épique', rw: { gold: 6000, gems: 10 } },
    { t: 'boss', n: 3, name: 'Le Liche', desc: 'Vaincre Malakar le Liche', rw: { gold: 12000, gems: 20, keys: 2 } },
    { t: 'worldboss', n: 1, name: 'L\'appel du dragon', desc: 'Affronter Azhul, le boss mondial', rw: { gems: 20 } },
    { t: 'level', n: 35, name: 'Vétéran', desc: 'Atteindre le niveau 35', rw: { gems: 20 } },
    { t: 'boss', n: 4, name: 'Le col du Nord', desc: 'Vaincre le Wendigo', rw: { gold: 60000, gems: 25, keys: 2 } },
    { t: 'ascend', n: 1, name: 'Renaissance', desc: 'Accomplir une Ascension', rw: { gems: 50 } },
    { t: 'upgradeLvl', n: 5, name: 'Acier trempé', desc: 'Porter un objet amélioré à +5', rw: { gems: 20 } },
    { t: 'boss', n: 5, name: 'Les sables', desc: 'Vaincre la Reine Gorgone', rw: { gems: 30, keys: 2 } },
    { t: 'rarity', n: 4, name: 'Lueur dorée', desc: 'Équiper un objet légendaire', rw: { gems: 30 } },
    { t: 'boss', n: 6, name: 'Le marais', desc: 'Vaincre l\'Abomination', rw: { gems: 35, keys: 2 } },
    { t: 'boss', n: 7, name: 'Moisson', desc: 'Vaincre la Faucheuse', rw: { gems: 40, keys: 3 } },
    { t: 'boss', n: 8, name: 'Le trône de feu', desc: 'Vaincre Azgaroth', rw: { gems: 50, keys: 3 } },
    { t: 'boss', n: 9, name: 'Au-delà du ciel', desc: 'Vaincre le Séraphin déchu', rw: { gems: 100 } },
    { t: 'rarity', n: 5, name: 'Mythe vivant', desc: 'Équiper un objet mythique', rw: { gems: 100 } },
    { t: 'level', n: 100, name: 'Légende', desc: 'Atteindre le niveau 100', rw: { gems: 150 } },
  ];

  // Achievements: permanent bonuses that survive Ascension
  const ACH = [
    { id: 'k100', name: 'Massacreur', desc: 'Vaincre 100 monstres', t: 'kills', n: 100, bonus: { dmg: 2 } },
    { id: 'k1k', name: 'Fléau', desc: 'Vaincre 1 000 monstres', t: 'kills', n: 1000, bonus: { dmg: 4 } },
    { id: 'k10k', name: 'Apocalypse', desc: 'Vaincre 10 000 monstres', t: 'kills', n: 10000, bonus: { dmg: 6 } },
    { id: 'k100k', name: 'Fin des temps', desc: 'Vaincre 100 000 monstres', t: 'kills', n: 100000, bonus: { dmg: 10 } },
    { id: 'l10', name: 'Apprenti', desc: 'Niveau 10', t: 'level', n: 10, bonus: { hp: 2 } },
    { id: 'l25', name: 'Compagnon', desc: 'Niveau 25', t: 'level', n: 25, bonus: { hp: 4 } },
    { id: 'l50', name: 'Maître', desc: 'Niveau 50', t: 'level', n: 50, bonus: { hp: 6 } },
    { id: 'l75', name: 'Grand maître', desc: 'Niveau 75', t: 'level', n: 75, bonus: { hp: 8 } },
    { id: 'l100', name: 'Mythique', desc: 'Niveau 100', t: 'level', n: 100, bonus: { hp: 10 } },
    { id: 'b1', name: 'Tueur de géants', desc: 'Vaincre un boss', t: 'bosses', n: 1, bonus: { gold: 5 } },
    { id: 'b25', name: 'Chasseur de légendes', desc: 'Vaincre 25 boss', t: 'bosses', n: 25, bonus: { gold: 10 } },
    { id: 'b100', name: 'Fléau des tyrans', desc: 'Vaincre 100 boss', t: 'bosses', n: 100, bonus: { gold: 15 } },
    { id: 'z3', name: 'Explorateur', desc: 'Atteindre le Donjon maudit', t: 'maxG', n: 21, bonus: { xp: 5 } },
    { id: 'z6', name: 'Aventurier', desc: 'Atteindre les Marais toxiques', t: 'maxG', n: 51, bonus: { xp: 10 } },
    { id: 'z9', name: 'Pèlerin céleste', desc: 'Atteindre la Dimension céleste', t: 'maxG', n: 81, bonus: { xp: 15 } },
    { id: 'zend', name: 'Au-delà', desc: 'Vaincre le Séraphin déchu', t: 'maxG', n: 91, bonus: { dmg: 15 } },
    { id: 'r2', name: 'Lueur bleue', desc: 'Trouver un objet rare', t: 'found', n: 2, bonus: { mf: 3 } },
    { id: 'r3', name: 'Lueur violette', desc: 'Trouver un objet épique', t: 'found', n: 3, bonus: { mf: 5 } },
    { id: 'r4', name: 'Lueur dorée', desc: 'Trouver un objet légendaire', t: 'found', n: 4, bonus: { mf: 8 } },
    { id: 'r5', name: 'Lueur écarlate', desc: 'Trouver un objet mythique', t: 'found', n: 5, bonus: { mf: 12 } },
    { id: 'c1k', name: 'Œil aiguisé', desc: 'Infliger 1 000 coups critiques', t: 'crits', n: 1000, bonus: { critD: 10 } },
    { id: 'c25k', name: 'Lame parfaite', desc: 'Infliger 25 000 coups critiques', t: 'crits', n: 25000, bonus: { critD: 20 } },
    { id: 'u10', name: 'Forgeron légendaire', desc: 'Porter un objet à +10', t: 'upMax', n: 10, bonus: { dmg: 5 } },
    { id: 'f10', name: 'Alchimiste', desc: 'Fusionner 10 fois', t: 'fusions', n: 10, bonus: { mf: 5 } },
    { id: 'a1', name: 'Renaissance', desc: 'Accomplir une Ascension', t: 'ascensions', n: 1, bonus: { dmg: 5, hp: 5 } },
    { id: 'a5', name: 'Cycle éternel', desc: 'Accomplir 5 Ascensions', t: 'ascensions', n: 5, bonus: { dmg: 10, hp: 10 } },
    { id: 'd10', name: 'Pilleur de cryptes', desc: 'Terminer 10 donjons', t: 'dungeons', n: 10, bonus: { gold: 10 } },
    { id: 'w5', name: 'Tueur de dragons', desc: 'Affronter 5 fois le boss mondial', t: 'worldboss', n: 5, bonus: { dmg: 5 } },
    { id: 'g1m', name: 'Trésorier', desc: 'Amasser 1 million d\'or au total', t: 'goldTotal', n: 1e6, bonus: { gold: 10 } },
    { id: 'best', name: 'Érudit', desc: 'Découvrir 30 monstres du bestiaire', t: 'bestiary', n: 30, bonus: { xp: 10 } },
    // v1.2 — achievements for the v1.1 systems
    { id: 'tw10', name: 'Premières marches', desc: 'Atteindre l\'étage 10 de la Tour', t: 'tower', n: 10, bonus: { dmg: 2 } },
    { id: 'tw25', name: 'Vertige', desc: 'Atteindre l\'étage 25 de la Tour', t: 'tower', n: 25, bonus: { hp: 3 } },
    { id: 'tw50', name: 'Au-dessus des nuages', desc: 'Atteindre l\'étage 50 de la Tour', t: 'tower', n: 50, bonus: { dmg: 5 } },
    { id: 'tw100', name: 'Sommet du monde', desc: 'Atteindre l\'étage 100 de la Tour', t: 'tower', n: 100, bonus: { critD: 15 } },
    { id: 'pet1', name: 'Premier compagnon', desc: 'Faire éclore un familier', t: 'pets', n: 1, bonus: { xp: 3 } },
    { id: 'pet5', name: 'Ménagerie', desc: 'Posséder 5 familiers', t: 'pets', n: 5, bonus: { gold: 5 } },
    { id: 'pet9', name: 'Arche de Lancelot', desc: 'Posséder les 9 familiers', t: 'pets', n: 9, bonus: { mf: 15 } },
    { id: 'petmax', name: 'Dresseur accompli', desc: 'Un familier au niveau 30', t: 'petMax', n: 30, bonus: { dmg: 4 } },
    { id: 'ct10', name: 'Homme de parole', desc: 'Remplir 10 contrats', t: 'contracts', n: 10, bonus: { gold: 4 } },
    { id: 'ct50', name: 'Mercenaire réputé', desc: 'Remplir 50 contrats', t: 'contracts', n: 50, bonus: { gold: 8 } },
    { id: 'lg7', name: 'Assidu', desc: 'Se connecter 7 jours', t: 'loginTotal', n: 7, bonus: { xp: 4 } },
    { id: 'lg30', name: 'Pilier du royaume', desc: 'Se connecter 30 jours', t: 'loginTotal', n: 30, bonus: { xp: 8 } },
    { id: 'ex10', name: 'Intendant', desc: 'Terminer 10 expéditions', t: 'expeds', n: 10, bonus: { mf: 6 } },
    { id: 'ex50', name: 'Maître des routes', desc: 'Terminer 50 expéditions', t: 'expeds', n: 50, bonus: { mf: 12 } },
    { id: 'ms50', name: 'Disciple', desc: '50 rangs de maîtrise', t: 'mastery', n: 50, bonus: { dmg: 3 } },
    { id: 'ms200', name: 'Grand maître', desc: '200 rangs de maîtrise', t: 'mastery', n: 200, bonus: { dmg: 6 } },
    { id: 'ult', name: 'Ultime', desc: 'Apprendre un nœud ultime de maîtrise', t: 'ultimates', n: 1, bonus: { critD: 8 } },
    { id: 'uq1', name: 'Relique', desc: 'Trouver un légendaire unique', t: 'uniques', n: 1, bonus: { mf: 5 } },
    { id: 'uq14', name: 'Trésor de Camelot', desc: 'Trouver les 14 légendaires uniques', t: 'uniques', n: 14, bonus: { dmg: 10 } },
    { id: 'set1', name: 'Panoplie', desc: 'Compléter un ensemble', t: 'setsDone', n: 1, bonus: { hp: 5 } },
    { id: 'bty1', name: 'Chasseur de primes', desc: 'Encaisser une prime', t: 'bounties', n: 1, bonus: { gold: 3 } },
    { id: 'bty10', name: 'Tête mise à prix', desc: 'Encaisser 10 primes', t: 'bounties', n: 10, bonus: { gold: 6 } },
    { id: 'mid1', name: 'Touché par Midas', desc: 'Toucher un jackpot de Midas', t: 'midas', n: 1, bonus: { gold: 5 } },
  ];

  // Feature unlocks (progressive disclosure)
  const UNLOCKS = {
    skills: { test: s => s.level >= 2, hint: 'Niveau 2' },
    world: { test: s => s.maxG > 10, hint: 'Vaincre le premier boss' },
    shop: { test: s => s.maxG >= 5, hint: 'Atteindre l\'étape 1-5' },
    forge: { test: s => s.maxG > 10, hint: 'Vaincre le premier boss' },
    dungeons: { test: s => s.maxG > 20, hint: 'Vaincre Grokk le Pillard' },
    codex: { test: s => s.stats.kills >= 25, hint: 'Vaincre 25 monstres' },
    worldboss: { test: s => s.maxG > 30, hint: 'Vaincre Malakar le Liche' },
    ascension: { test: s => s.maxG > 40 || s.ascensions > 0, hint: 'Vaincre le Wendigo' },
    tower: { test: s => s.maxG > 30 || s.ascensions > 0, hint: 'Vaincre Malakar le Liche' },
    pets: { test: s => s.maxG > 10 || s.ascensions > 0, hint: 'Vaincre le premier boss' },
  };

  // ================================================================== v1.1 — mastery, daily, tower, pets, expeditions, profile
  // Mastery tree: 4 branches, one node per row; row r needs 5*r points spent in the branch (capstone: 30)
  const MASTERY_BR = [
    { id: 'war', name: 'Guerre', color: '#ff7a5a', icon: X(13) },
    { id: 'sur', name: 'Survie', color: '#6fd38a', icon: X(197) },
    { id: 'for', name: 'Fortune', color: '#ffd76a', icon: X(892) },
    { id: 'arc', name: 'Arcanes', color: '#b48cff', icon: X(144) },
  ];
  const pc = v => `${String(+(v).toFixed(2)).replace('.', ',')} %`;
  const MASTERY = [
    { id: 'w1', br: 'war', row: 0, max: 10, name: 'Tranchant', icon: X(3), st: { dmg: 3 }, d: r => `+${pc(3 * r)} de dégâts.` },
    { id: 'w2', br: 'war', row: 1, max: 10, name: 'Précision mortelle', icon: X(540), st: { critD: 8 }, d: r => `+${pc(8 * r)} de dégâts critiques.` },
    { id: 'w3', br: 'war', row: 2, max: 8, name: 'Enchaînement', icon: X(4), fx: { combo: 0.5 }, nw: 1, d: r => `Chaque coup consécutif sur le même ennemi ajoute +${pc(0.5 * r)} de dégâts (jusqu'à 20 fois).` },
    { id: 'w4', br: 'war', row: 3, max: 5, name: 'Hémorragie', icon: X(16), fx: { bleed: 0.08 }, nw: 1, d: r => `Les critiques font saigner : ${pc(8 * r)} des dégâts du coup sur 3 s.` },
    { id: 'w5', br: 'war', row: 4, max: 5, name: 'Surpuissance', icon: X(61), fx: { overkill: 0.1 }, nw: 1, d: r => `${pc(10 * r)} des dégâts en trop passent sur l'ennemi suivant.` },
    { id: 'w6', br: 'war', row: 5, max: 1, cost: 10, name: 'Fureur du champion', icon: X(205), fx: { fury: 1 }, nw: 1, d: () => `Un coup sur dix inflige des dégâts triplés.` },
    { id: 's1', br: 'sur', row: 0, max: 10, name: 'Endurance', icon: X(200), st: { hpPct: 4 }, d: r => `+${pc(4 * r)} de vie maximale.` },
    { id: 's2', br: 'sur', row: 1, max: 10, name: 'Garde', icon: X(223), st: { armorPct: 6 }, d: r => `+${pc(6 * r)} d'armure.` },
    { id: 's3', br: 'sur', row: 2, max: 8, name: 'Second souffle', icon: X(867), fx: { second: 0.25 }, nw: 1, d: r => `Sous 50 % de vie, régénération augmentée de ${pc(25 * r)}.` },
    { id: 's4', br: 'sur', row: 3, max: 5, name: 'Riposte', icon: X(198), fx: { riposte: 0.2 }, nw: 1, d: r => `Chaque esquive déclenche une contre-attaque à ${pc(20 * r)} des dégâts.` },
    { id: 's5', br: 'sur', row: 4, max: 5, name: 'Rempart', icon: X(204), fx: { rampart: 0.04 }, nw: 1, d: r => `−${pc(4 * r)} de dégâts subis des élites et des boss.` },
    { id: 's6', br: 'sur', row: 5, max: 1, cost: 10, name: 'Égide', icon: X(199), fx: { aegis: 0.2 }, nw: 1, d: () => `Un bouclier de 20 % de la vie protège le héros au début de chaque combat.` },
    { id: 'f1', br: 'for', row: 0, max: 10, name: 'Bourse', icon: X(168), st: { gold: 6 }, d: r => `+${pc(6 * r)} d'or trouvé.` },
    { id: 'f2', br: 'for', row: 1, max: 10, name: 'Sagesse', icon: X(870), st: { xp: 5 }, d: r => `+${pc(5 * r)} d'expérience.` },
    { id: 'f3', br: 'for', row: 2, max: 8, name: 'Œil du trésor', icon: X(545), st: { mf: 8 }, d: r => `+${8 * r} de découverte d'objets rares.` },
    { id: 'f4', br: 'for', row: 3, max: 5, name: 'Flair', icon: X(166), fx: { keys: 0.04 }, nw: 1, d: r => `+${pc(4 * r)} de chances qu'un boss lâche une clé de donjon.` },
    { id: 'f5', br: 'for', row: 4, max: 5, name: 'Nomade', icon: X(266), fx: { nomad: 1 }, nw: 1, d: r => `Progression hors ligne : +${r} h de durée maximale et +${pc(4 * r)} de gains.` },
    { id: 'f6', br: 'for', row: 5, max: 1, cost: 10, name: 'Midas', icon: X(869), fx: { midas: 0.01 }, nw: 1, d: () => `1 % de chances par monstre vaincu de toucher un jackpot de 50 fois son or.` },
    { id: 'a1', br: 'arc', row: 0, max: 10, name: 'Méditation', icon: X(128), st: { cdr: 2 }, d: r => `−${pc(2 * r)} de temps de recharge.` },
    { id: 'a2', br: 'arc', row: 1, max: 10, name: 'Arcanes', icon: X(131), st: { skillPow: 0.05 }, d: r => `+${pc(5 * r)} de puissance des compétences.` },
    { id: 'a3', br: 'arc', row: 2, max: 8, name: 'Lien animal', icon: X(888), fx: { petDmg: 0.12 }, nw: 1, d: r => `+${pc(12 * r)} de dégâts du familier.` },
    { id: 'a4', br: 'arc', row: 3, max: 5, name: 'Logistique', icon: X(878), fx: { logistic: 0.06 }, nw: 1, d: r => `Expéditions ${pc(6 * r)} plus courtes et ${pc(6 * r)} plus rentables.` },
    { id: 'a5', br: 'arc', row: 4, max: 5, name: 'Ascète de la Tour', icon: X(146), fx: { tower: 0.05 }, nw: 1, d: r => `Dans la Tour : +${pc(5 * r)} de dégâts et de vie.` },
    { id: 'a6', br: 'arc', row: 5, max: 1, cost: 10, name: 'Archimage', icon: X(143), fx: { archmage: 0.15 }, nw: 1, d: () => `15 % de chances qu'une compétence lancée ne se recharge pas.` },
  ];
  const masteryCost = (n, rank) => n.cost || (n.row + 1);

  // Daily contracts: 3 per day; "n" scales with the hero
  const CONTRACTS = [
    { id: 'kills', t: 'kills', name: 'Nettoyage', d: n => `Vaincre ${n} monstres`, n: s => 150 + Math.min(350, s.level * 2) },
    { id: 'elites', t: 'elites', name: 'Têtes couronnées', d: n => `Vaincre ${n} élites`, n: () => 6 },
    { id: 'bosses', t: 'bosses', name: 'Chasse au boss', d: n => `Vaincre ${n} boss`, n: () => 3 },
    { id: 'crits', t: 'crits', name: 'Coups de maître', d: n => `Infliger ${n} coups critiques`, n: () => 250 },
    { id: 'casts', t: 'casts', name: 'Arts du combat', d: n => `Lancer ${n} compétences`, n: () => 40 },
    { id: 'upgrades', t: 'upgrades', name: 'Le forgeron', d: n => `Améliorer ${n} objets à la Forge`, n: () => 3, need: s => s.unlocked.forge },
    { id: 'dungeon', t: 'dungeon', name: 'Pilleur de cryptes', d: n => `Terminer ${n} donjon`, n: () => 1, need: s => s.unlocked.dungeons && s.bestG > 10 },
    { id: 'tower', t: 'tower', name: 'Ascension', d: n => `Franchir ${n} étages de la Tour`, n: () => 3, need: s => s.unlocked.tower },
    { id: 'feed', t: 'feed', name: 'Soigneur', d: n => `Nourrir un familier ${n} fois`, n: () => 2, need: s => Object.keys((s.pets || {}).owned || {}).length > 0 },
    { id: 'exped', t: 'exped', name: 'Intendant', d: n => `Terminer ${n} expédition`, n: () => 1, need: s => s.unlocked.pets },
    { id: 'wb', t: 'worldboss', name: 'Tueur de dragon', d: n => `Affronter Azhul ${n} fois`, n: () => 1, need: s => s.unlocked.worldboss },
  ];
  // 7-day login calendar (missing a day restarts at day 1)
  const LOGIN = [
    { gold: 80, txt: 'Bourse d\'or' }, { potions: 2, txt: '2 potions' }, { keys: 1, txt: 'Clé de donjon' }, { gems: 15, txt: '15 gemmes' },
    { eggs: 1, txt: 'Œuf de familier' }, { gems: 25, txt: '25 gemmes' }, { chest: 4, txt: 'Coffre légendaire' },
  ];

  // Infinite tower: one fight per floor, boss every 10 floors, season leaderboard
  const TOWER = { time: 30, g: f => Math.round(3 + f * 1.5), heal: 0.3, scenes: [2, 6, 7, 8], unlockG: 31 };

  // Pets: RPG-sheet creatures; bonus per level, +20 % per extra star
  const PETS = [
    { id: 'sylv', name: 'Dragonnet sylvestre', s: Q('dragons', 1), bonus: 'gold', base: 4, per: 1.2, lore: 'Il déniche les pièces tombées dans la mousse.' },
    { id: 'raptor', name: 'Raptor véloce', s: Q('dinos', 5), bonus: 'aspd', base: 3, per: 0.6, lore: 'Il court devant vous et vous presse d\'aller plus vite.' },
    { id: 'ankylo', name: 'Petit ankylo', s: Q('dinos', 1), bonus: 'hpPct', base: 4, per: 1, lore: 'Une carapace sur pattes, toujours entre vous et le danger.' },
    { id: 'ptero', name: 'Ptérodon', s: Q('dinos', 4), bonus: 'mf', base: 6, per: 2, lore: 'De là-haut, il repère les coffres que vous ne voyez pas.' },
    { id: 'azure', name: 'Dragonnet d\'azur', s: Q('dragons', 7), bonus: 'critC', base: 1, per: 0.2, lore: 'Il siffle juste avant que vous ne frappiez le point faible.' },
    { id: 'ember', name: 'Wyverne de braise', s: Q('dragons', 5), bonus: 'dmg', base: 4, per: 1, lore: 'Elle crache sur tout ce que vous frappez. Par solidarité.' },
    { id: 'frost', name: 'Drakonide de givre', s: Q('dragons', 0), bonus: 'armorPct', base: 5, per: 1.5, lore: 'Sa présence suffit à geler les lames ennemies.' },
    { id: 'spitter', name: 'Dilopho', s: Q('dinos', 6), bonus: 'xp', base: 4, per: 1.2, lore: 'Il apprend vite et il vous apprend à apprendre.' },
    { id: 'king', name: 'Prince écarlate', s: Q('dragons', 2), bonus: 'skillPow', base: 0.04, per: 0.012, rare: true, lore: 'L\'héritier d\'Azhul a choisi son camp : le vôtre.' },
  ];
  const PET_MAX = 30;
  const petValue = (p, lvl, stars) => (p.base + p.per * lvl) * (1 + 0.2 * ((stars || 1) - 1));
  const petFeedCost = (lvl, bestG) => Math.round(2.2 * Math.pow(1.16, Math.max(5, bestG)) * 60 * Math.pow(1.35, lvl));

  // Expeditions: 4 missions a day, real time (keeps running while the game is closed)
  const EXPED = {
    names: ['Patrouille', 'Reconnaissance', 'Convoi marchand', 'Chasse aux reliques', 'Cartographie', 'Ravitaillement', 'Pèlerinage', 'Escorte royale'],
    durs: [1, 3, 6, 12],
    focus: { gold: 'Or', mats: 'Matériaux', items: 'Équipement', keys: 'Clés', eggs: 'Œufs' },
    slotsFor: s => 1 + (s.level >= 60 ? 1 : 0) + (s.ascensions >= 1 ? 1 : 0),
  };

  // Weekly cursed region and rare bounties
  const WEEKLY = { hp: 1.5, atk: 1.3, loot: 2 };
  const BOUNTY = { chance: 1 / 300, hp: 4, gold: 10 };

  // Profile cosmetics. Every unlock reads the save only, so the server can check it.
  const uniqCount = s => Object.keys(s.uniques || {}).length;
  const petCount = s => Object.keys((s.pets || {}).owned || {}).length;
  const setsDone = s => Object.keys(SETS).filter(id => SLOTS.every(sl => (s.setsFound || {})[id + ':' + sl.id])).length;
  const FRAMES = [
    { id: 'basic', name: 'Simple', css: 'basic', test: () => true, hint: '' },
    { id: 'wood', name: 'Chêne', css: 'wood', test: s => s.level >= 10, hint: 'Niveau 10' },
    { id: 'green', name: 'Lisière', img: 'fr_green', test: s => s.bestG > 20, hint: 'Atteindre le Donjon maudit' },
    { id: 'orange', name: 'Braise', img: 'fr_orange', test: s => s.bestG > 50, hint: 'Atteindre le Marais' },
    { id: 'cyan', name: 'Azur', img: 'fr_cyan', test: s => s.ascensions >= 1, hint: 'Une Ascension' },
    { id: 'purple', name: 'Arcane', img: 'fr_purple', test: s => uniqCount(s) >= 3, hint: '3 légendaires uniques' },
    { id: 'green2', name: 'Sylve royale', img: 'fr_green2', test: s => ((s.tower || {}).best || 0) >= 20, hint: 'Étage 20 de la Tour' },
    { id: 'orange2', name: 'Fournaise', img: 'fr_orange2', test: s => (s.stats || {}).worldboss >= 10, hint: 'Affronter Azhul 10 fois' },
    { id: 'cyan2', name: 'Givre', img: 'fr_cyan2', test: s => petCount(s) >= 5, hint: '5 familiers' },
    { id: 'purple2', name: 'Astral', img: 'fr_purple2', test: s => s.ascensions >= 5, hint: '5 Ascensions' },
    { id: 'cyan3', name: 'Céleste', img: 'fr_cyan3', test: s => s.bestG > 90, hint: 'Atteindre la Dimension céleste' },
    { id: 'purple3', name: 'Néant', img: 'fr_purple3', test: s => ((s.tower || {}).best || 0) >= 60, hint: 'Étage 60 de la Tour' },
  ];
  const BADGES = [
    { id: '', name: 'Aucun', test: () => true, hint: '' },
    { id: 'red', name: 'Écu de sang', img: 'bd_red', test: s => (s.stats || {}).kills >= 10000, hint: '10 000 monstres' },
    { id: 'green', name: 'Écu sylvestre', img: 'bd_green', test: s => setsDone(s) >= 1, hint: 'Un ensemble complet' },
    { id: 'blue', name: 'Écu d\'azur', img: 'bd_blue', test: s => Object.keys(s.ach || {}).length >= 20, hint: '20 succès' },
    { id: 'grey', name: 'Écu de fer', img: 'bd_grey', test: s => (s.stats || {}).dungeons >= 25, hint: '25 donjons' },
    { id: 'wred', name: 'Ailes de braise', img: 'bd_wred', test: s => s.ascensions >= 3, hint: '3 Ascensions' },
    { id: 'wblue', name: 'Ailes célestes', img: 'bd_wblue', test: s => ((s.tower || {}).best || 0) >= 100, hint: 'Étage 100 de la Tour' },
  ];
  const TITLES = [
    { id: 'novice', name: 'Écuyer', test: () => true, hint: 'Toujours disponible' },
    { id: 'slayer', name: 'Pourfendeur', test: s => (s.stats || {}).kills >= 5000, hint: '5 000 monstres' },
    { id: 'reaper', name: 'Faucheur', test: s => (s.stats || {}).kills >= 50000, hint: '50 000 monstres' },
    { id: 'bossbane', name: 'Fléau des tyrans', test: s => (s.stats || {}).bosses >= 100, hint: '100 boss' },
    { id: 'crypt', name: 'Pilleur de cryptes', test: s => (s.stats || {}).dungeons >= 10, hint: '10 donjons' },
    { id: 'smith', name: 'Maître forgeron', test: s => (s.stats || {}).upMax >= 10, hint: 'Un objet +10' },
    { id: 'midas', name: 'Main de Midas', test: s => (s.stats || {}).goldTotal >= 1e7, hint: '10 M d\'or gagnés' },
    { id: 'relic', name: 'Chasseur de reliques', test: s => uniqCount(s) >= 5, hint: '5 légendaires uniques' },
    { id: 'setter', name: 'Collectionneur', test: s => setsDone(s) >= 1, hint: 'Un ensemble complet' },
    { id: 'tower20', name: 'Grimpeur', test: s => ((s.tower || {}).best || 0) >= 20, hint: 'Étage 20 de la Tour' },
    { id: 'tower50', name: 'Maître de la Tour', test: s => ((s.tower || {}).best || 0) >= 50, hint: 'Étage 50 de la Tour' },
    { id: 'beasts', name: 'Ami des bêtes', test: s => petCount(s) >= 5, hint: '5 familiers' },
    { id: 'beastlord', name: 'Seigneur des bêtes', test: s => petCount(s) >= PETS.length, hint: 'Tous les familiers' },
    { id: 'traveler', name: 'Grand voyageur', test: s => s.bestG > 90, hint: 'Atteindre la Dimension céleste' },
    { id: 'reborn', name: 'Ressuscité', test: s => s.ascensions >= 1, hint: 'Une Ascension' },
    { id: 'immortal', name: 'Immortel', test: s => s.ascensions >= 5, hint: '5 Ascensions' },
    { id: 'dragon', name: 'Tueur de dragons', test: s => (s.stats || {}).worldboss >= 25, hint: 'Affronter Azhul 25 fois' },
    { id: 'loyal', name: 'Fidèle du royaume', test: s => ((s.login || {}).total || 0) >= 14, hint: '14 jours de connexion' },
    { id: 'contract', name: 'Mercenaire', test: s => ((s.stats || {}).contracts || 0) >= 30, hint: '30 contrats' },
    { id: 'explorer', name: 'Explorateur', test: s => ((s.stats || {}).expeds || 0) >= 20, hint: '20 expéditions' },
    { id: 'hunter', name: 'Chasseur de primes', test: s => ((s.stats || {}).bounties || 0) >= 5, hint: '5 primes' },
    { id: 'master', name: 'Grand maître', test: s => Object.values(s.mastery || {}).reduce((a, v) => a + v, 0) >= 100, hint: '100 rangs de maîtrise' },
  ];
  // Avatars: classes always; a monster after 25 victories; every pet owned
  const AVATAR_KILLS = 25;

  // ================================================================== v1.2 — changelog, cosmetic shop
  const CHANGELOG = [
    { v: '1.2.1', date: 'décembre 2026', items: ['Correctif : « Départ éclair » ne permet plus d\'enchaîner les Ascensions sans rien faire. Les éclats d\'âme ne récompensent que la progression au-delà du point de départ.'] },
    { v: '1.2.0', date: 'décembre 2026', items: [
      'Mise à jour automatique : le jeu se met à jour tout seul au lancement.',
      'Guide du héros complet : comment obtenir chaque ressource, chaque système expliqué.',
      'Boutique cosmétique : cadres, avatars de boss et insignes contre des gemmes (onglet Boutique).',
      '23 nouveaux succès : Tour, familiers, contrats, expéditions, maîtrise, reliques, primes.',
      'Statistiques avancées : or et XP par heure, puissance, sources de dégâts (Profil → Statistiques).',
      'Notifications Windows : expédition terminée, nouveau jour, contrats remplis, demande d\'ami.',
      'Raccourcis clavier pour tous les onglets, la Tour et le chat (voir le guide).',
      'Ce journal des nouveautés, affiché à chaque nouvelle version.'] },
    { v: '1.1.1', date: 'décembre 2026', items: ['Guide sans barre de défilement, réglages sans barre horizontale, barres stylisées.', 'Icônes d\'équipement recadrées, onglets « Pouvoirs » et « Rangs » lisibles en entier.'] },
    { v: '1.1.0', date: 'décembre 2026', items: ['Arbre de maîtrise, contrats du jour, connexion quotidienne, Tour infinie classée.', 'Familiers et expéditions (Ménagerie), région maudite de la semaine, primes.', 'Profil personnalisable, amis, chat du royaume, nouveaux réglages.'] },
  ];
  const GAME_VERSION = CHANGELOG[0].v;
  // Cosmetic shop (gems). Frames/badges reference images cut from the Pixel UI pack.
  const COSMETICS = [
    { id: 'fr:emerald', kind: 'frame', ref: 'emerald', price: 120 }, { id: 'fr:amber', kind: 'frame', ref: 'amber', price: 120 },
    { id: 'fr:sky', kind: 'frame', ref: 'sky', price: 150 }, { id: 'fr:violet', kind: 'frame', ref: 'violet', price: 150 },
    { id: 'fr:royal', kind: 'frame', ref: 'royal', price: 250 }, { id: 'fr:abyss', kind: 'frame', ref: 'abyss', price: 250 },
    { id: 'fr:gold', kind: 'frame', ref: 'gold', price: 400 }, { id: 'fr:prism', kind: 'frame', ref: 'prism', price: 600 },
    { id: 'bd:ored', kind: 'badge', ref: 'ored', price: 100 }, { id: 'bd:ogreen', kind: 'badge', ref: 'ogreen', price: 100 },
    { id: 'bd:oblue', kind: 'badge', ref: 'oblue', price: 100 }, { id: 'bd:ogrey', kind: 'badge', ref: 'ogrey', price: 100 },
  ].concat(ZONES.map(z => ({ id: 'av:' + z.boss, kind: 'avatar', ref: 'm:' + z.boss, price: 150 })), [{ id: 'av:worldboss', kind: 'avatar', ref: 'm:worldboss', price: 400 }]);
  const owns = (s, id) => !!((s.cosmetics || {})[id]);
  FRAMES.push(
    { id: 'emerald', name: 'Émeraude', img: 'fr_emerald', test: s => owns(s, 'fr:emerald'), hint: 'Boutique · 120 gemmes' },
    { id: 'amber', name: 'Ambre', img: 'fr_amber', test: s => owns(s, 'fr:amber'), hint: 'Boutique · 120 gemmes' },
    { id: 'sky', name: 'Ciel', img: 'fr_sky', test: s => owns(s, 'fr:sky'), hint: 'Boutique · 150 gemmes' },
    { id: 'violet', name: 'Améthyste', img: 'fr_violet', test: s => owns(s, 'fr:violet'), hint: 'Boutique · 150 gemmes' },
    { id: 'royal', name: 'Royal', img: 'fr_royal', test: s => owns(s, 'fr:royal'), hint: 'Boutique · 250 gemmes' },
    { id: 'abyss', name: 'Abysse', img: 'fr_abyss', test: s => owns(s, 'fr:abyss'), hint: 'Boutique · 250 gemmes' },
    { id: 'gold', name: 'Or de Camelot', css: 'gold', test: s => owns(s, 'fr:gold'), hint: 'Boutique · 400 gemmes' },
    { id: 'prism', name: 'Prisme', css: 'prism', test: s => owns(s, 'fr:prism'), hint: 'Boutique · 600 gemmes' });
  BADGES.push(
    { id: 'ored', name: 'Blason rouge', img: 'bd_ored', test: s => owns(s, 'bd:ored'), hint: 'Boutique · 100 gemmes' },
    { id: 'ogreen', name: 'Blason vert', img: 'bd_ogreen', test: s => owns(s, 'bd:ogreen'), hint: 'Boutique · 100 gemmes' },
    { id: 'oblue', name: 'Blason bleu', img: 'bd_oblue', test: s => owns(s, 'bd:oblue'), hint: 'Boutique · 100 gemmes' },
    { id: 'ogrey', name: 'Blason d\'acier', img: 'bd_ogrey', test: s => owns(s, 'bd:ogrey'), hint: 'Boutique · 100 gemmes' });
  return { TRAINING, RARITIES, SLOTS, ICONS, ICON16, X, FX, STATK, SETS, UNIQUES, UI_ICONS, BASES, PREFIX, SUFFIX, AFFIXES, STATS, CLASSES, MONSTERS, ZONES, BOSS_MECH, ELITE_AFFIX, BAL, SHOP, TALENTS, QUESTS, ACH, UNLOCKS, pct,
    MASTERY_BR, MASTERY, masteryCost, CONTRACTS, LOGIN, TOWER, PETS, PET_MAX, petValue, petFeedCost, EXPED, WEEKLY, BOUNTY, FRAMES, BADGES, TITLES, AVATAR_KILLS, setsDone, CHANGELOG, GAME_VERSION, COSMETICS };
})();
if (typeof module !== 'undefined') module.exports = DATA;
