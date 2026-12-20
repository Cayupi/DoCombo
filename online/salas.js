/* DoCombo · partidas online (DCP).
   Salas 1v1, 2v2 y 3v3 entre jugadores. Sin servidor propio: todo va por canales en tiempo real (Supabase Realtime).
   - Listado: cada anfitrión anuncia su sala con presence en el canal 'docombo-salas'. Si cierra la pestaña, la sala desaparece sola.
   - Sala: canal propio; el anfitrión manda (estado autoritativo) y los demás le piden cambios con 'req'.
     Una sala con clave usa un canal cuyo nombre lleva el hash de la clave: sin la clave no se encuentra.
   - reduce() es puro (se prueba en Node: tests/salas.test.js). net.local usa BroadcastChannel entre pestañas (?net=local) para probar sin red. */
(function (root) {
'use strict';
const MODES = [1, 2, 3], TEAMS = ['b', 'r'], COUNT_MS = 3000, TT = [30, 45, 60, 0]; // TT: segundos por turno (0 = sin límite)
const DIR = 'docombo-salas';

// ---------- lógica pura de la sala ----------
function create(o) {
  return { lid: o.lid, nm: String(o.nm || '').slice(0, 40), mode: MODES.includes(+o.mode) ? +o.mode : 1, lock: !!o.lock, host: o.host,
    tt: TT.includes(+o.tt) ? +o.tt : 30, st: 'lobby', pl: [{ id: o.host, nk: nick(o.nk), tm: 'b', rd: 0, cls: o.cls, dev: o.dev }], ban: [], seed: 0, t0: 0, v: 1 };
}
const nick = s => String(s || '').trim().slice(0, 20) || 'Jugador';
const inTeam = (S, tm) => S.pl.filter(p => p.tm === tm).length;
const full = S => S.pl.length >= 2 * S.mode;
function canStart(S) { return S.pl.length === 2 * S.mode && inTeam(S, 'b') === S.mode && S.pl.every(p => p.rd) }
function missing(S) { return Math.max(0, 2 * S.mode - S.pl.length) }
// aplica una petición; devuelve { S, out: [mensajes a enviar] }. now = reloj del anfitrión, rnd = semilla de la partida
function reduce(S0, from, q, now, rnd) {
  const S = JSON.parse(JSON.stringify(S0)), out = [], me = S.pl.find(p => p.id === from), deny = why => ({ S: S0, out: [{ ev: 'deny', to: from, why }] });
  switch (q.op) {
    case 'join':
      // la expulsión vale para ese jugador y para su navegador (dev), aunque recargue o abra otra pestaña
      if (S.ban.includes(from) || (q.dev && S.ban.includes('d:' + q.dev))) return deny('ban');
      if (me) { me.nk = nick(q.nk); if (q.cls != null && S.st !== 'play') me.cls = q.cls; if (q.dev) me.dev = q.dev; out.push({ ev: 'state' }); break } // al volver (recarga) recibe el estado aunque no cambie nada
      if (S.st === 'play') return deny('play');
      if (full(S)) return deny('full');
      S.pl.push({ id: from, dev: q.dev, nk: nick(q.nk), tm: inTeam(S, 'b') <= inTeam(S, 'r') && inTeam(S, 'b') < S.mode ? 'b' : 'r', rd: 0, cls: q.cls });
      break;
    case 'team':
      if (!me || S.st === 'play' || !TEAMS.includes(q.tm) || me.tm === q.tm) return { S: S0, out };
      if (inTeam(S, q.tm) >= S.mode) return deny('team');
      me.tm = q.tm; me.rd = 0; break;
    case 'ready': if (!me || S.st === 'play') return { S: S0, out }; me.rd = q.rd ? 1 : 0; break;
    case 'cls': if (!me || S.st === 'play') return { S: S0, out }; me.cls = q.cls; break;
    case 'leave':
      if (!me) return { S: S0, out };
      if (from === S.host) { out.push({ ev: 'close' }); S.st = 'closed'; return { S, out } }
      S.pl = S.pl.filter(p => p !== me); break;
    case 'kick': {
      if (from !== S.host || q.who === S.host || S.st === 'play') return { S: S0, out };
      if (!S.pl.some(p => p.id === q.who)) return { S: S0, out };
      const kd = S.pl.find(p => p.id === q.who).dev;
      S.pl = S.pl.filter(p => p.id !== q.who); if (!S.ban.includes(q.who)) S.ban.push(q.who); if (kd && !S.ban.includes('d:' + kd)) S.ban.push('d:' + kd);
      out.push({ ev: 'kick', to: q.who }); break;
    }
    case 'tick': break;
    default: return { S: S0, out };
  }
  // cuenta atrás: empieza cuando la sala está llena, equilibrada y todos dieron listo; se cancela si alguien deja de estarlo
  if (S.st === 'count' && !canStart(S)) { S.st = 'lobby'; S.t0 = 0 }
  else if (S.st === 'lobby' && canStart(S)) { S.st = 'count'; S.t0 = now + COUNT_MS; S.seed = (rnd >>> 0) || 1 }
  if (S.st === 'count' && now >= S.t0) S.st = 'play';
  if (JSON.stringify(S) !== JSON.stringify(S0)) { S.v = S0.v + 1; if (!out.some(m => m.ev === 'state')) out.push({ ev: 'state' }) }
  return { S, out };
}
// resumen público que se anuncia en el listado
const card = S => ({ lid: S.lid, nm: S.nm, mode: S.mode, lock: S.lock, tt: S.tt, n: S.pl.length, st: S.st === 'count' ? 'lobby' : S.st, hn: (S.pl.find(p => p.id === S.host) || {}).nk || '' });
// orden del listado: primero las que tienen sitio, luego llenas, luego en partida
function list(cards, mode) {
  const rk = c => c.st === 'play' ? 2 : c.n >= 2 * c.mode ? 1 : 0;
  return cards.filter(c => c && c.lid && MODES.includes(c.mode) && (!mode || c.mode === mode)).sort((a, b) => rk(a) - rk(b) || a.mode - b.mode || String(a.nm).localeCompare(b.nm));
}
async function chan(lid, lock, pw) {
  if (!lock) return 'docombo-sala-' + lid;
  const b = new TextEncoder().encode(lid + ':' + String(pw || ''));
  const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b)), x => x.toString(16).padStart(2, '0')).join('');
  return 'docombo-sala-' + lid + '-' + h.slice(0, 20);
}
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), x => x.toString(36).padStart(2, '0')).join('').slice(0, 10);

// ---------- transporte ----------
// interfaz común: open(name, key) → { on(ev, fn), send(ev, data), track(meta), presence(fn), ready: Promise, close() }
const SB_URL = 'https://apnzmwzjbmqlzimdtrkp.supabase.co', SB_KEY = 'sb_publishable_UE9JdYhCd_DsApBIevBI4w_4LQw5t9W';
const SB_LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm';
let sbP = null;
function supa() {
  if (!sbP) sbP = import(SB_LIB).then(m => m.createClient(SB_URL, SB_KEY, { auth: { persistSession: false }, realtime: { params: { eventsPerSecond: 20 } } }));
  return sbP;
}
const net = {
  supabase: {
    open(name, key) {
      const hs = {}, ps = []; let ch = null, meta = null, dead = false;
      const flat = st => { const o = {}; for (const k in st) { const m = st[k] && st[k][st[k].length - 1]; if (m) { const { presence_ref, ...r } = m; o[k] = r } } return o };
      const ready = supa().then(sb => new Promise((res, rej) => {
        if (dead) return res();
        // un canal con el mismo nombre que aún se está cerrando (salir y volver a entrar) impide suscribirse otra vez
        for (const o of sb.getChannels()) if (o.topic === 'realtime:' + name) sb.removeChannel(o);
        ch = sb.channel(name, { config: { broadcast: { self: false }, presence: { key } } });
        ch.on('broadcast', { event: 'm' }, ({ payload }) => { const f = hs[payload.ev]; if (f) for (const g of f) g(payload.d) });
        ch.on('presence', { event: 'sync' }, () => { const o = flat(ch.presenceState()); for (const f of ps) f(o) });
        ch.subscribe(s => { if (s === 'SUBSCRIBED') { if (meta) ch.track(meta); res() } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') rej(new Error(s)) });
      }));
      return {
        ready,
        on(ev, f) { (hs[ev] = hs[ev] || []).push(f) },
        presence(f) { ps.push(f) },
        send(ev, d) { if (ch) ch.send({ type: 'broadcast', event: 'm', payload: { ev, d } }) },
        track(m) { meta = m; if (ch) ch.track(m) },
        close() { dead = true; if (ch) supa().then(sb => sb.removeChannel(ch)) }
      };
    }
  },
  // BroadcastChannel entre pestañas del mismo navegador: sirve para probar sin red. Presence con latido cada 700 ms.
  local: {
    open(name, key) {
      const bc = new BroadcastChannel('dcp:' + name), hs = {}, ps = [], seen = {}; let meta = null;
      const emit = () => { const o = {}; for (const k in seen) o[k] = seen[k].m; if (meta) o[key] = meta; for (const f of ps) f(o) };
      bc.onmessage = e => { const x = e.data;
        if (x.t === 'm') { const f = hs[x.ev]; if (f) for (const g of f) g(x.d) }
        else if (x.t === 'p') { seen[x.k] = { m: x.m, at: Date.now() }; emit() }
        else if (x.t === 'q') { delete seen[x.k]; emit() }
        else if (x.t === 'hi' && meta) bc.postMessage({ t: 'p', k: key, m: meta }) };
      const beat = setInterval(() => { if (meta) bc.postMessage({ t: 'p', k: key, m: meta }); let ch = false; for (const k in seen) if (Date.now() - seen[k].at > 2500) { delete seen[k]; ch = true } if (ch) emit() }, 700);
      bc.postMessage({ t: 'hi' });
      return {
        ready: Promise.resolve(),
        on(ev, f) { (hs[ev] = hs[ev] || []).push(f) },
        presence(f) { ps.push(f); setTimeout(emit, 0) },
        send(ev, d) { bc.postMessage({ t: 'm', ev, d }) },
        track(m) { meta = m; bc.postMessage({ t: 'p', k: key, m }); emit() },
        close() { clearInterval(beat); if (meta) bc.postMessage({ t: 'q', k: key }); bc.close() }
      };
    }
  }
};

root.DCP = { MODES, COUNT_MS, TT, DIR, create, reduce, canStart, missing, card, list, chan, uid, nick, inTeam, net };
if (typeof module !== 'undefined') module.exports = root.DCP;
})(typeof window !== 'undefined' ? window : globalThis);
