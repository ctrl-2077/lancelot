// Minimal Upstash Redis REST client (fetch only, no dependency).
// Reads the variables injected by the Vercel ↔ Upstash integration.
'use strict';
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
let count = 0;

async function call(path, body) {
  if (!URL_ || !TOKEN) throw Object.assign(new Error('Base de données non configurée (KV_REST_API_URL / KV_REST_API_TOKEN).'), { status: 503 });
  const res = await fetch(URL_.replace(/\/$/, '') + path, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error('Redis : ' + ((data && data.error) || res.status));
  return data;
}
// one command: r('GET', 'key') → result
async function r(...cmd) {
  count++;
  const d = await call('', cmd.map(String));
  if (d.error) throw new Error('Redis : ' + d.error);
  return d.result;
}
// several commands in one round trip: pipe([['GET','a'],['SET','b','1']]) → [results]
async function pipe(cmds) {
  if (!cmds.length) return [];
  count += cmds.length;
  const d = await call('/pipeline', cmds.map(c => c.map(String)));
  return d.map(x => { if (x.error) throw new Error('Redis : ' + x.error); return x.result; });
}
const json = v => { if (v === null || v === undefined) return null; try { return JSON.parse(v); } catch (e) { return null; } };
module.exports = { r, pipe, json, get commands() { return count; }, resetCount() { count = 0; } };
