/* DoCombo · combate multijugador (DCX). Solo para las partidas online: varios personajes por equipo y turnos por iniciativa.
   No duplica reglas: usa el motor de combate.js (DCC) tal cual, que siempre juega «desde un lado» (tú = 'h', tus
   invocaciones 'iN', los enemigos 'f…'). Aquí se guarda el combate en forma neutral (C) con ids fijos:
     héroe del puesto m = 'Pm' · su invocación iN = 'PmiN'
   y se proyecta al lado del puesto k cuando hace falta:
     propio 'Pk' ↔ 'h' · 'PkiN' ↔ 'iN' · aliado X ↔ 'iX' (en S.inv, pl:1: no juega ni lo controlas) · enemigo X ↔ 'fX' (en S.foes)
   Cada acción: proyectar al jugador activo → DCC.apply → volver a la forma neutral. El mismo orden de acciones con la
   misma semilla da el mismo combate en todos los navegadores (las acciones son lo único que viaja por la red).
   Supuestos (M1–M4, a confirmar en el juego):
   M1 Orden de turnos: se alternan los equipos; empieza el equipo del personaje con más iniciativa y dentro de cada equipo
      juegan de más a menos iniciativa. Iniciativa = fuerza + inteligencia + suerte + agilidad (positivas) + bonus de iniciativa.
   M2 Las duraciones (buffs, escudos, glifos, recargas, estados y buffs disparables del portador) bajan justo antes del
      turno de su dueño (en el simulador, al final de la ronda): un efecto de 1 turno dura hasta tu turno siguiente.
   M3 Los buffs de un jugador (también los «−resistencias a los enemigos») solo cuentan durante su turno, como en el
      simulador; los escudos sí protegen en el turno rival (absorben el daño antes que la vida).
   Colocación: antes del turno 1 cada jugador elige una casilla de inicio de su equipo ({t:'place',x,y}) y da listo
      ({t:'ready',rd}); con todos listos, o con {t:'go'}, empieza el combate.
   M4 Al morir un personaje mueren sus invocaciones; gana el equipo que deja sin personajes vivos al otro. */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const M = factory(isNode ? require('./combate.js') : root.DCC);
  if (isNode) module.exports = M; else root.DCX = M;
})(typeof self !== 'undefined' ? self : this, function (DCC) {
  'use strict';
  const X = DCC._, clone = DCC.clone;
  const IDK = new Set(['to', 'on', 'src', 'by', 'follow', 'a', 'b', 'owner', 'who', 'with', 'act', 'id', 'via', 'from']);
  const NEUTRAL_D0 = { rp: [0, 0, 0, 0, 0], rf: [0, 0, 0, 0, 0], rc: 0, rm: 0, pj: false, hp: 0, sh: 0, er: 10, ren: 0, eh: 0 };
  // lo que es de cada jugador y no de la escena (se guarda en su puesto mientras no juega)
  const SEAT = ['pa', 'pm', 'act', 'heroPos', 'buffs', 'shs', 'cd', 'used', 'usedT', 'lock', 'rf', 'dT', 'tot', 'turns', 'nInv', 'portals', 'nPortal', 'walls', 'wallHit', 'marks', 'pmUsed'];
  const GLOBAL = ['apm', 'tb', 'nTb', 'dly', 'pend'];

  // --- ids ---
  const idTo = (C, k) => id => {
    if (typeof id !== 'string' || id[0] !== 'P') return id;
    const m = +id[1], own = m === k;
    if (own) return id.length === 2 ? 'h' : id.slice(2);
    return (C.P[m - 1].tm === C.P[k - 1].tm ? 'i' : 'f') + id;
  };
  const idFrom = (C, k) => id => {
    if (typeof id !== 'string') return id;
    if (id === 'h') return 'P' + k;
    if ((id[0] === 'i' || id[0] === 'f') && id[1] === 'P') return id.slice(1);
    if (id[0] === 'i' && /^i\d/.test(id)) return 'P' + k + id;
    return id;
  };
  // reescribe los ids de un objeto (en los campos que llevan ids y en las claves compuestas de wallHit)
  function remap(o, f) {
    if (Array.isArray(o)) return o.map(x => (x && typeof x === 'object' ? remap(x, f) : x));
    if (!o || typeof o !== 'object') return o;
    const r = {};
    for (const k in o) {
      const v = o[k];
      if (k === 'e' || k === 'trig' || k === 'codes' || k === 'b' && v && typeof v === 'object') r[k] = v;
      else if (IDK.has(k) && typeof v === 'string') r[k] = f(v);
      else if (v && typeof v === 'object') r[k] = remap(v, f);
      else r[k] = v;
    }
    return r;
  }
  const remapKeys = (o, f) => { const r = {}; for (const k in o || {}) r[k.split('|').map(f).join('|')] = o[k]; return r };

  // --- creación ---
  // ps: [{tm:'b'|'r', nk, cls, sex, x, y, ini, cfg}] · cfg = la del simulador (L, hero, d0 propio, tackle…); G y data comunes
  function create(ps, o) {
    const Es = [], P = [];
    ps.forEach((p, j) => {
      const k = j + 1, h = p.cfg.hero;
      const { E, S } = DCC.create({ ...p.cfg, G: o.G, data: o.data, seed: 1, foes: [], hp0: 1, hero: { ...h, x: p.x, y: p.y } });
      E.tackle = 0; Es.push(E);
      const st = {}; for (const key of SEAT) st[key] = clone(S[key] ?? null);
      P.push({ k, tm: p.tm, nk: p.nk, cls: p.cls, sex: p.sex, pid: p.pid, ini: p.ini || 0, tk: p.cfg.tackle || 0, d0: { ...NEUTRAL_D0, ...(p.cfg.d0 || {}) },
        fb: { ...E.hb }, hero: { ...S.hero, eh: 0, dmg: 0, dead: 0 }, st, inv: [] });
    });
    const C = { v: 1, prep: o.starts ? { rd: {} } : null, starts: o.starts || null, round: 1, cur: 0, ord: order(P), P, rng: { s: (o.seed >>> 0) || 1, n: 0 }, seed: (o.seed >>> 0) || 1, win: null, apm: [], tb: [], nTb: 0, dly: [], pend: [], n: 0, nb: 0 };
    const ev = []; if (!C.prep) begin(C, Es, ev);
    return { C, Es, ev };
  }
  // M1: equipos alternos, empieza el equipo del más rápido; dentro de cada equipo de más a menos iniciativa
  function order(P) {
    const by = tm => P.filter(p => p.tm === tm).sort((a, b) => b.ini - a.ini || a.k - b.k);
    const B = by('b'), R = by('r'), first = (B[0] ? B[0].ini : -1) >= (R[0] ? R[0].ini : -1) ? [B, R] : [R, B], out = [];
    for (let i = 0; i < Math.max(B.length, R.length); i++) for (const T of first) if (T[i]) out.push(T[i].k);
    return out;
  }
  const active = C => C.ord[C.cur];
  const alive = (C, k) => C.P[k - 1].hero.hp > 0;

  // --- proyección al lado del puesto k ---
  function view(C, Es, k) {
    const me = C.P[k - 1], to = idTo(C, k), S = { v: 1, turn: C.round, rng: { ...C.rng }, seed: C.seed, d0: NEUTRAL_D0, pr: 0, foes: [], inv: [] };
    for (const key of SEAT) S[key] = clone(me.st[key]);
    S.act = S.act ? to(S.act) : null;
    S.hero = { ...clone(me.hero), id: 'h' };
    S.marks = remap(S.marks || [], to); S.walls = remap(S.walls || [], to); S.wallHit = remapKeys(S.wallHit, to);
    for (const key of GLOBAL) S[key] = typeof C[key] === 'object' ? remap(clone(C[key]), to) : C[key];
    let fi = 0;
    for (const p of C.P) {
      const ally = p.tm === me.tm, inv = p.inv.map(q => ({ ...clone(q), id: to('P' + p.k + q.id), owner: q.owner ? to('P' + p.k) : q.owner }));
      if (p === me) { S.inv.push(...inv); continue }
      if (ally) {
        const h = p.hero;
        S.inv.push({ ...clone(h), id: to('P' + p.k), pl: 1, hero: 1, fixed: 1, n: p.nk, cls: p.cls, sex: p.sex, d0: p.d0, tk: p.tk, sa: { ...h.a0, hp: h.hpMax, ap: p.fb.pa, pm: p.fb.pm } });
        for (const q of inv) { q.pl = 1; S.inv.push(q) }
      } else {
        const h = p.hero, sh = (p.st.shs || []).reduce((s, q) => s + q.v, 0);
        S.foes.push({ ...clone(h), id: to('P' + p.k), i: ++fi, hp0: h.hpMax, sh, d0: p.d0, fb: p.fb, tk: p.tk, n: p.nk, cls: p.cls, sex: p.sex, hero: 1, sa: { ...h.a0, hp: h.hpMax, ap: p.fb.pa, pm: p.fb.pm } });
        for (const q of inv) S.foes.push({ ...q, i: ++fi, hp0: (q.sa && q.sa.hp) || q.hp, sh: 0, eh: q.eh || 0, dmg: q.dmg || 0, d0: invD0(q), fb: { pa: (q.sa && q.sa.ap) || 0, pm: (q.sa && q.sa.pm) || 0, rpa: 0, rpm: 0, epa: 0, epm: 0 }, tk: 0 });
      }
    }
    return S;
  }
  const invD0 = q => ({ ...NEUTRAL_D0, rp: (q.sa && q.sa.rp) || [0, 0, 0, 0, 0], rf: (q.sa && q.sa.rf) || [0, 0, 0, 0, 0] });
  // vuelve a la forma neutral lo que cambió en S (proyección del puesto k)
  function back(C, S, k) {
    const me = C.P[k - 1], f = idFrom(C, k);
    for (const key of SEAT) me.st[key] = S[key];
    me.st.act = S.act ? f(S.act) : null;
    me.st.marks = remap(S.marks || [], f); me.st.walls = remap(S.walls || [], f); me.st.wallHit = remapKeys(S.wallHit, f);
    const { id, ...h } = S.hero; me.hero = { ...me.hero, ...h };
    for (const key of GLOBAL) C[key] = typeof S[key] === 'object' ? remap(S[key], f) : S[key];
    C.rng = { ...S.rng };
    const put = (q, foe) => {
      const cid = f(q.id), m = +cid[1], p = C.P[m - 1], loc = cid.slice(2);
      if (!loc) { // un héroe
        const H = p.hero;
        for (const key of ['x', 'y', 'hp', 'st', 'sto', 'prev', 'eh', 'dmg']) if (key in q) H[key] = q[key];
        if (foe) { const sh0 = (p.st.shs || []).reduce((s, x) => s + x.v, 0); let lost = sh0 - (q.sh || 0); for (const x of p.st.shs || []) { const t = Math.min(x.v, lost); x.v -= t; lost -= t } p.st.shs = (p.st.shs || []).filter(x => x.v > 0) }
        return;
      }
      const { pl, i, hp0, sh, d0, fb, tk, ...r } = q; r.id = loc; r.owner = r.owner ? 'h' : r.owner;
      const j = p.inv.findIndex(x => x.id === loc); if (j >= 0) p.inv[j] = r; else p.inv.push(r);
    };
    for (const q of S.inv) put(q, false);
    for (const q of S.foes) put(q, true);
  }
  const evTo = (ev, C, k) => remap(ev, idTo(C, k));
  const evFrom = (ev, C, k) => remap(ev, idFrom(C, k));

  // --- acciones ---
  // a = {t:'move'|'cast'|'end', …} del jugador del puesto k. Devuelve eventos con ids neutrales.
  function act(C, Es, k, a, R) {
    if (C.win) return { ok: false, why: 'fin', ev: [] };
    if (C.prep) return prep(C, Es, k, a);
    if (k !== active(C)) return { ok: false, why: 'turno', ev: [] };
    if (a.t === 'end') { const ev = []; end(C, Es, ev); C.n++; return { ok: true, ev } }
    const S = view(C, Es, k), r = DCC.apply(Es[k - 1], S, a, R);
    if (!r.ok) return r;
    back(C, S, k); const ev = evFrom(r.ev, C, k); deathsAll(C, ev); C.n++;
    return { ...r, ev };
  }
  // fase de colocación: cada jugador elige una casilla libre de inicio de su equipo y da listo; con todos listos
  // (o con {t:'go'}, que manda el anfitrión al acabarse el tiempo) empieza el turno del primero
  function prep(C, Es, k, a) {
    const p = C.P[k - 1], ev = [];
    if (a.t === 'place') {
      if (!C.starts[p.tm].some(([x, y]) => x === a.x && y === a.y)) return { ok: false, why: 'casilla', ev };
      const o = C.P.find(q => q !== p && q.hero.x === a.x && q.hero.y === a.y);
      if (o && o.tm !== p.tm) return { ok: false, why: 'ocupada', ev };
      if (o) { o.hero.x = p.hero.x; o.hero.y = p.hero.y; ev.push({ k: 'tp', who: 'P' + o.k, x: o.hero.x, y: o.hero.y, swap: 1 }) } // con un aliado se cambia el sitio
      p.hero.x = a.x; p.hero.y = a.y; ev.push({ k: 'tp', who: 'P' + k, x: a.x, y: a.y });
    } else if (a.t === 'ready') { C.prep.rd[k] = a.rd ? 1 : 0; ev.push({ k: 'ready', who: 'P' + k, on: C.prep.rd[k] }) }
    else if (a.t !== 'go') return { ok: false, why: 'colocacion', ev };
    C.n++;
    if (a.t === 'go' || C.P.every(q => C.prep.rd[q.k])) { C.prep = null; ev.push({ k: 'fight' }); begin(C, Es, ev) }
    return { ok: true, ev };
  }
  // héroes muertos (y sus invocaciones, M4) y fin del combate
  function deathsAll(C, ev) {
    for (const p of C.P) if (p.hero.hp <= 0 && !p.hero.dead) {
      p.hero.dead = 1; if (!ev.some(e => e.k === 'dead' && e.to === 'P' + p.k)) ev.push({ k: 'dead', to: 'P' + p.k, hero: 1 });
      for (const q of p.inv) if (q.hp > 0) { q.hp = 0; q.dead = 1; ev.push({ k: 'dead', to: 'P' + p.k + q.id }) }
    }
    for (const tm of ['b', 'r']) if (!C.win && !C.P.some(p => p.tm === tm && p.hero.hp > 0)) { C.win = tm === 'b' ? 'r' : 'b'; ev.push({ k: 'win', tm: C.win }) }
  }
  const R0 = S => DCC.seeded(S);
  // fin del turno del jugador activo (o de la invocación que controla); luego empieza el siguiente vivo
  function end(C, Es, ev) {
    const k = active(C), E = Es[k - 1], S = view(C, Es, k), R = R0(S), e = [], c0 = X.tctx(E, S, R, e);
    if (!S.act) { X.emit(S, S.hero, ['TE']); X.flush(c0); X.deaths(S, e) }
    const live = S.inv.filter(q => X.plays(E, q)), nx = S.act ? live.findIndex(q => q.id === S.act) + 1 : 0;
    if (nx < live.length && S.hero.hp > 0) { X.ctl(E, S, live[nx], e); back(C, S, k); ev.push(...evFrom(e, C, k)); return }
    if (S.act) { S.act = null; S.heroPos = null }
    delete S.hero.st[X.TURN_ST];
    for (const q of S.inv) if (q.hp > 0 && !q.bomb && !q.pl && (!E.ctl || q.fixed)) { e.push({ k: 'turn', who: q.id }); X.invAI(E, S, q, R, e); X.deaths(S, e) }
    X.flush(c0); X.deaths(S, e);
    back(C, S, k); ev.push(...evFrom(e, C, k)); deathsAll(C, ev);
    if (C.win) return;
    // siguiente jugador vivo
    for (let g = 0; g < C.ord.length; g++) { C.cur++; if (C.cur >= C.ord.length) { C.cur = 0; C.round++ } if (alive(C, active(C))) break }
    begin(C, Es, ev);
  }
  // inicio del turno del jugador activo: PA/PM, efectos con retardo suyos, TB, glifos aura y muros, bombas, glifos enemigos
  function begin(C, Es, ev) {
    const k = active(C), E = Es[k - 1], S = view(C, Es, k), R = R0(S), e = [], c0 = X.tctx(E, S, R, e);
    S.turn = C.round; S.pa = DCC.apStat(E, S, S.hero, 'pa'); S.pm = DCC.apStat(E, S, S.hero, 'pm'); S.used = {}; S.usedT = {}; S.pmUsed = 0; S.dT = 0;
    // M2: bajan las duraciones de lo que es de este jugador (como en el simulador, justo antes de su turno)
    if (C.nb++) {
    S.marks = S.marks.filter(mk => mk.left < 0 || --mk.left > 0); S.shs = S.shs.filter(q => --q.left > 0);
    for (const p of S.portals) if (p.off > 0) p.off--;
    S.buffs = S.buffs.filter(f => f.left < 0 || --f.left > 0);
    for (const kk in S.cd) if (S.cd[kk] > 0) S.cd[kk]--;
    const mine = q => q.id === 'h' || (q.id[0] === 'i' && !q.pl);
    S.apm = (S.apm || []).filter(m => !mine({ id: m.to, pl: (S.inv.find(q => q.id === m.to) || {}).pl }) || m.left < 0 || --m.left > 0);
    for (const q of [S.hero, ...S.inv.filter(q => !q.pl)]) for (const kk of Object.keys(X.stOf(q))) { const l = q.st[kk]; if (l > 0) { if (l <= 1) X.delSt(S, q, +kk, e); else q.st[kk] = l - 1 } }
    X.flush(c0); X.deaths(S, e);
    S.tb = S.tb.filter(t => !(t.on === 'h' || (t.on[0] === 'i' && !(S.inv.find(q => q.id === t.on) || {}).pl)) || t.left < 0 || --t.left > 0);
    }
    S.hero.st[X.TURN_ST] = -1;
    e.push({ k: 'turn', who: 'h', n: C.round });
    const own = d => d.src === 'h' || (d.src[0] === 'i' && !(S.inv.find(q => q.id === d.src) || {}).pl), rest = S.dly.filter(d => !own(d));
    S.dly = S.dly.filter(own); X.delayed(E, S, R, e); S.dly.push(...rest); X.flush(c0);
    X.emit(S, S.hero, ['TB']); X.flush(c0);
    X.startTurn(E, S, R, S.hero, e);
    X.bombTurn(E, S, R, e);
    X.deaths(S, e); X.flush(c0); X.deaths(S, e);
    back(C, S, k); ev.push(...evFrom(e, C, k)); deathsAll(C, ev);
    // glifos de los rivales donde empieza su turno
    for (const p of C.P) if (p.tm !== C.P[k - 1].tm && (p.st.marks || []).some(mk => mk.k === 'glifo')) {
      const h = C.P[k - 1].hero; if (h.hp <= 0) break;
      const S2 = view(C, Es, p.k), f = S2.foes.find(q => q.id === idTo(C, p.k)('P' + k)), e2 = [];
      for (const mk of S2.marks) if (mk.k === 'glifo' && f && f.hp > 0 && mk.cells.some(([x, y]) => x === f.x && y === f.y)) X.trigger(Es[p.k - 1], S2, mk, f, R0(S2), e2);
      X.deaths(S2, e2); back(C, S2, p.k); ev.push(...evFrom(e2, C, p.k)); deathsAll(C, ev);
    }
  }
  // turno de quién: puesto activo, ronda y el orden con nombres (para la fila de turnos)
  const info = C => ({ prep: !!C.prep, rd: C.prep ? C.prep.rd : {}, k: active(C), round: C.round, win: C.win, ord: C.ord.map(k => { const p = C.P[k - 1]; return { k, tm: p.tm, nk: p.nk, cls: p.cls, hp: p.hero.hp, hpMax: p.hero.hpMax, dead: p.hero.hp <= 0 } }) });

  return { create, order, view, back, act, end, info, active, evTo, evFrom, idTo, idFrom };
});
