// End-to-end test of the cloud API against the local Upstash emulator.
'use strict';
const http = require('http'), assert = require('assert');
const createMock = require('./upstash-mock.js');
const mock = createMock();
let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed++; console.log('  ✓', m); };

(async () => {
  await new Promise(r => mock.server.listen(0, '127.0.0.1', r));
  process.env.KV_REST_API_URL = `http://127.0.0.1:${mock.server.address().port}`;
  process.env.KV_REST_API_TOKEN = 'test-token';
  process.env.ANTICHEAT = 'strict'; // the suite exercises every check; production defaults to 'light'
  const handler = require('../api/index.js');
  const { Engine } = require('../lib/game.js');
  const redis = require('../lib/redis.js');
  const api = http.createServer((req, res) => handler(req, res));
  await new Promise(r => api.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${api.address().port}`;

  class Client {
    constructor() { this.token = ''; }
    async req(method, p, body, headers = {}) {
      const res = await fetch(base + '/api/' + p, { method, headers: Object.assign({ 'Content-Type': 'application/json', 'X-Lancelot-Client': 'desktop/1.2.1' }, this.token ? { Authorization: 'Bearer ' + this.token } : {}, headers), body: body ? JSON.stringify(body) : undefined });
      const data = await res.json().catch(() => null);
      if (data && data.token) this.token = data.token;
      return { status: res.status, data };
    }
  }
  const makeSave = (cls, sec) => { Engine.create('x', cls); for (let t = 0; t < sec; t += 0.05) Engine.tick(0.05); return JSON.parse(Engine.serialize()); };
  const userOf = async name => JSON.parse(mock.kv.get(`user:${mock.kv.get('uname:' + name).v}`).v);
  const patchUser = async (name, fn) => { const k = `user:${mock.kv.get('uname:' + name).v}`; const u = JSON.parse(mock.kv.get(k).v); fn(u); mock.kv.set(k, { t: 's', v: JSON.stringify(u) }); };
  const a = new Client(), b = new Client();

  console.log('Accès');
  ok((await new Client().req('GET', 'health', null, { Origin: 'https://evil.example' })).status === 403, 'navigateur (en-tête Origin) refusé : jeu uniquement en application');
  ok((await new Client().req('POST', 'login', {}, { 'X-Lancelot-Client': '' })).status === 403, 'client non reconnu refusé');
  let r = await new Client().req('GET', 'health');
  ok(r.status === 200 && r.data.game === 'lancelot', 'santé de l\'API');

  console.log('Comptes');
  ok((await a.req('POST', 'register', { username: 'ab', password: 'motdepasse' })).status === 400, 'pseudo trop court refusé');
  r = await a.req('POST', 'register', { username: 'Arthur', password: 'motdepasse1' });
  ok(r.status === 200 && a.token.length > 30, 'inscription + jeton de session');
  ok((await b.req('POST', 'register', { username: 'ARTHUR', password: 'motdepasse1' })).status === 409, 'pseudo unique (insensible à la casse)');
  ok((await b.req('POST', 'register', { username: 'Gauvain', password: 'motdepasse2' })).status === 200, 'second compte');
  ok((await new Client().req('POST', 'login', { username: 'arthur', password: 'mauvais-mdp' })).status === 401, 'mauvais mot de passe refusé');
  const c2 = new Client(); r = await c2.req('POST', 'login', { username: 'arthur', password: 'motdepasse1' });
  ok(r.status === 200 && c2.token && c2.token !== a.token, 'connexion depuis un second appareil');
  ok((await new Client().req('GET', 'save')).status === 401, 'sauvegarde protégée par le jeton');
  const dump = JSON.stringify([...mock.kv.entries()]);
  ok(!dump.includes('motdepasse1') && !dump.includes(a.token), 'ni mot de passe ni jeton stockés en clair');

  console.log('Sauvegardes et anti-triche');
  redis.resetCount();
  const s1 = makeSave('warrior', 60);
  r = await a.req('PUT', 'save', { save: s1, rev: 0, force: true });
  ok(r.status === 200 && r.data.rev === 1, `sauvegarde acceptée (puissance ${r.data && r.data.power}, ${redis.commands} commandes Redis)`);
  ok((await a.req('PUT', 'save', { save: s1, rev: 1 })).status === 429, 'synchronisation trop rapprochée refusée');
  await patchUser('arthur', u => { u.lastSaveAt = 0; });
  ok((await a.req('PUT', 'save', { save: s1, rev: 0 })).status === 409, 'conflit de révision détecté');
  const cheat = JSON.parse(JSON.stringify(s1)); cheat.bestG = cheat.maxG = cheat.g = 400;
  r = await a.req('PUT', 'save', { save: cheat, rev: 1 });
  ok(r.status === 422, `étape trafiquée refusée (${r.data.reasons[0]})`);
  const cheat2 = JSON.parse(JSON.stringify(s1)); cheat2.equip.weapon = Object.assign({}, cheat2.inv[0] || {}, { id: 9999, slot: 'weapon', fam: 'sword', rarity: 5, ilvl: 2, up: 0, q: 1, affixes: ['dmg', 'str', 'int', 'vit', 'luk'].map(k => ({ k, v: 99999 })), icon: [0, 0], name: 'Triche', req: 1 });
  r = await a.req('PUT', 'save', { save: cheat2, rev: 1 });
  ok(r.status === 422, `objet impossible refusé (${r.data.reasons[0]})`);

  ok((await a.req('PUT', 'save', { save: s1, rev: 1 }, { 'X-Lancelot-Client': 'desktop/1.2.0' })).status === 426, 'ancienne version du jeu refusée (boucle d\'Ascension)');
  console.log('Progression (horloge reculée de 2 h)');
  for (const n of ['arthur', 'gauvain']) await patchUser(n, u => { if (u.summary) u.summary.savedAt -= 2 * 3600e3; u.baseline.savedAt -= 2 * 3600e3; u.lastSaveAt = 0; });
  const big1 = makeSave('mage', 900), big2 = makeSave('paladin', 900);
  redis.resetCount();
  r = await a.req('PUT', 'save', { save: big1, rev: 1 });
  ok(r.status === 200, `15 min de jeu acceptées (niv. ${big1.level}, étape ${big1.bestG}, ${redis.commands} commandes)`);
  ok((await b.req('PUT', 'save', { save: big2, rev: 0, force: true })).status === 200, `second joueur synchronisé (niv. ${big2.level})`);

  console.log('Classements');
  redis.resetCount();
  r = await a.req('GET', 'leaderboard?board=stage&scope=all');
  ok(r.status === 200 && r.data.top.length === 2 && r.data.me, `étapes : ${r.data.top.map(x => x.name + ' ' + x.value).join(', ')} (${redis.commands} commandes)`);
  r = await a.req('GET', 'leaderboard?board=power&cls=mage');
  ok(r.data.top.length === 1 && r.data.top[0].name === 'Arthur', 'filtre par classe');
  r = await a.req('GET', 'leaderboard?board=stage');
  ok(r.data.top.length === 2, 'classement de la saison en cours');

  console.log('Arène');
  r = await a.req('GET', 'arena');
  ok(r.status === 200 && r.data.eligible && r.data.opponents.length === 1, `adversaire proposé (cote ${r.data.elo})`);
  r = await a.req('POST', 'arena/fight', { opponent: r.data.opponents[0].id });
  ok(r.status === 200 && r.data.result.log.length > 0, `duel simulé côté serveur : ${r.data.won ? 'victoire' : 'défaite'} en ${r.data.result.duration} s, cote ${r.data.elo} (${r.data.delta > 0 ? '+' : ''}${r.data.delta})`);
  const gb = (await b.req('GET', 'arena')).data;
  ok(gb.elo === 1000 - r.data.delta && gb.history.length === 1, `la cote du défenseur est mise à jour (${gb.elo}) et le combat apparaît dans son historique`);
  ok((await a.req('POST', 'arena/fight', { opponent: 'u999' })).status !== 200, 'adversaire arbitraire refusé');

  console.log('Boss mondial partagé');
  r = await a.req('GET', 'worldboss');
  ok(r.status === 200 && r.data.hp > 0, `boss actif : ${Math.round(r.data.hp)} PV (cycle ${r.data.cycle})`);
  const maxHp = r.data.maxHp;
  r = await a.req('POST', 'worldboss/hit', { damage: 1e15 });
  ok(r.status === 200 && r.data.capped, `dégâts plafonnés (${r.data.dealt} retenus)`);
  ok((await a.req('POST', 'worldboss/hit', { damage: 1 })).status === 429, 'temps de recharge appliqué');
  // finish it with the second player at a small boss to test the kill + shared rewards
  mock.kv.set(`wb:hp:${r.data ? 1 : 1}`, { t: 's', v: '10' });
  r = await b.req('POST', 'worldboss/hit', { damage: 50 });
  ok(r.status === 200 && r.data.killed, 'coup fatal détecté atomiquement');
  r = await a.req('GET', 'rewards');
  ok(r.data.rewards.length === 1 && r.data.rewards[0].gems > 0, `récompense partagée versée (${r.data.rewards[0].gems} gemmes)`);
  const claim = await a.req('POST', 'rewards/claim', { id: r.data.rewards[0].id });
  ok(claim.status === 200 && (await a.req('POST', 'rewards/claim', { id: r.data.rewards[0].id })).status === 404, 'récompense réclamée une seule fois');

  console.log('Fin de saison');
  mock.kv.set('season:cur', { t: 's', v: '2000-01' });
  mock.kv.set('lb:stage:2000-01', mock.kv.get(`lb:stage:${new Date().toISOString().slice(0, 7)}`));
  await a.req('GET', 'leaderboard?board=stage');
  r = await a.req('GET', 'rewards');
  ok(r.data.rewards.some(x => /Saison janvier 2000/.test(x.text)), 'récompenses de saison distribuées');
  const t = r.data.rewards.find(x => x.title);
  await a.req('POST', 'rewards/claim', { id: t.id });
  r = await a.req('GET', 'me');
  ok(r.data.user.titles.includes(t.title), `titre obtenu : « ${t.title} »`);
  ok((await a.req('POST', 'title', { title: 'Roi du monde' })).status === 400, 'titre non obtenu refusé');

  console.log('Profil, amis, chat, Tour');
  r = await a.req('GET', 'profile?name=gauvain');
  ok(r.status === 200 && r.data.name === 'Gauvain' && r.data.avatar && r.data.frame, `profil public (${r.data.avatar}, cadre ${r.data.frame})`);
  ok((await a.req('POST', 'friends/request', { name: 'Gauvain' })).status === 200, 'demande d\'ami envoyée');
  r = await b.req('GET', 'friends');
  ok(r.data.requests.length === 1 && r.data.requests[0].name === 'Arthur', 'demande reçue');
  ok((await b.req('POST', 'friends/accept', { name: 'Arthur' })).status === 200, 'demande acceptée');
  r = await a.req('GET', 'friends');
  ok(r.data.friends.length === 1 && r.data.friends[0].online, 'ami listé et en ligne');
  ok((await a.req('POST', 'friends/gift', { name: 'Gauvain' })).status === 200 && (await a.req('POST', 'friends/gift', { name: 'Gauvain' })).status === 409, 'un cadeau par jour');
  r = await b.req('GET', 'rewards');
  ok(r.data.rewards.some(x => /Cadeau de Arthur/.test(x.text) && x.farmMin === 10), 'cadeau reçu dans les récompenses');
  ok((await a.req('POST', 'chat', { text: 'Salut <b>tout</b> le monde, putain !' })).status === 200, 'message envoyé');
  ok((await a.req('POST', 'chat', { text: 'spam' })).status === 429, 'anti-spam du chat');
  r = await new Client().req('GET', 'chat?after=0');
  ok(r.data.messages.length === 1 && !/[<>]/.test(r.data.messages[0].text) && /\*{6}/.test(r.data.messages[0].text), `chat lisible sans session, filtré : « ${r.data.messages[0].text} »`);
  ok((await new Client().req('GET', `chat?after=${r.data.seq}`)).data.messages.length === 0, 'aucun message en double');
  await patchUser('arthur', u => { u.lastSaveAt = 0; });
  const tw = JSON.parse(JSON.stringify(big1)); tw.tower = { best: 12, season: new Date().toISOString().slice(0, 7), sbest: 12 };
  r = await a.req('PUT', 'save', { save: tw, rev: (await userOf('arthur')).saveRev });
  r = await a.req('GET', 'leaderboard?board=tower');
  ok(r.data.top.length === 1 && r.data.top[0].value === 12, 'classement de la Tour (saison)');
  ok((await b.req('POST', 'friends/remove', { name: 'Arthur' })).status === 200 && (await a.req('GET', 'friends')).data.friends.length === 0, 'ami retiré des deux côtés');

  console.log('Déconnexion');
  await a.req('POST', 'logout', {});
  ok((await a.req('GET', 'save')).status === 401, 'jeton révoqué après déconnexion');

  console.log(`\n${passed} vérifications réussies · ${mock.total} commandes Redis au total`);
  api.close(); mock.server.close(); process.exit(0);
})().catch(e => { console.error('ÉCHEC :', e); process.exit(1); });
