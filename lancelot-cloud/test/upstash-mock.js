// In-memory emulator of the Upstash Redis REST API (the commands Lancelot uses).
'use strict';
const http = require('http');
function createMock() {
  const kv = new Map(), exp = new Map(); let total = 0;
  const alive = k => { const e = exp.get(k); if (e && e < Date.now()) { kv.delete(k); exp.delete(k); } return kv.has(k); };
  const get = (k, type) => { if (!alive(k)) return null; const v = kv.get(k); if (type && v.t !== type) throw new Error('WRONGTYPE'); return v; };
  const zs = k => { let v = get(k, 'z'); if (!v) { v = { t: 'z', m: new Map() }; kv.set(k, v); } return v.m; };
  const sortedZ = (k, rev) => { const v = get(k, 'z'); if (!v) return []; return [...v.m.entries()].sort((a, b) => rev ? (b[1] - a[1] || (a[0] < b[0] ? 1 : -1)) : (a[1] - b[1] || (a[0] < b[0] ? -1 : 1))); };
  const range = (arr, s, e) => { const n = arr.length; s = +s; e = +e; if (s < 0) s += n; if (e < 0) e += n; return arr.slice(Math.max(0, s), e + 1); };
  const flat = (rows, ws) => ws ? rows.flatMap(([m, s]) => [m, String(s)]) : rows.map(([m]) => m);
  const num = v => v === '+inf' ? Infinity : v === '-inf' ? -Infinity : +v;
  function exec(cmd) {
    total++;
    const [c, ...a] = cmd; const C = c.toUpperCase();
    switch (C) {
      case 'ECHO': return a[0];
      case 'GET': { const v = get(a[0], 's'); return v ? v.v : null; }
      case 'SET': {
        const nx = a.includes('NX'); if (nx && alive(a[0])) return null;
        kv.set(a[0], { t: 's', v: a[1] }); exp.delete(a[0]);
        const i = a.indexOf('EX'); if (i > 0) exp.set(a[0], Date.now() + a[i + 1] * 1000);
        return 'OK';
      }
      case 'DEL': { let n = 0; for (const k of a) if (alive(k)) { kv.delete(k); n++; } return n; }
      case 'EXPIRE': if (!alive(a[0])) return 0; exp.set(a[0], Date.now() + a[1] * 1000); return 1;
      case 'INCR': case 'INCRBY': case 'DECRBY': case 'INCRBYFLOAT': {
        const v = get(a[0], 's'); const cur = v ? +v.v : 0; const d = C === 'INCR' ? 1 : C === 'DECRBY' ? -a[1] : +a[1];
        const n = cur + d; kv.set(a[0], { t: 's', v: String(n) }); return C === 'INCRBYFLOAT' ? String(n) : n;
      }
      case 'MGET': return a.map(k => { const v = get(k, 's'); return v ? v.v : null; });
      case 'ZADD': {
        const m = zs(a[0]); let i = 1, nx = false, gt = false;
        while (['NX', 'GT', 'XX', 'LT'].includes(a[i])) { if (a[i] === 'NX') nx = true; if (a[i] === 'GT') gt = true; i++; }
        let added = 0;
        for (; i < a.length; i += 2) { const s = +a[i], mem = a[i + 1]; const has = m.has(mem); if (nx && has) continue; if (gt && has && s <= m.get(mem)) continue; if (!has) added++; m.set(mem, s); }
        return added;
      }
      case 'ZINCRBY': { const m = zs(a[0]); const n = (m.get(a[2]) || 0) + +a[1]; m.set(a[2], n); return String(n); }
      case 'ZSCORE': { const v = get(a[0], 'z'); return v && v.m.has(a[1]) ? String(v.m.get(a[1])) : null; }
      case 'ZCARD': { const v = get(a[0], 'z'); return v ? v.m.size : 0; }
      case 'ZREM': { const v = get(a[0], 'z'); if (!v) return 0; let n = 0; for (const m of a.slice(1)) if (v.m.delete(m)) n++; return n; }
      case 'ZREVRANK': { const rows = sortedZ(a[0], true); const i = rows.findIndex(r => r[0] === a[1]); return i < 0 ? null : i; }
      case 'ZRANGE': return flat(range(sortedZ(a[0], false), a[1], a[2]), a.includes('WITHSCORES'));
      case 'ZREVRANGE': return flat(range(sortedZ(a[0], true), a[1], a[2]), a.includes('WITHSCORES'));
      case 'ZRANGEBYSCORE': {
        let rows = sortedZ(a[0], false).filter(([, s]) => s >= num(a[1]) && s <= num(a[2]));
        const li = a.indexOf('LIMIT'); if (li > 0) rows = rows.slice(+a[li + 1], +a[li + 1] + +a[li + 2]);
        return flat(rows, a.includes('WITHSCORES'));
      }
      case 'HGETALL': { const v = get(a[0], 'h'); return v ? [...v.m.entries()].flat() : []; }
      case 'HGET': { const v = get(a[0], 'h'); return v && v.m.has(a[1]) ? v.m.get(a[1]) : null; }
      case 'HSET': case 'HSETNX': case 'HINCRBY': {
        let v = get(a[0], 'h'); if (!v) { v = { t: 'h', m: new Map() }; kv.set(a[0], v); }
        if (C === 'HSETNX') { if (v.m.has(a[1])) return 0; v.m.set(a[1], String(a[2])); return 1; }
        if (C === 'HINCRBY') { const n = (+v.m.get(a[1]) || 0) + +a[2]; v.m.set(a[1], String(n)); return n; }
        for (let i = 1; i < a.length; i += 2) v.m.set(a[i], String(a[i + 1])); return 1;
      }
      case 'LPUSH': case 'RPUSH': { let v = get(a[0], 'l'); if (!v) { v = { t: 'l', l: [] }; kv.set(a[0], v); } for (const x of a.slice(1)) C === 'LPUSH' ? v.l.unshift(x) : v.l.push(x); return v.l.length; }
      case 'LRANGE': { const v = get(a[0], 'l'); return v ? range(v.l, a[1], a[2]) : []; }
      case 'LTRIM': { const v = get(a[0], 'l'); if (v) v.l = range(v.l, a[1], a[2]); return 'OK'; }
      case 'LLEN': { const v = get(a[0], 'l'); return v ? v.l.length : 0; }
      case 'LREM': { const v = get(a[0], 'l'); if (!v) return 0; const i = v.l.indexOf(a[2]); if (i < 0) return 0; v.l.splice(i, 1); return 1; }
      case 'SADD': { let v = get(a[0], 'S'); if (!v) { v = { t: 'S', s: new Set() }; kv.set(a[0], v); } let n = 0; for (const x of a.slice(1)) if (!v.s.has(x)) { v.s.add(x); n++; } return n; }
      case 'SCARD': { const v = get(a[0], 'S'); return v ? v.s.size : 0; }
      case 'SREM': { const v = get(a[0], 'S'); if (!v) return 0; let n = 0; for (const x of a.slice(1)) if (v.s.delete(x)) n++; return n; }
      case 'EXISTS': return a.filter(k => alive(k)).length;
      case 'SMEMBERS': { const v = get(a[0], 'S'); return v ? [...v.s] : []; }
      case 'SISMEMBER': { const v = get(a[0], 'S'); return v && v.s.has(a[1]) ? 1 : 0; }
      default: throw new Error('ERR unknown command ' + C);
    }
  }
  const server = http.createServer((req, res) => {
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      if (req.headers.authorization !== 'Bearer test-token') { res.statusCode = 401; return res.end('{"error":"Unauthorized"}'); }
      const body = JSON.parse(b);
      const one = cmd => { try { return { result: exec(cmd) }; } catch (e) { return { error: e.message }; } };
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(req.url === '/pipeline' ? body.map(one) : one(body)));
    });
  });
  return { server, kv, get total() { return total; } };
}
module.exports = createMock;
