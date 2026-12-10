// Administration en ligne de commande. Nécessite les variables de la base Upstash :
//   KV_REST_API_URL et KV_REST_API_TOKEN (Vercel → Storage → votre base → « .env.local »)
'use strict';
const fs = require('fs');
if (fs.existsSync('.env.local')) for (const line of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_]+)="?([^"]*)"?$/.exec(line.trim()); if (m && !process.env[m[1]]) process.env[m[1]] = m[2]; }
const { r, pipe, json } = require('./lib/redis.js');
const auth = require('./lib/auth.js');
const [cmd, ...args] = process.argv.slice(2);
async function find(name) { const id = await r('GET', `uname:${String(name || '').toLowerCase()}`); if (!id) { console.error('Joueur introuvable :', name); process.exit(1); } return json(await r('GET', `user:${id}`)); }
const save = u => r('SET', `user:${u.id}`, JSON.stringify(u));
async function allUsers() { const n = +(await r('GET', 'seq:user')) || 0; if (!n) return []; const keys = Array.from({ length: n }, (_, i) => `user:u${i + 1}`); const out = []; for (let i = 0; i < keys.length; i += 100) out.push(...(await r('MGET', ...keys.slice(i, i + 100))).map(json).filter(Boolean)); return out; }
(async () => {
  switch (cmd) {
    case 'list': for (const u of await allUsers()) console.log(`${u.name.padEnd(16)} niv.${String(u.summary ? u.summary.level : 1).padStart(4)}  étape ${String(u.summary ? u.summary.bestG : 1).padStart(4)}  puissance ${String(u.power || 0).padStart(12)}  ${u.banned ? 'BANNI ' : ''}${u.flagged ? 'SIGNALÉ ' : ''}${u.strikes ? `(${u.strikes} refus)` : ''}`); break;
    case 'show': { const u = await find(args[0]); u.pass = '[masqué]'; console.log(JSON.stringify(u, null, 2)); break; }
    case 'stats': { const [n, s, wb] = await pipe([['GET', 'seq:user'], ['GET', 'season:cur'], ['GET', 'wb:state']]); console.log({ comptes: +n || 0, saison: s, bossMondial: json(wb) }); break; }
    case 'ban': { const u = await find(args[0]); u.banned = true; await save(u); console.log('Banni.'); break; }
    case 'unban': { const u = await find(args[0]); u.banned = false; await save(u); console.log('Rétabli.'); break; }
    case 'unflag': { const u = await find(args[0]); u.flagged = false; u.hardFlag = false; u.strikes = 0; await save(u); console.log('Signalement levé.'); break; }
    case 'why': { const u = await find(args[0]); const lr = u.lastRejection; console.log(`${u.name} : ${u.flagged ? 'SIGNALÉ (masqué des classements)' : 'visible'} · ${u.strikes || 0} refus comptés`); console.log(lr ? `Dernier refus le ${new Date(lr.at).toLocaleString('fr-FR')} :\n - ${lr.reasons.join('\n - ')}` : 'Aucun refus enregistré.'); break; }
    case 'reset-password': { const u = await find(args[0]); const e = auth.validateCredentials(u.name, args[1]); if (e) { console.error(e); process.exit(1); } u.pass = auth.hashPassword(args[1]); await save(u); console.log('Mot de passe changé.'); break; }
    case 'unflag-all': { let n = 0; for (const u of await allUsers()) if (u.flagged || u.strikes || u.lastRejection) { u.flagged = false; u.hardFlag = false; u.strikes = 0; delete u.lastRejection; await save(u); n++; } console.log(`${n} compte(s) remis à zéro.`); break; }
    case 'mute': { const u = await find(args[0]); u.muted = true; await save(u); console.log('Muet dans le chat.'); break; }
    case 'unmute': { const u = await find(args[0]); u.muted = false; await save(u); console.log('Peut de nouveau écrire.'); break; }
    case 'chat-clear': await r('DEL', 'chat'); console.log('Chat vidé.'); break;
    case 'give-gems': { const u = await find(args[0]); await r('RPUSH', `rewards:${u.id}`, JSON.stringify({ id: Math.random().toString(16).slice(2, 14), at: Date.now(), gems: Math.max(1, +args[1] || 0), text: args.slice(2).join(' ') || 'Cadeau de l\'administrateur' })); console.log('Récompense envoyée.'); break; }
    case 'delete': { const u = await find(args[0]); await pipe([['DEL', `user:${u.id}`, `save:${u.id}`, `uname:${u.name.toLowerCase()}`, `rewards:${u.id}`, `titles:${u.id}`, `arena:${u.id}`, `arena:h:${u.id}`], ...['lb:stage', 'lb:power', 'lb:asc', 'lb:elo', 'wbceil', 'active'].map(k => ['ZREM', k, u.id])]); console.log('Compte supprimé.'); break; }
    default: console.log(`Commandes :
  node admin.js list | stats | show <pseudo>
  node admin.js why <pseudo>             (pourquoi un joueur est refusé ou masqué)
  node admin.js ban|unban|unflag <pseudo>
  node admin.js reset-password <pseudo> <nouveau-mdp>
  node admin.js give-gems <pseudo> <n> [message]
  node admin.js unflag-all              (lève tous les signalements)
  node admin.js mute|unmute <pseudo>   ·   node admin.js chat-clear
  node admin.js delete <pseudo>`);
  }
})().catch(e => { console.error('Erreur :', e.message); process.exit(1); });
