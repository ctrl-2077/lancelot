// Password hashing (scrypt) and credential rules.
'use strict';
const crypto = require('crypto');
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const NAME_RE = /^[A-Za-z0-9_\-]{3,16}$/;
const RESERVED = new Set(['admin', 'administrateur', 'moderateur', 'system', 'serveur', 'lancelot']);
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${salt.toString('base64')}$${hash.toString('base64')}`;
}
function verifyPassword(pw, stored) {
  try {
    const [algo, n, s, h] = stored.split('$'); if (algo !== 'scrypt') return false;
    const exp = Buffer.from(h, 'base64');
    const got = crypto.scryptSync(pw, Buffer.from(s, 'base64'), exp.length, { N: +n, r: SCRYPT.r, p: SCRYPT.p });
    return crypto.timingSafeEqual(exp, got);
  } catch (e) { return false; }
}
let dummy = null;
const dummyHash = () => dummy || (dummy = hashPassword(crypto.randomBytes(12).toString('hex')));
function validateCredentials(name, pw) {
  if (typeof name !== 'string' || !NAME_RE.test(name)) return 'Le pseudo doit faire 3 à 16 caractères (lettres, chiffres, _ ou -).';
  if (RESERVED.has(name.toLowerCase())) return 'Ce pseudo est réservé.';
  if (typeof pw !== 'string' || pw.length < 8 || pw.length > 128) return 'Le mot de passe doit faire 8 à 128 caractères.';
  return null;
}
const newToken = () => crypto.randomBytes(32).toString('base64url');
const tokenKey = t => crypto.createHash('sha256').update(String(t)).digest('hex');
module.exports = { hashPassword, verifyPassword, dummyHash, validateCredentials, newToken, tokenKey };
