/* DoCombo · código de build (solo letras y números).
   Bytes: versión, clase, nivel, opciones (jet + pergaminos), 6 características base,
   máscara de las 16 casillas ocupadas y los ids de objeto de esas casillas (varint),
   y un byte de control al final. Todo pasa a base 62 (0-9, A-Z, a-z). */
(function (root) {
const A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const VER = 1, NSLOT = 16, NBASE = 6, ROLLS = ['max', 'avg', 'min'];
const sum = b => b.reduce((h, x) => (h * 31 + x) & 255, 7);
function vput(o, n) { n = Math.max(0, Math.floor(+n || 0)); do { let x = n & 127; n = Math.floor(n / 128); if (n) x |= 128; o.push(x) } while (n) }
function vget(b, p) { let n = 0, m = 1, x; do { if (p.i >= b.length) throw new Error('corto'); x = b[p.i++]; n += (x & 127) * m; m *= 128 } while (x & 128 && m < 2 ** 35); return n }
function toB62(bytes) { let n = 0n; for (const x of bytes) n = n * 256n + BigInt(x); let s = ''; while (n > 0n) { s = A[Number(n % 62n)] + s; n /= 62n } return s || '0' }
function fromB62(s) { let n = 0n; for (const ch of s) { const d = A.indexOf(ch); if (d < 0) throw new Error('carácter'); n = n * 62n + BigInt(d) } const b = []; while (n > 0n) { b.unshift(Number(n & 255n)); n >>= 8n } return b }
/* b = {cls, lvl, roll:'max'|'avg'|'min', scr:bool, base:[6], eq:[16 ids o 0]} */
function encode(b) {
  const o = [VER]; vput(o, b.cls); vput(o, b.lvl);
  o.push(Math.max(0, ROLLS.indexOf(b.roll)) | (b.scr ? 4 : 0));
  for (let i = 0; i < NBASE; i++) vput(o, (b.base || [])[i]);
  const eq = b.eq || []; let mask = 0;
  for (let i = 0; i < NSLOT; i++) if (eq[i] > 0) mask |= 1 << i;
  o.push(mask & 255, mask >> 8);
  for (let i = 0; i < NSLOT; i++) if (eq[i] > 0) vput(o, eq[i]);
  o.push(sum(o));
  return toB62(o);
}
function decode(code) {
  const s = String(code || '').replace(/[^0-9A-Za-z]/g, '');
  if (!s) throw new Error('vacío');
  const b = fromB62(s);
  if (b.length < 4 || sum(b.slice(0, -1)) !== b[b.length - 1]) throw new Error('control');
  const p = { i: 0 }; if (b[p.i++] !== VER) throw new Error('versión');
  const r = { cls: vget(b, p), lvl: vget(b, p) };
  const f = b[p.i++]; r.roll = ROLLS[f & 3] || 'max'; r.scr = !!(f & 4);
  r.base = []; for (let i = 0; i < NBASE; i++) r.base.push(vget(b, p));
  const mask = b[p.i++] | (b[p.i++] << 8);
  r.eq = []; for (let i = 0; i < NSLOT; i++) r.eq.push(mask & (1 << i) ? vget(b, p) : 0);
  if (p.i !== b.length - 1) throw new Error('largo');
  return r;
}
const api = { encode, decode };
if (typeof module === 'object' && module.exports) module.exports = api; else root.DCBUILD = api;
})(this);
