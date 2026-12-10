// ============================================================================
// Lancelot — API en ligne (Vercel Function + Upstash Redis).
// Un seul point d'entrée : /api/<route>. Réservée à l'application de bureau :
// les requêtes de navigateurs (en-tête Origin) sont refusées.
// ============================================================================
'use strict';
const crypto = require('crypto');
const { r, pipe, json } = require('../lib/redis.js');
const auth = require('../lib/auth.js');
const game = require('../lib/game.js');
const arena = require('../lib/arena.js');

const CFG = {
  sessionDays: 30, arenaTicketsPerDay: 10, worldBossCycleHours: 6, maxAccountsPerIpPerDay: 5,
  minSaveIntervalSec: 20, saveMaxBytes: 1500000, dev: process.env.LANCELOT_DEV === '1',
  // Anti-cheat mode (Vercel env var ANTICHEAT): 'light' (default) = only impossible items/stats are refused,
  // 'off' = nothing is checked, 'strict' = also checks the pace of progression (old behaviour, too many false positives).
  antiCheat: ['off', 'light', 'strict'].includes(process.env.ANTICHEAT) ? process.env.ANTICHEAT : 'light',
  // Oldest game version allowed to upload saves (env var MIN_CLIENT): older ones still contain the Ascension loop.
  minClient: process.env.MIN_CLIENT || '1.2.1',
};
const DAY = 86400;
class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const today = () => new Date().toISOString().slice(0, 10);
const seasonId = () => new Date().toISOString().slice(0, 7);
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const seasonLabel = id => { const [y, m] = id.split('-'); return `${MONTHS[+m - 1]} ${y}`; };
const seasonEnd = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); };
const rid = () => crypto.randomBytes(6).toString('hex');

// ------------------------------------------------------------------ request helpers
function clientIp(req) {
  const h = req.headers;
  return String(h['x-vercel-forwarded-for'] || h['x-real-ip'] || (h['x-forwarded-for'] || '').split(',')[0] || req.socket?.remoteAddress || 'unknown').trim().slice(0, 64);
}
async function readBody(req) {
  if (req.body !== undefined) return typeof req.body === 'string' ? (req.body ? JSON.parse(req.body) : {}) : (req.body || {});
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > CFG.saveMaxBytes) { reject(new HttpError(413, 'Requête trop volumineuse.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { if (!chunks.length) return resolve({}); try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(new HttpError(400, 'JSON invalide.')); } });
    req.on('error', reject);
  });
}
// Fixed-window limiter (2 Redis commands): only used on sensitive endpoints to save the monthly quota
async function limit(key, max, windowSec) {
  const k = `rl:${key}:${Math.floor(Date.now() / 1000 / windowSec)}`;
  const [n] = await pipe([['INCR', k], ['EXPIRE', k, windowSec + 5]]);
  if (n > max) throw new HttpError(429, 'Trop de tentatives. Réessayez plus tard.');
}

// ------------------------------------------------------------------ users
const getUser = async id => json(await r('GET', `user:${id}`));
const putUser = u => ['SET', `user:${u.id}`, JSON.stringify(u)];
async function currentUser(req) {
  const m = /^Bearer\s+(.+)$/.exec(req.headers.authorization || '');
  if (!m) return null;
  const uid = await r('GET', `sess:${auth.tokenKey(m[1])}`);
  if (!uid) return null;
  const u = await getUser(uid);
  return u && !u.banned ? u : null;
}
async function requireUser(req) { const u = await currentUser(req); if (!u) throw new HttpError(401, 'Connexion requise.'); return u; }
const visible = u => u && !u.banned && !u.flagged && u.summary && u.summary.cls;
// Displayed title: a season title chosen on the server wins, else the achievement title picked in the profile
const dispTitle = u => u.title || (((game.DATA.TITLES.find(t => t.id === (u.profile || {}).title)) || {}).name) || '';
const look = u => ({ avatar: (u.profile || {}).avatar || ('c:' + (u.summary ? u.summary.cls : 'warrior')), frame: (u.profile || {}).frame || 'basic' });
const onlineAt = async ids => { if (!ids.length) return {}; const sc = await pipe(ids.map(id => ['ZSCORE', 'active', id])); const o = {}; ids.forEach((id, i) => { o[id] = +sc[i] || 0; }); return o; };
const ONLINE_MS = 7 * 60e3;
function publicUser(u, extra = {}) {
  return Object.assign({ name: u.name, title: dispTitle(u), ...look(u), cls: u.summary ? u.summary.cls : null, level: u.summary ? u.summary.level : 1, power: u.power || 0, flagged: !!u.flagged, createdAt: u.createdAt }, extra);
}
async function issueSession(u) {
  const token = auth.newToken();
  await r('SET', `sess:${auth.tokenKey(token)}`, u.id, 'EX', CFG.sessionDays * DAY);
  return token;
}

// ------------------------------------------------------------------ seasons (closed lazily by the first request of a new month)
async function ensureSeason() {
  const id = seasonId();
  const cur = await r('GET', 'season:cur');
  if (cur === id) return id;
  if (!(await r('SET', `lock:season:${cur || 'none'}:${id}`, '1', 'NX', 'EX', 120))) return id; // someone else is closing it
  if (cur) await closeSeason(cur);
  await r('SET', 'season:cur', id);
  return id;
}
const SEASON_REWARDS = [{ upTo: 1, gems: 300, tag: 'Champion' }, { upTo: 3, gems: 150, tag: 'Héros' }, { upTo: 10, gems: 80, tag: 'Élite' }, { upTo: 50, gems: 30, tag: null }];
async function closeSeason(id) {
  const boards = [['stage', `lb:stage:${id}`, 'des étapes'], ['wb', `lb:wb:${id}`, 'du boss mondial'], ['arena', `lb:arena:${id}`, 'de l\'arène']];
  const tops = await pipe(boards.map(([, key]) => ['ZREVRANGE', key, 0, 79]));
  const ids = [...new Set(tops.flat())];
  const users = ids.length ? (await r('MGET', ...ids.map(i => `user:${i}`))).map(json) : [];
  const byId = Object.fromEntries(users.filter(Boolean).map(u => [u.id, u]));
  const cmds = [];
  boards.forEach(([, , label], b) => {
    tops[b].filter(uid => visible(byId[uid])).slice(0, 50).forEach((uid, i) => {
      const tier = SEASON_REWARDS.find(t => i + 1 <= t.upTo);
      const title = tier.tag ? `${tier.tag} ${label} — ${seasonLabel(id)}` : null;
      cmds.push(['RPUSH', `rewards:${uid}`, JSON.stringify({ id: rid(), at: Date.now(), gems: tier.gems, title, text: `Saison ${seasonLabel(id)} : ${i + 1}e au classement ${label}` })]);
    });
  });
  // arena soft reset: ratings drift halfway back to 1000
  const elos = await r('ZRANGE', 'lb:elo', 0, -1, 'WITHSCORES');
  for (let i = 0; i < elos.length; i += 2) {
    const uid = elos[i], e = Math.round(1000 + (+elos[i + 1] - 1000) / 2);
    cmds.push(['ZADD', 'lb:elo', e, uid], ['HSET', `arena:${uid}`, 'elo', e, 'wins', 0, 'losses', 0]);
  }
  for (let i = 0; i < cmds.length; i += 400) await pipe(cmds.slice(i, i + 400));
}

// ------------------------------------------------------------------ world boss (shared, atomic HP)
const WB_NAMES = ['Azhul, Dragon ancestral', 'Azhul l\'Éveillé', 'Azhul, Fléau des cieux'];
async function ensureWorldBoss() {
  const now = Date.now();
  let wb = json(await r('GET', 'wb:state'));
  const expired = wb && (now > wb.endsAt || (wb.killedAt && now > wb.killedAt + 20 * 60e3));
  if (wb && !expired) return wb;
  const next = wb ? wb.cycle + 1 : 1;
  if (!(await r('SET', `lock:wb:${next}`, '1', 'NX', 'EX', 60))) return wb || { cycle: 0, name: WB_NAMES[0], maxHp: 1, startedAt: now, endsAt: now, killedAt: 0 };
  if (wb && !wb.settled) await settleWorldBoss(wb);
  const [ceil, active] = await pipe([['ZRANGE', 'wbceil', 0, -1, 'WITHSCORES'], ['ZRANGEBYSCORE', 'active', now - 7 * DAY * 1000, '+inf']]);
  const act = new Set(active);
  let pool = 0; for (let i = 0; i < ceil.length; i += 2) if (act.has(ceil[i])) pool += +ceil[i + 1];
  wb = { cycle: next, name: WB_NAMES[(next - 1) % WB_NAMES.length], maxHp: Math.max(2e5, Math.round(pool)), startedAt: now, endsAt: now + CFG.worldBossCycleHours * 3600e3, killedAt: 0, settled: false };
  await pipe([['SET', 'wb:state', JSON.stringify(wb)], ['SET', `wb:hp:${next}`, wb.maxHp, 'EX', 30 * DAY]]);
  return wb;
}
async function settleWorldBoss(wb) {
  wb.settled = true;
  const rows = await r('ZREVRANGE', `wb:contrib:${wb.cycle}`, 0, -1, 'WITHSCORES');
  let total = 0; for (let i = 1; i < rows.length; i += 2) total += +rows[i];
  const cmds = [['SET', 'wb:state', JSON.stringify(wb)]];
  for (let i = 0; i < rows.length; i += 2) {
    const share = +rows[i + 1] / (total || 1);
    const gems = wb.killedAt ? 15 + Math.round(200 * share) : 3 + Math.round(40 * share);
    cmds.push(['RPUSH', `rewards:${rows[i]}`, JSON.stringify({ id: rid(), at: Date.now(), gems, title: wb.killedAt && i === 0 ? `Fléau d'Azhul — cycle ${wb.cycle}` : null, text: `${wb.killedAt ? 'Victoire' : 'Participation'} contre ${wb.name} (${(share * 100).toFixed(1)} % des dégâts)` })]);
  }
  await pipe(cmds);
}

// ------------------------------------------------------------------ leaderboards
async function leaderboard(board, scope, cls, me) {
  const season = await ensureSeason();
  const key = { stage: scope === 'season' ? `lb:stage:${season}` : 'lb:stage', power: 'lb:power', asc: 'lb:asc', arena: `lb:arena:${season}`, wb: `lb:wb:${season}`, tower: `lb:tower:${season}` }[board];
  if (!key) throw new HttpError(400, 'Classement inconnu.');
  const [rows, total, myRank] = await pipe([['ZREVRANGE', key, 0, 199, 'WITHSCORES'], ['ZCARD', key], me ? ['ZREVRANK', key, me.id] : ['ECHO', '']]);
  const ids = []; const score = {};
  for (let i = 0; i < rows.length; i += 2) { ids.push(rows[i]); score[rows[i]] = +rows[i + 1]; }
  const users = ids.length ? (await r('MGET', ...ids.map(i => `user:${i}`))).map(json) : [];
  let list = users.filter(visible).filter(u => !cls || u.summary.cls === cls);
  const val = u => board === 'asc' ? u.summary.ascensions : score[u.id];
  const fmtRow = (u, i) => ({ rank: i + 1, name: u.name, title: dispTitle(u), ...look(u), cls: u.summary.cls, level: u.summary.level, value: val(u), sub: board === 'asc' ? u.summary.bestG : board === 'arena' ? arena.rankOf(score[u.id]) : undefined, me: !!me && u.id === me.id });
  const top = list.slice(0, 100).map(fmtRow);
  let mine = null;
  if (me && visible(me)) {
    const i = list.findIndex(u => u.id === me.id);
    if (i >= 0) mine = fmtRow(list[i], i);
    else if (myRank !== null && myRank !== '' && (!cls || me.summary.cls === cls)) {
      const s = await r('ZSCORE', key, me.id);
      score[me.id] = +s; mine = Object.assign(fmtRow(me, +myRank), { rank: +myRank + 1 });
    }
  }
  return { board, scope, season, seasonLabel: seasonLabel(season), seasonEndsAt: seasonEnd(), players: +total, top, me: mine };
}

// ------------------------------------------------------------------ arena helpers
async function arenaStats(uid) {
  const [h, used, wins] = await pipe([['HGETALL', `arena:${uid}`], ['GET', `arena:t:${uid}:${today()}`], ['GET', `arena:w:${uid}:${today()}`]]);
  const o = {}; for (let i = 0; i < (h || []).length; i += 2) o[h[i]] = +h[i + 1];
  return { elo: o.elo || 1000, wins: o.wins || 0, losses: o.losses || 0, tickets: Math.max(0, CFG.arenaTicketsPerDay - (+used || 0)), winsToday: +wins || 0 };
}
async function pickOpponents(u, elo) {
  const near = await r('ZRANGEBYSCORE', 'lb:elo', elo - 300, elo + 300, 'LIMIT', 0, 40);
  let ids = near.filter(id => id !== u.id);
  if (ids.length < 3) ids = (await r('ZREVRANGE', 'lb:elo', 0, 40)).filter(id => id !== u.id);
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const users = ids.length ? (await r('MGET', ...ids.slice(0, 12).map(i => `user:${i}`))).map(json) : [];
  return users.filter(o => visible(o) && o.snapshot && o.snapshot.level >= 10).slice(0, 3).map(o => o.id);
}

// ------------------------------------------------------------------ routes
const routes = {};
const route = (m, p, fn) => { routes[`${m} ${p}`] = fn; };

route('GET', 'health', async () => {
  const [season, players] = await pipe([['GET', 'season:cur'], ['GET', 'seq:user']]);
  return { ok: true, game: 'lancelot', api: 1, season: season || seasonId(), players: +players || 0, antiCheat: CFG.antiCheat, minClient: CFG.minClient };
});

route('POST', 'register', async (req, body) => {
  const ip = clientIp(req);
  await limit('reg:' + ip, 10, 3600);
  const name = String(body.username || '').trim(), pw = body.password;
  const err = auth.validateCredentials(name, pw); if (err) throw new HttpError(400, err);
  const ipKey = `ipreg:${today()}:${ip}`;
  const [n] = await pipe([['INCR', ipKey], ['EXPIRE', ipKey, DAY]]);
  if (n > CFG.maxAccountsPerIpPerDay) throw new HttpError(429, 'Trop de comptes créés depuis cette connexion aujourd\'hui.');
  const id = 'u' + await r('INCR', 'seq:user');
  if (!(await r('SET', `uname:${name.toLowerCase()}`, id, 'NX'))) throw new HttpError(409, 'Ce pseudo est déjà pris.');
  const now = Date.now();
  const u = { id, name, pass: auth.hashPassword(pw), createdAt: now, lastSeen: now, summary: null, baseline: game.baselineSummary(now), power: 0, snapshot: null, strikes: 0, flagged: false, banned: false, title: '', saveRev: 0, lastSaveAt: 0 };
  await r(...putUser(u));
  return { token: await issueSession(u), user: publicUser(u), hasSave: false };
});

route('POST', 'login', async (req, body) => {
  const ip = clientIp(req), lname = String(body.username || '').trim().toLowerCase();
  await limit('login:' + ip, 20, 900); await limit('loginu:' + lname, 10, 900);
  const id = await r('GET', `uname:${lname}`);
  const u = id ? await getUser(id) : null;
  const ok = auth.verifyPassword(String(body.password || ''), u ? u.pass : auth.dummyHash());
  if (!u || !ok) throw new HttpError(401, 'Pseudo ou mot de passe incorrect.');
  if (u.banned) throw new HttpError(403, 'Ce compte est suspendu.');
  return { token: await issueSession(u), user: publicUser(u, { rewards: await r('LLEN', `rewards:${u.id}`) }), hasSave: u.saveRev > 0 };
});

route('POST', 'logout', async req => {
  const m = /^Bearer\s+(.+)$/.exec(req.headers.authorization || '');
  if (m) await r('DEL', `sess:${auth.tokenKey(m[1])}`);
  return { ok: true };
});

route('GET', 'me', async req => {
  const u = await currentUser(req); if (!u) return { user: null };
  const [rw, titles] = await pipe([['LLEN', `rewards:${u.id}`], ['SMEMBERS', `titles:${u.id}`]]);
  return { user: publicUser(u, { rewards: rw, titles }), hasSave: u.saveRev > 0 };
});

route('POST', 'password', async (req, body) => {
  const u = await requireUser(req);
  await limit('pw:' + u.id, 5, 3600);
  if (!auth.verifyPassword(String(body.current || ''), u.pass)) throw new HttpError(401, 'Mot de passe actuel incorrect.');
  const err = auth.validateCredentials(u.name, body.next); if (err) throw new HttpError(400, err);
  u.pass = auth.hashPassword(body.next);
  await r(...putUser(u));
  return { token: await issueSession(u), user: publicUser(u) };
});

route('GET', 'save', async req => {
  const u = await requireUser(req);
  return { save: json(await r('GET', `save:${u.id}`)), rev: u.saveRev, savedAt: u.summary ? u.summary.savedAt : 0, serverNow: Date.now() };
});

const vNum = v => String(v || '').split('.').map(n => parseInt(n, 10) || 0).reduce((a, n) => a * 1000 + n, 0);
function clientVersion(req) { const m = /^desktop\/(\d+\.\d+\.\d+)/.exec(req.headers['x-lancelot-client'] || ''); return m ? m[1] : ''; }
async function putSave(req, body) {
  const cv = clientVersion(req);
  if (cv && vNum(cv) < vNum(CFG.minClient)) throw new HttpError(426, `Mise à jour du jeu requise (version ${CFG.minClient} ou plus récente). Relancez le jeu ou installez la dernière version.`);
  const u = await requireUser(req);
  const now = Date.now();
  if (!body.force && now - (u.lastSaveAt || 0) < CFG.minSaveIntervalSec * 1000) throw new HttpError(429, 'Synchronisation trop fréquente.');
  if (!body.force && u.saveRev > 0 && body.rev !== u.saveRev) throw new HttpError(409, 'Une sauvegarde plus récente existe sur le serveur.', { rev: u.saveRev, savedAt: u.summary.savedAt });
  const save = body.save;
  const grants = +(await r('GET', `grants:${u.id}`)) || 0;
  const prev = u.summary || u.baseline || game.baselineSummary(u.createdAt);
  const all = CFG.antiCheat === 'off' ? Object.assign([], { hard: [] }) : game.validate(save, prev, { now: CFG.dev ? now + 1e9 : now, gemGrants: grants });
  const reasons = CFG.antiCheat === 'strict' ? all : Object.assign(all.hard.slice(), { hard: all.hard });
  if (reasons.length) {
    // Only impossible items/stats count as strikes, at most one per hour; rate-only refusals just wait for time to pass.
    if (reasons.hard.length && now - (u.lastStrikeAt || 0) > 3600e3) {
      u.strikes = (u.strikes || 0) + 1; u.lastStrikeAt = now;
      if (u.strikes >= 5) { u.flagged = true; u.hardFlag = true; }
    }
    u.lastRejection = { at: now, reasons };
    await r(...putUser(u));
    console.warn(`[anti-triche] ${u.name} : ${reasons.join(' | ')}`);
    throw new HttpError(422, 'Sauvegarde refusée par le serveur.', { reasons });
  }
  let a; try { a = game.analyze(save); } catch (e) { throw new HttpError(422, 'Sauvegarde illisible par le moteur du jeu.'); }
  save.name = u.name;
  const old = u.summary || {};
  u.summary = game.summarize(save, now); u.power = a.power; u.snapshot = a.snapshot; u.profile = game.profileOf(save); u.profile.bio = clean(u.profile.bio);
  u.saveRev = (u.saveRev || 0) + 1; u.lastSaveAt = now; u.lastSeen = now;
  if (u.flagged && !u.hardFlag) { u.flagged = false; u.strikes = 0; } // flagged by the old, stricter rule: a valid save clears it
  const season = await ensureSeason();
  const cmds = [['SET', `save:${u.id}`, JSON.stringify(save)], putUser(u), ['ZADD', 'active', now, u.id], ['ZADD', 'lb:power', u.power, u.id]];
  if (grants) cmds.push(['DECRBY', `grants:${u.id}`, grants]);
  // only touch leaderboards whose value changed: every command counts against the free monthly quota
  if (u.summary.bestG !== old.bestG) cmds.push(['ZADD', 'lb:stage', u.summary.bestG, u.id]);
  if (u.summary.ascensions !== old.ascensions || u.summary.bestG !== old.bestG) cmds.push(['ZADD', 'lb:asc', u.summary.ascensions * 100000 + u.summary.bestG, u.id]);
  cmds.push(['ZADD', `lb:stage:${season}`, 'GT', save.maxG | 0, u.id]);
  if (u.summary.towerSeason === season && u.summary.towerSeasonBest > 0) cmds.push(['ZADD', `lb:tower:${season}`, 'GT', u.summary.towerSeasonBest, u.id]);
  if (u.snapshot.level >= 10) cmds.push(['ZADD', 'lb:elo', 'NX', 1000, u.id], ['ZADD', 'wbceil', Math.round(game.damageCeiling(u.snapshot, 45)), u.id]);
  await pipe(cmds);
  return { rev: u.saveRev, power: u.power, savedAt: now };
}
route('PUT', 'save', (req, body) => putSave(req, body));
route('POST', 'save', (req, body) => putSave(req, body));

route('GET', 'leaderboard', async (req, body, q) => {
  const me = await currentUser(req);
  return leaderboard(q.get('board') || 'stage', q.get('scope') === 'all' ? 'all' : 'season', q.get('cls') || '', me);
});

route('POST', 'title', async (req, body) => {
  const u = await requireUser(req); const t = String(body.title || '');
  if (t && !(await r('SISMEMBER', `titles:${u.id}`, t))) throw new HttpError(400, 'Titre non obtenu.');
  u.title = t; await r(...putUser(u)); return { title: t };
});

route('GET', 'rewards', async req => {
  const u = await requireUser(req);
  return { rewards: (await r('LRANGE', `rewards:${u.id}`, 0, 49)).map(json).filter(Boolean) };
});
route('POST', 'rewards/claim', async (req, body) => {
  const u = await requireUser(req);
  const raw = await r('LRANGE', `rewards:${u.id}`, 0, 99);
  const item = raw.find(s => (json(s) || {}).id === body.id);
  if (!item) throw new HttpError(404, 'Récompense introuvable.');
  if (!(await r('LREM', `rewards:${u.id}`, 1, item))) throw new HttpError(409, 'Récompense déjà réclamée.');
  const rw = json(item);
  const cmds = [['INCRBY', `grants:${u.id}`, rw.gems || 0], ['EXPIRE', `grants:${u.id}`, 30 * DAY]];
  if (rw.title) cmds.push(['SADD', `titles:${u.id}`, rw.title]);
  await pipe(cmds);
  if (rw.title && !u.title) { u.title = rw.title; await r(...putUser(u)); }
  return { gems: rw.gems || 0, title: rw.title || null, farmMin: rw.farmMin || 0 };
});

route('GET', 'arena', async req => {
  const u = await requireUser(req);
  const st = await arenaStats(u.id);
  if (!u.arenaOpp || Date.now() - (u.arenaOppAt || 0) > 10 * 60e3) { u.arenaOpp = await pickOpponents(u, st.elo); u.arenaOppAt = Date.now(); await r(...putUser(u)); }
  const opps = u.arenaOpp.length ? (await r('MGET', ...u.arenaOpp.map(i => `user:${i}`))).map(json).filter(visible) : [];
  const elos = opps.length ? await pipe(opps.map(o => ['HGET', `arena:${o.id}`, 'elo'])) : [];
  const history = (await r('LRANGE', `arena:h:${u.id}`, 0, 9)).map(json).filter(Boolean);
  return {
    elo: st.elo, rank: arena.rankOf(st.elo), ranks: arena.RANKS, wins: st.wins, losses: st.losses, tickets: st.tickets, maxTickets: CFG.arenaTicketsPerDay,
    eligible: !!(u.snapshot && u.snapshot.level >= 10),
    opponents: opps.map((o, i) => { const e = +elos[i] || 1000; return { id: o.id, name: o.name, title: o.title || '', cls: o.snapshot.cls, level: o.snapshot.level, power: o.power || 0, elo: e, rank: arena.rankOf(e), gear: o.snapshot.gear }; }),
    history,
  };
});
route('POST', 'arena/refresh', async req => {
  const u = await requireUser(req); await limit('arref:' + u.id, 1, 10);
  const st = await arenaStats(u.id); u.arenaOpp = await pickOpponents(u, st.elo); u.arenaOppAt = Date.now(); await r(...putUser(u));
  return { ok: true };
});
route('POST', 'arena/fight', async (req, body) => {
  const u = await requireUser(req);
  await limit('arfight:' + u.id, 1, 3);
  if (!u.snapshot || u.snapshot.level < 10) throw new HttpError(403, 'L\'arène s\'ouvre au niveau 10 (synchronisez votre partie).');
  if (!(u.arenaOpp || []).includes(body.opponent)) throw new HttpError(400, 'Adversaire indisponible, actualisez la liste.');
  const tk = `arena:t:${u.id}:${today()}`;
  const [used] = await pipe([['INCR', tk], ['EXPIRE', tk, 2 * DAY]]);
  if (used > CFG.arenaTicketsPerDay) throw new HttpError(403, 'Plus de combats aujourd\'hui. Revenez demain !');
  const o = await getUser(body.opponent);
  if (!visible(o) || !o.snapshot) throw new HttpError(404, 'Adversaire introuvable.');
  const [me, them] = await Promise.all([arenaStats(u.id), arenaStats(o.id)]);
  const result = arena.simulate(u.snapshot, o.snapshot, u.name, o.name, crypto.randomBytes(4).readUInt32LE(0));
  const won = result.winner === 0;
  const e = arena.elo(me.elo, them.elo, won ? 1 : 0);
  const season = await ensureSeason();
  const now = Date.now();
  const wk = `arena:w:${u.id}:${today()}`;
  const gems = won && me.winsToday < 10 ? 3 : 0;
  const cmds = [
    ['HINCRBY', `arena:${u.id}`, 'elo', e.delta], ['HINCRBY', `arena:${o.id}`, 'elo', -e.delta],
    ['HINCRBY', `arena:${u.id}`, won ? 'wins' : 'losses', 1], ['HINCRBY', `arena:${o.id}`, won ? 'losses' : 'wins', 1],
    ['ZADD', 'lb:elo', e.a, u.id], ['ZADD', 'lb:elo', e.b, o.id], ['ZADD', `lb:arena:${season}`, e.a, u.id], ['ZADD', `lb:arena:${season}`, e.b, o.id],
    ['LPUSH', `arena:h:${u.id}`, JSON.stringify({ at: now, vs: o.name, attack: true, won, delta: e.delta })], ['LTRIM', `arena:h:${u.id}`, 0, 9],
    ['LPUSH', `arena:h:${o.id}`, JSON.stringify({ at: now, vs: u.name, attack: false, won: !won, delta: -e.delta })], ['LTRIM', `arena:h:${o.id}`, 0, 9],
  ];
  // first fight: the hash starts empty, so seed it at 1000 before applying the delta
  if (!me.wins && !me.losses) cmds.unshift(['HSETNX', `arena:${u.id}`, 'elo', 1000]);
  if (!them.wins && !them.losses) cmds.unshift(['HSETNX', `arena:${o.id}`, 'elo', 1000]);
  if (won) cmds.push(['INCR', wk], ['EXPIRE', wk, 2 * DAY]);
  if (gems) cmds.push(['INCRBY', `grants:${u.id}`, gems], ['EXPIRE', `grants:${u.id}`, 30 * DAY]);
  await pipe(cmds);
  u.arenaOpp = await pickOpponents(u, e.a); u.arenaOppAt = now; await r(...putUser(u));
  return { result, won, delta: e.delta, elo: e.a, rank: arena.rankOf(e.a), tickets: Math.max(0, CFG.arenaTicketsPerDay - used), gems, me: { name: u.name, cls: u.snapshot.cls, gear: u.snapshot.gear }, foe: { id: o.id, name: o.name, cls: o.snapshot.cls, level: o.snapshot.level, elo: e.b } };
});

route('GET', 'worldboss', async req => {
  const me = await currentUser(req); const wb = await ensureWorldBoss();
  const [hp, top, fighters, mine] = await pipe([['GET', `wb:hp:${wb.cycle}`], ['ZREVRANGE', `wb:contrib:${wb.cycle}`, 0, 9, 'WITHSCORES'], ['ZCARD', `wb:contrib:${wb.cycle}`], me ? ['ZSCORE', `wb:contrib:${wb.cycle}`, me.id] : ['ECHO', '']]);
  const ids = []; for (let i = 0; i < top.length; i += 2) ids.push(top[i]);
  const users = ids.length ? (await r('MGET', ...ids.map(i => `user:${i}`))).map(json) : [];
  return { cycle: wb.cycle, name: wb.name, hp: Math.max(0, +hp || 0), maxHp: wb.maxHp, endsAt: wb.endsAt, killedAt: wb.killedAt, fighters: +fighters, top: ids.map((id, i) => ({ name: users[i] ? users[i].name : '?', dmg: +top[i * 2 + 1] })), me: me ? { dmg: +mine || 0, nextHitAt: (me.wbLastHit || 0) + 10 * 60e3 } : null, serverNow: Date.now() };
});
route('POST', 'worldboss/hit', async (req, body) => {
  const u = await requireUser(req); const wb = await ensureWorldBoss();
  if (wb.killedAt) throw new HttpError(409, 'Azhul est déjà tombé. Le prochain réveil approche.');
  if (Date.now() < (u.wbLastHit || 0) + 10 * 60e3) throw new HttpError(429, 'Vous avez déjà affronté Azhul récemment.');
  if (!u.snapshot) throw new HttpError(403, 'Synchronisez votre partie avant d\'affronter le boss.');
  const claimed = Math.max(0, Number(body.damage) || 0);
  const ceiling = game.damageCeiling(u.snapshot, 45);
  const dmg = Math.round(Math.min(claimed, ceiling));
  if (claimed > ceiling * 1.05) console.warn(`[anti-triche] ${u.name} : dégâts au boss plafonnés (${Math.round(claimed)} > ${Math.round(ceiling)})`);
  u.wbLastHit = Date.now();
  const season = await ensureSeason();
  const [hpAfter] = await pipe([['INCRBYFLOAT', `wb:hp:${wb.cycle}`, -dmg], ['ZINCRBY', `wb:contrib:${wb.cycle}`, dmg, u.id], ['EXPIRE', `wb:contrib:${wb.cycle}`, 30 * DAY], ['ZINCRBY', `lb:wb:${season}`, dmg, u.id], putUser(u)]);
  const hp = +hpAfter;
  let killed = false;
  if (hp <= 0 && hp + dmg > 0) { // this hit finished it (atomic decrement decides the single killer)
    killed = true; wb.killedAt = Date.now(); await settleWorldBoss(wb);
  }
  return { dealt: dmg, capped: dmg < claimed, hp: Math.max(0, hp), maxHp: wb.maxHp, killed };
});

// ------------------------------------------------------------------ public profile
const BAD = ['merde', 'putain', 'connard', 'connasse', 'salope', 'encul', 'pute', 'batard', 'bâtard', 'nique', 'fdp', 'ntm', 'pd', 'fuck', 'shit', 'bitch', 'nigg', 'negro', 'pédé', 'tg'];
function clean(text) {
  let t = String(text || '').replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  for (const w of BAD) t = t.replace(new RegExp(`(^|[^a-zà-ÿ])(${w}[a-zà-ÿ]*)`, 'gi'), (m, a, b) => a + '*'.repeat(b.length));
  return t;
}
async function userByName(name) { const id = await r('GET', `uname:${String(name || '').trim().toLowerCase()}`); const u = id ? await getUser(id) : null; if (!u || u.banned) throw new HttpError(404, 'Joueur introuvable.'); return u; }
route('GET', 'profile', async (req, body, q) => {
  const u = await userByName(q.get('name'));
  const [seen, frN] = await pipe([['ZSCORE', 'active', u.id], ['SCARD', `fr:${u.id}`]]);
  const s = u.summary || {};
  return { name: u.name, title: dispTitle(u), ...look(u), badge: (u.profile || {}).badge || '', bio: (u.profile || {}).bio || '', pet: (u.profile || {}).pet || null,
    cls: s.cls || null, level: s.level || 1, bestG: s.bestG || 1, ascensions: s.ascensions || 0, power: u.power || 0, towerBest: s.towerBest || 0, playTime: s.playTime || 0,
    stats: (u.profile || {}).stats || {}, friends: +frN || 0, createdAt: u.createdAt, online: Date.now() - (+seen || 0) < ONLINE_MS, lastSeen: +seen || 0, flagged: !!u.flagged };
});

// ------------------------------------------------------------------ friends
const MAX_FRIENDS = 30;
route('GET', 'friends', async req => {
  const u = await requireUser(req);
  const [fr, rq] = await pipe([['SMEMBERS', `fr:${u.id}`], ['SMEMBERS', `frq:${u.id}`], ['ZADD', 'active', Date.now(), u.id]]);
  const ids = [...fr, ...rq];
  const users = ids.length ? (await r('MGET', ...ids.map(i => `user:${i}`))).map(json) : [];
  const byId = Object.fromEntries(users.filter(Boolean).map(x => [x.id, x]));
  const seen = await onlineAt(fr);
  const gifts = fr.length ? await pipe(fr.map(id => ['EXISTS', `gift:${u.id}:${id}:${today()}`])) : [];
  const card = x => ({ name: x.name, title: dispTitle(x), ...look(x), cls: x.summary ? x.summary.cls : null, level: x.summary ? x.summary.level : 1, bestG: x.summary ? x.summary.bestG : 1 });
  return {
    friends: fr.map((id, i) => byId[id] && !byId[id].banned ? Object.assign(card(byId[id]), { online: Date.now() - seen[id] < ONLINE_MS, lastSeen: seen[id], giftSent: !!gifts[i] }) : null).filter(Boolean)
      .sort((a, b) => (b.online - a.online) || (b.lastSeen - a.lastSeen)),
    requests: rq.map(id => byId[id] && !byId[id].banned ? card(byId[id]) : null).filter(Boolean), max: MAX_FRIENDS,
  };
});
route('POST', 'friends/request', async (req, body) => {
  const u = await requireUser(req); await limit('frq:' + u.id, 20, 3600);
  const o = await userByName(body.name);
  if (o.id === u.id) throw new HttpError(400, 'Vous êtes déjà votre meilleur ami.');
  const [already, n, theyAsked] = await pipe([['SISMEMBER', `fr:${u.id}`, o.id], ['SCARD', `fr:${u.id}`], ['SISMEMBER', `frq:${u.id}`, o.id]]);
  if (already) throw new HttpError(409, `${o.name} est déjà votre ami.`);
  if (n >= MAX_FRIENDS) throw new HttpError(409, `Maximum ${MAX_FRIENDS} amis.`);
  if (theyAsked) { await pipe([['SADD', `fr:${u.id}`, o.id], ['SADD', `fr:${o.id}`, u.id], ['SREM', `frq:${u.id}`, o.id]]); return { ok: true, accepted: true }; }
  await r('SADD', `frq:${o.id}`, u.id);
  return { ok: true };
});
route('POST', 'friends/accept', async (req, body) => {
  const u = await requireUser(req); const o = await userByName(body.name);
  if (!(await r('SREM', `frq:${u.id}`, o.id))) throw new HttpError(404, 'Demande introuvable.');
  const [n] = await pipe([['SCARD', `fr:${u.id}`]]);
  if (n >= MAX_FRIENDS) throw new HttpError(409, `Maximum ${MAX_FRIENDS} amis.`);
  await pipe([['SADD', `fr:${u.id}`, o.id], ['SADD', `fr:${o.id}`, u.id], ['SREM', `frq:${o.id}`, u.id]]);
  return { ok: true };
});
route('POST', 'friends/decline', async (req, body) => { const u = await requireUser(req); const o = await userByName(body.name); await r('SREM', `frq:${u.id}`, o.id); return { ok: true }; });
route('POST', 'friends/remove', async (req, body) => { const u = await requireUser(req); const o = await userByName(body.name); await pipe([['SREM', `fr:${u.id}`, o.id], ['SREM', `fr:${o.id}`, u.id]]); return { ok: true }; });
route('POST', 'friends/gift', async (req, body) => {
  const u = await requireUser(req); const o = await userByName(body.name);
  if (!(await r('SISMEMBER', `fr:${u.id}`, o.id))) throw new HttpError(403, 'Ce joueur n\'est pas votre ami.');
  if (!(await r('SET', `gift:${u.id}:${o.id}:${today()}`, '1', 'NX', 'EX', 2 * DAY))) throw new HttpError(409, 'Cadeau déjà envoyé aujourd\'hui.');
  await r('RPUSH', `rewards:${o.id}`, JSON.stringify({ id: rid(), at: Date.now(), gems: 2, farmMin: 10, text: `Cadeau de ${u.name}` }));
  return { ok: true };
});

// ------------------------------------------------------------------ global chat (polled; read needs no session to keep the quota low)
route('GET', 'chat', async (req, body, q) => {
  const after = +q.get('after') || 0;
  const seq = +(await r('GET', 'chat:seq')) || 0;
  if (seq <= after) return { seq, messages: [] };
  const msgs = (await r('LRANGE', 'chat', 0, 59)).map(json).filter(m => m && m.id > after).reverse();
  return { seq, messages: msgs };
});
route('POST', 'chat', async (req, body) => {
  const u = await requireUser(req);
  if (u.muted) throw new HttpError(403, 'Vous ne pouvez plus écrire dans le chat.');
  if ((u.summary ? u.summary.level : 1) < 5) throw new HttpError(403, 'Le chat s\'ouvre au niveau 5 (synchronisez votre partie).');
  await limit('chat:' + u.id, 1, 3); await limit('chatm:' + u.id, 15, 60);
  const text = clean(body.text).slice(0, 140);
  if (!text) throw new HttpError(400, 'Message vide.');
  const id = await r('INCR', 'chat:seq');
  const msg = { id, at: Date.now(), name: u.name, title: dispTitle(u), ...look(u), cls: u.summary ? u.summary.cls : null, text };
  await pipe([['LPUSH', 'chat', JSON.stringify(msg)], ['LTRIM', 'chat', 0, 99], ['ZADD', 'active', Date.now(), u.id]]);
  return { ok: true, id };
});

// ------------------------------------------------------------------ handler (Vercel Node runtime or local test harness)
module.exports = async function handler(req, res) {
  const send = (status, obj) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(obj)); };
  try {
    // Desktop-only API: browsers always send Origin on cross-site requests, the desktop client never does.
    if (req.headers.origin) throw new HttpError(403, 'Lancelot se joue uniquement depuis l\'application.');
    const url = new URL(req.url, 'http://x');
    const routeName = (url.searchParams.get('route') || url.pathname.replace(/^\/api\/?/, '')).replace(/\/+$/, '');
    url.searchParams.delete('route');
    const fn = routes[`${req.method} ${routeName}`];
    if (!fn) throw new HttpError(404, 'Route inconnue.');
    if (req.method !== 'GET' && !String(req.headers['x-lancelot-client'] || '').startsWith('desktop')) throw new HttpError(403, 'Client non reconnu.');
    const body = req.method === 'GET' ? {} : await readBody(req);
    send(200, await fn(req, body, url.searchParams));
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    send(status, Object.assign({ error: status === 500 ? 'Erreur interne du serveur.' : e.message }, e.extra || {}));
  }
};
