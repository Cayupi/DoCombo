/* DoCombo · motor de combate (lógica pura, sin DOM). Usa la geometría de motor.js (DCM) y las fórmulas de reglas.js (DCR).
   - Todo el estado vive en un objeto S serializable (JSON / structuredClone): se puede clonar para previsualizar y guardar.
   - Lo fijo (mapa, hechizos, datos de invocaciones, opciones) va aparte en E y no se clona.
   - Las acciones ({t:'move',x,y} · {t:'cast',i,x,y} · {t:'end'}) devuelven eventos ({k:'dmg',…}); el render solo pinta eventos.
   - El azar sale de un generador con semilla guardado en S (la misma semilla y las mismas acciones dan el mismo combate).
     También admite tiradas forzadas (mínimo / medio / máximo, crítico sí o no) para previsualizar y calcular la esperanza.
   - Cada efecto se resuelve con un manejador por actionId (HANDLERS). */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const M = factory(isNode ? require('./motor.js') : root.DCM, isNode ? require('./reglas.js') : root.DCR);
  if (isNode) module.exports = M; else root.DCC = M;
})(typeof self !== 'undefined' ? self : this, function (DCM, DCR) {
  'use strict';
  const { DMG, STEAL, PHP, BEST, MARK, SUMM, SHL, pBase, hit, buffsOf, hasB, applyB, dmgG, invStats, condOk, isDmg } = DCR;
  const VERSION = 1;
  const md = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
  const cl = a => ({ ...a, el: a.el ? [...a.el] : undefined, rp: a.rp ? [...a.rp] : undefined, rf: a.rf ? [...a.rf] : undefined });
  const clone = S => (typeof structuredClone === 'function' ? structuredClone(S) : JSON.parse(JSON.stringify(S)));

  // --- azar ---
  // mulberry32: el estado (un entero) vive en S.rng, así que clonar S clona también la secuencia.
  function seeded(S) {
    const next = () => { let t = (S.rng.s = (S.rng.s + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); S.rng.n++; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
    return { int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), chance: p => next() < p, forced: false };
  }
  // tirada forzada: roll 'min' | 'avg' | 'max' (el medio se redondea hacia abajo), crit true/false
  function forced(o) {
    const r = o.roll || 'avg';
    return { int: (lo, hi) => (r === 'min' ? lo : r === 'max' ? hi : Math.floor((lo + hi) / 2)), chance: () => !!o.crit, forced: true };
  }

  // --- datos de invocaciones y glifos (extra.json) ---
  const subG = (data, id, gr) => { const s = data.sp[id]; if (!s || !s.grades.length) return null; return s.grades[Math.min(Math.max(1, gr || 1), s.grades.length) - 1] };
  function invSpells(data, m, lvl) {
    const L = [];
    (m.sp || []).forEach((id, j) => {
      const s = data.sp[id]; if (!s) return; let gr = 1;
      for (const t of String((m.sg || [])[j] || '').split(';')) { const [g2, l2] = t.split(','); if (l2 && l2 !== 'null' && +l2 <= lvl) gr = +g2 || 1 }
      const g = s.grades[Math.min(gr, s.grades.length) - 1]; if (g) L.push({ s, g });
    });
    return L;
  }
  const actsOn = g => g.e.some(e => !e[7] && (isDmg(e[0]) || [4, 5, 6].includes(e[0]) || e[0] === 950 || e[0] in MARK || SUMM.has(e[0])));
  function invL(E, q) {
    return invSpells(E.data, E.data.inv[q.mid], E.lvl).map(o => { const g = o.g; if (!g.ap) return null; return { s: o.s, g, b: buffsOf(g), sum: 1, self: !actsOn(g) || g.r[1] === 0 } }).filter(Boolean);
  }

  // --- creación ---
  // cfg = {G, L, data:{sp,inv}, lvl, seed, hero:{a0,hp,pa,pm,po,pd,esc,x,y}, foes:[{x,y}], hp0, d0, pr, pairOf, maxInv, ctl, tackle, cd:{sid:turnos}}
  function create(cfg) {
    const E = { G: cfg.G, L: cfg.L, data: cfg.data || { sp: {}, inv: {} }, lvl: cfg.lvl || 200, pairOf: cfg.pairOf || {}, maxInv: cfg.maxInv || 1, ctl: cfg.ctl !== false, tackle: cfg.tackle || 0, states: cfg.states || [], pa: cfg.hero.pa, pm: cfg.hero.pm };
    const h = cfg.hero, d0 = cfg.d0;
    const S = {
      v: VERSION, turn: 1, rng: { s: (cfg.seed >>> 0) || 1, n: 0 }, seed: (cfg.seed >>> 0) || 1,
      hero: { id: 'h', x: h.x, y: h.y, hp: h.hp, hpMax: h.hp, a0: h.a0, po: h.po || 0, esc: h.esc || 0 },
      pa: h.pa, pm: h.pm, act: null, heroPos: null, cur: null,
      foes: cfg.foes.map((p, k) => ({ id: 'f' + (k + 1), i: k + 1, x: p.x, y: p.y, hp: cfg.hp0, hp0: cfg.hp0, sh: d0.sh || 0, eh: 0, dmg: 0, st: {}, dead: 0 })),
      d0, pr: cfg.pr || 0, inv: [], nInv: 0, shs: [], buffs: [], marks: [], cd: { ...(cfg.cd || {}) }, used: {}, usedT: {}, lock: [], rf: 0, dT: 0, tot: 0, turns: [],
    };
    return { E, S };
  }

  // --- consultas ---
  const me = S => (S.act ? S.inv.find(q => q.id === S.act) : S.hero);
  const spells = (E, S) => (S.act ? invL(E, S.inv.find(q => q.id === S.act)) : E.L);
  const ent = S => (x, y) => (S.heroPos ? S.heroPos.x === x && S.heroPos.y === y : false) || (S.hero.x === x && S.hero.y === y) || S.inv.some(q => q.hp > 0 && q.x === x && q.y === y) || S.foes.some(f => f.hp > 0 && f.x === x && f.y === y);
  const libre = S => { const o = ent(S); return (x, y) => !o(x, y) };
  const foeAt = (S, x, y) => S.foes.find(f => f.hp > 0 && f.x === x && f.y === y);
  const po = S => (S.act ? 0 : S.hero.po);
  function stats(S, melee) {
    const w = me(S), a = cl(S.act ? w.sa : S.hero.a0), d = cl(S.d0), a2 = cl(a);
    for (const f of S.buffs) applyB(S.act ? a2 : a, d, f.b, melee);
    return { a, d };
  }
  const boostOf = (S, sid) => { let x = 0; for (const f of S.buffs) for (const [sp, v] of f.b.boost) if (sp === sid) x += v; return x };
  const limit = o => Math.min(o.g.mpt || 99, o.g.int > 0 ? 1 : 99, o.wpn ? 1 : 99);
  const shieldTot = S => S.shs.reduce((s, q) => s + q.v, 0);
  // motivo por el que no se puede usar el hechizo ahora ('' si se puede)
  function why(E, S, o) {
    if (!o || o.sep) return 'sep';
    if (S.lock.includes(o.s.id)) return 'variante';
    if (S.cd[o.s.id] > 0) return 'recarga';
    if ((S.used[o.s.id] || 0) >= limit(o)) return 'usos';
    if (o.g.ap > S.pa) return 'pa';
    if (o.g.e.some(e => SUMM.has(e[0]) && E.data.inv[e[1]] && E.data.inv[e[1]].slot) && S.inv.filter(q => q.hp > 0 && q.slot).length >= E.maxInv) return 'invocaciones';
    return '';
  }
  // motivo por el que no se puede lanzar sobre (x,y): alcance, línea, visión, casilla, ocupada, objetivo
  function whyAt(E, S, o, x, y) {
    if (o.self) return '';
    const w = DCM.why(E.G, me(S), { x, y }, o.g, po(S), ent(S), ent(S));
    if (w) return w;
    const f = foeAt(S, x, y);
    if (f && o.g.mptg && (S.usedT[o.s.id + '|' + f.i] || 0) >= o.g.mptg) return 'objetivo';
    return '';
  }

  // --- placaje ---
  // Al salir de una casilla pegada a enemigos que placan: PM y PA restantes = mín(p, ⌊p × (huida + 2) / (2 × (placaje + 2))⌋),
  // con el placaje sumado de los enemigos adyacentes (S16). Los muñecos placan con E.tackle.
  function tackleAt(E, S, x, y) {
    if (!(E.tackle > 0) || S.act) return 0;
    let t = 0; for (const f of S.foes) if (f.hp > 0 && md(f, { x, y }) === 1) t += E.tackle; return t;
  }
  const afterTackle = (p, esc, tk) => (tk > 0 ? Math.min(p, Math.floor(p * (esc + 2) / (2 * (tk + 2)))) : p);
  // casillas alcanzables: búsqueda por capas (rutas más cortas) que conserva la ruta con más PM y luego más PA
  function reach(E, S) {
    const w = me(S), lib = libre(S), esc = S.act ? 0 : S.hero.esc;
    const key = (x, y) => x + ',' + y, out = new Map();
    let fr = [{ x: w.x, y: w.y, pm: S.pm, pa: S.pa, d: 0, prev: null }];
    const seen = new Set([key(w.x, w.y)]);
    while (fr.length) {
      const nx = new Map();
      for (const c of fr) {
        const tk = tackleAt(E, S, c.x, c.y), pm = afterTackle(c.pm, esc, tk) - 1, pa = afterTackle(c.pa, esc, tk);
        if (pm < 0) continue;
        for (const [ux, uy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
          const x = c.x + ux, y = c.y + uy, k = key(x, y);
          if (seen.has(k) || !E.G.walk(x, y) || !lib(x, y)) continue;
          const b = nx.get(k);
          if (!b || pm > b.pm || (pm === b.pm && pa > b.pa)) nx.set(k, { x, y, pm, pa, d: c.d + 1, prev: c });
        }
      }
      for (const [k, c] of nx) { seen.add(k); out.set(k, c) }
      fr = [...nx.values()];
    }
    return out;
  }
  function pathTo(E, S, x, y) {
    const c = reach(E, S).get(x + ',' + y); if (!c) return null;
    const p = []; for (let q = c; q.prev; q = q.prev) p.push({ x: q.x, y: q.y, pm: q.pm, pa: q.pa });
    return p.reverse();
  }

  // --- daño ---
  function damageFoe(S, f, x, why, ev, el, crit) {
    if (x <= 0) return;
    const ab = Math.min(f.sh || 0, x), r = x - ab;
    f.sh = (f.sh || 0) - ab; f.dmg += x; f.hp = Math.max(0, f.hp - r); S.dT += x; S.tot += x;
    const er = stats(S, true).d.er || 0; f.eh = (f.eh || 0) + Math.floor(r * er / 100);
    ev.push({ k: 'dmg', to: f.id, v: x, el, src: why || 'hit', crit: !!crit });
    // reenvío: solo golpes directos (no glifos, trampas ni invocaciones); como mucho la mitad del golpe
    if (!why && S.d0.ren > 0) { const back = Math.min(S.d0.ren, Math.floor(x / 2)); if (back > 0) { S.rf += back; hurtMe(S, back); ev.push({ k: 'ren', to: me(S).id, v: back }) } }
  }
  function hurtMe(S, x) {
    if (S.act) { const q = me(S); q.hp = Math.max(0, q.hp - x); return }
    for (const q of S.shs) { const t = Math.min(q.v, x); q.v -= t; x -= t }
    S.shs = S.shs.filter(q => q.v > 0); S.hero.hp = Math.max(0, S.hero.hp - x);
  }
  // un golpe: devuelve [elemento, daño]
  // pre: tirada ya hecha (un efecto de zona tira una sola vez para todas sus cibles, como en el juego)
  function roll(R, eid, lo, hi, a, d, crit, melee, g, bo, zd, pre) {
    const h = Math.max(lo, hi || lo), r = (pre ?? R.int(lo, h)) + (eid in PHP ? 0 : bo);
    if (eid === BEST) { let el = 0, x = -1; for (let e = 0; e < 5; e++) { const t = hit(r, e, a, d, crit, melee, g.zs, g.zm, zd, false, g.wpn); if (t > x) { x = t; el = e } } return [el, x] }
    const el = DMG[eid] ?? STEAL[eid] ?? PHP[eid] ?? 0;
    return [el, hit(r, el, a, d, crit, melee, g.zs, g.zm, zd, pBase(eid, a, d), g.wpn)];
  }

  // --- manejadores por actionId ---
  // cada uno recibe el contexto del lanzamiento (c) y el efecto [actionId, min, max, valor, duración, máscara, zona, retardo]
  const HANDLERS = {};
  const on = (ids, f) => { for (const id of ids) HANDLERS[id] = f };
  const inZone = (c, zs) => DCM.zone(zs, c.x, c.y, c.from.x, c.from.y, c.E.G);
  function targets(c, e) {
    const m = e[5].split(','), cells = inZone(c, e[6] || 'P1'), out = [];
    if (!m.includes('A')) return out;
    for (const f of c.S.foes) { if (f.hp <= 0 || !condOk(m, new Set(Object.keys(c.st0[f.id]).map(Number)))) continue; const z = cells.find(([x, y]) => x === f.x && y === f.y); if (z) out.push([f, z[2]]) }
    return byOrder(c.from, out);
  }
  // orden del juego en las zonas: primero la cible más cercana al lanzador y, a igual distancia, en el sentido de las agujas del reloj
  const ang = (o, f) => { const a = Math.atan2(f.x - o.x, -(f.y - o.y)); return a < 0 ? a + 2 * Math.PI : a };
  const byOrder = (o, L) => L.sort(([p], [q]) => md(o, p) - md(o, q) || ang(o, p) - ang(o, q));
  on([...Object.keys(DMG), ...Object.keys(STEAL), ...Object.keys(PHP), ...Object.keys(DCR.ERO), BEST].map(Number), (c, e) => {
    const [eid, lo, hi] = e, T = targets(c, e);
    if (!T.length) return;
    const r0 = c.R.int(lo, Math.max(lo, hi || lo)); // un solo jet para todas las cibles de la zona
    for (const [f, dz] of T) {
      const melee = md(c.from, f) <= 1, { a, d } = stats(c.S, melee); d.eh = f.eh || 0;
      const [el, dm] = roll(c.R, eid, lo, hi, a, d, c.crit, melee, c.g, c.bo, dz, r0);
      damageFoe(c.S, f, dm, null, c.ev, el, c.crit); c.hitAny = true;
      if (eid in STEAL) c.heal += Math.floor(dm / 2);
    }
  });
  on([950], (c, e) => { for (const [f] of targets(c, e)) { f.st[e[3]] = e[4] || 1; c.ev.push({ k: 'state', to: f.id, id: e[3], on: 1 }) } });
  on([951], (c, e) => { for (const [f] of targets(c, e)) { delete f.st[e[3]]; c.ev.push({ k: 'state', to: f.id, id: e[3], on: 0 }) } });
  // empujes de zona: primero la cible más alejada (así las de delante no chocan con las de detrás); atracciones, la más cercana
  on([5, 6], (c, e) => {
    const L = targets(c, e).map(([f, dz]) => [f, e[0], e[1], dz ? { x: c.x, y: c.y } : { x: c.from.x, y: c.from.y }]);
    L.sort((p, q) => (e[0] === 5 ? -1 : 1) * (md(p[0], p[3]) - md(q[0], q[3])));
    c.moves.push(...L);
  });
  // teletransporte: a una casilla libre, o intercambio con la entidad que la ocupa (para todas las clases)
  on([4], c => { if (!c.E.G.walk(c.x, c.y)) return; const o = foeAt(c.S, c.x, c.y); if (!ent(c.S)(c.x, c.y) || o) c.tp = { x: c.x, y: c.y, swap: o || null } });
  on(Object.keys(MARK).map(Number), (c, e) => {
    const [eid, lo, hi, , dur, , zs = 'P1'] = e, sp = c.E.data.sp[lo]; if (!sp) return;
    const mk = { k: MARK[eid], sid: lo, gr: hi, n: sp.n, cells: inZone(c, zs), cx: c.x, cy: c.y, left: eid === 400 ? -1 : Math.max(1, dur || 1) };
    c.S.marks.push(mk); c.ev.push({ k: 'mark', kind: mk.k, n: sp.n });
  });
  on([...SUMM], (c, e) => {
    const S = c.S, E = c.E, mo = E.data.inv[e[1]]; if (!mo) return;
    const lib = libre(S); let p0 = lib(c.x, c.y) && E.G.walk(c.x, c.y) ? { x: c.x, y: c.y } : null;
    if (!p0) for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const q = { x: c.from.x + dx, y: c.from.y + dy }; if (E.G.walk(q.x, q.y) && lib(q.x, q.y)) { p0 = q; break } }
    if (!p0) { c.ev.push({ k: 'nosum', why: 'casilla' }); return }
    const sa = invStats(mo, e[2], stats(S, true).a);
    if (sa.slot && S.inv.filter(q => q.hp > 0 && q.slot).length >= E.maxInv) { c.ev.push({ k: 'nosum', why: 'limite', max: E.maxInv }); return }
    const q = { id: 'i' + (++S.nInv), mid: e[1], n: mo.n, x: p0.x, y: p0.y, sa, hp: sa.hp, slot: !!sa.slot };
    S.inv.push(q); c.ev.push({ k: 'summon', to: q.id, n: mo.n, hp: sa.hp, x: p0.x, y: p0.y });
  });
  on(Object.keys(SHL).map(Number), (c, e) => {
    const [eid, lo, hi, , dur, mask] = e;
    if (c.S.act || !mask.split(',').some(t => t === 'a' || t === 'c' || t === 'C')) return;
    const a = stats(c.S, true).a, v = Math.floor((lo + (hi || lo)) / 2 * (eid === 1020 ? a.lvl : a.hp) / 100);
    if (v > 0) { c.S.shs.push({ v, left: Math.max(1, dur || 1) }); c.ev.push({ k: 'shield', to: 'h', v }) }
  });
  on([1026], c => { c.actG = true });

  // activa el hechizo de un glifo o trampa: centrado en la marca, o solo sobre «only» (glifo al empezar el turno de alguien)
  function trigger(E, S, mk, only, R, ev) {
    const g = subG(E.data, mk.sid, mk.gr); if (!g) return 0;
    const a = stats(S, false).a; let tot = 0;
    for (const e of g.e) {
      const [eid, lo, hi, , , mask, zs = 'P1', delay = 0] = e;
      if (delay || !isDmg(eid) || !mask.split(',').includes('A')) continue;
      const cells = only ? [[only.x, only.y, 0]] : DCM.zone(zs, mk.cx, mk.cy, me(S).x, me(S).y, E.G);
      for (const [x, y, dz] of cells) for (const f of S.foes) if (f.hp > 0 && f.x === x && f.y === y) {
        const d = stats(S, false).d; d.eh = f.eh || 0;
        const [el, dm] = roll(R, eid, lo, hi, a, d, false, false, g, 0, dz); damageFoe(S, f, dm, 'mk', ev, el); tot += dm;
      }
    }
    ev.push({ k: mk.k === 'trampa' ? 'trap' : 'glyph', n: mk.n, v: tot });
    return tot;
  }
  function traps(E, S, R, ev) {
    for (const mk of [...S.marks]) if (mk.k === 'trampa' && S.foes.some(f => f.hp > 0 && mk.cells.some(([x, y]) => x === f.x && y === f.y))) { S.marks.splice(S.marks.indexOf(mk), 1); trigger(E, S, mk, null, R, ev) }
  }
  function deaths(S, ev) { for (const f of S.foes) if (f.hp <= 0 && !f.dead) { f.dead = 1; ev.push({ k: 'dead', to: f.id }) } }

  // --- acciones ---
  function move(E, S, x, y) {
    const p = pathTo(E, S, x, y); if (!p) return { ok: false, why: 'pm', ev: [] };
    const w = me(S), ev = [], lost = { pm: 0, pa: 0 };
    let pm = S.pm, pa = S.pa, at = { x: w.x, y: w.y }; const from = at;
    for (const c of p) {
      const tk = tackleAt(E, S, at.x, at.y), esc = S.act ? 0 : S.hero.esc, pm2 = afterTackle(pm, esc, tk), pa2 = afterTackle(pa, esc, tk);
      lost.pm += pm - pm2; lost.pa += pa - pa2; pm = pm2 - 1; pa = pa2; at = c;
    }
    w.x = at.x; w.y = at.y; S.pm = pm; S.pa = pa;
    ev.push({ k: 'move', who: w.id, fx: from.x, fy: from.y, path: p.map(c => ({ x: c.x, y: c.y })), lostPm: lost.pm, lostPa: lost.pa });
    return { ok: true, ev };
  }
  function cast(E, S, i, x, y, R) {
    const L = spells(E, S), o = L[i]; if (!o || o.sep) return { ok: false, why: 'sep', ev: [] };
    const w0 = why(E, S, o); if (w0) return { ok: false, why: w0, ev: [] };
    const from = { x: me(S).x, y: me(S).y };
    if (o.self) { x = from.x; y = from.y }
    const w1 = whyAt(E, S, o, x, y); if (w1) return { ok: false, why: w1, ev: [] };
    const g = o.g, sid = o.s.id, main = foeAt(S, x, y);
    if (main) { const k = sid + '|' + main.i; S.usedT[k] = (S.usedT[k] || 0) + 1 }
    const a = stats(S, true).a, p = Math.min(100, Math.max(0, g.cc + (g.cc > 0 ? a.cc : 0))) / 100, crit = R.chance(p), ef = crit && g.c.length ? g.c : g.e;
    S.pa -= g.ap; S.used[sid] = (S.used[sid] || 0) + 1; if (g.int > 0) S.cd[sid] = g.int; if (E.pairOf[sid] && !S.lock.includes(E.pairOf[sid])) S.lock.push(E.pairOf[sid]);
    const c = { E, S, R, g, o, x, y, from, crit, bo: boostOf(S, sid), ev: [], moves: [], heal: 0, tp: null, actG: false, hitAny: false, st0: {} };
    for (const f of S.foes) c.st0[f.id] = { ...f.st };
    const z = ef.find(e => !e[7] && (isDmg(e[0]) || e[0] === 5 || e[0] === 6));
    let el0 = null; for (const e of ef) { if (e[0] in DMG) { el0 = DMG[e[0]]; break } if (e[0] in STEAL) { el0 = STEAL[e[0]]; break } }
    c.ev.push({ k: 'cast', who: me(S).id, sid, n: o.s.n, crit, x, y, cells: z ? DCM.zone(z[6] || 'P1', x, y, from.x, from.y, E.G).map(q => [q[0], q[1]]) : [], el: el0 });
    for (const e of ef) { if (e[7]) continue; const h = HANDLERS[e[0]]; if (h) h(c, e) }
    for (const [f, eid, n, org] of c.moves) {
      const r = DCM.push(E.G, f, org.x, org.y, n, eid === 5, libre(S)), at = { x: f.x, y: f.y };
      f.x = r.x; f.y = r.y;
      if (r.moved) c.ev.push({ k: 'push', to: f.id, from: at, x: f.x, y: f.y, moved: r.moved, pull: eid === 6 });
      if (r.rest > 0) {
        const pd = DCM.pushDamage(E.lvl, stats(S, true).a.pd, S.pr, r.rest), other = S.foes.find(q => q !== f && q.hp > 0 && q.x === r.bx && q.y === r.by);
        damageFoe(S, f, pd.main, 'push', c.ev, null); c.ev.push({ k: 'collide', to: f.id, v: pd.main, with: other ? other.id : 'obst' });
        if (other && pd.hit > 0) damageFoe(S, other, pd.hit, 'push', c.ev, null);
      }
    }
    if (c.heal > 0) { const w = me(S), mx = S.act ? w.sa.hp : S.hero.hpMax, h0 = w.hp; w.hp = Math.min(mx, h0 + c.heal); c.ev.push({ k: 'heal', to: w.id, v: w.hp - h0, want: c.heal }) }
    if (c.tp) {
      const w = me(S), o = c.tp.swap, fx = w.x, fy = w.y; w.x = c.tp.x; w.y = c.tp.y; c.ev.push({ k: 'tp', who: w.id, x: w.x, y: w.y });
      if (o) { o.x = fx; o.y = fy; c.ev.push({ k: 'tp', who: o.id, x: fx, y: fy, swap: 1 }) }
    }
    if (c.actG) for (const mk of S.marks) if (mk.k === 'glifo') for (const f of S.foes) if (f.hp > 0 && mk.cells.some(([cx, cy]) => cx === f.x && cy === f.y)) trigger(E, S, mk, f, R, c.ev);
    traps(E, S, R, c.ev);
    const b = o.b;
    if (b && hasB(b) && !(E.states || []).includes(sid)) {
      if (b.self.length || b.foe.length || b.boost.length) S.buffs.push({ b, left: b.dur, n: o.s.n, sid });
      if (b.ap) S.pa += b.ap;
      c.ev.push({ k: 'buff', sid, n: o.s.n, b, dur: b.dur });
    }
    deaths(S, c.ev);
    return { ok: true, ev: c.ev, crit };
  }
  // turno de una invocación no controlada: se acerca al muñeco vivo más cercano y lanza sus hechizos de más daño por PA
  function invAI(E, S, q, R, ev) {
    const live = S.foes.filter(f => f.hp > 0); if (!live.length) return;
    const tg = live.slice().sort((p2, r2) => md(q, p2) - md(q, r2))[0];
    const sl = invSpells(E.data, E.data.inv[q.mid], E.lvl), sp = sl.filter(o => o.g.ap > 0 && o.g.e.some(e => isDmg(e[0]))), rr = o => Math.max(1, o.g.r[1]);
    const need = sp.length ? Math.max(...sp.map(rr)) : 1;
    if (md(q, tg) > need) {
      const R2 = DCM.reach(E.G, q, q.sa.pm, libre(S)); let best = null, bs = (md(q, tg) - need) * 100;
      for (const [k, d] of R2) { const [cx, cy] = k.split(',').map(Number), sc = Math.max(0, md({ x: cx, y: cy }, tg) - need) * 100 + d; if (sc < bs) { best = [cx, cy]; bs = sc } }
      if (best) { const p = DCM.path(E.G, q, { x: best[0], y: best[1] }, libre(S), q.sa.pm); q.x = best[0]; q.y = best[1]; ev.push({ k: 'move', who: q.id, path: p || [{ x: q.x, y: q.y }], lostPm: 0, lostPa: 0 }) }
    }
    const d0 = stats(S, true).d, Ls = sp.map(o => ({ o, e: dmgG(o.g, q.sa, d0, true, 0, 0) })).filter(x => x.e > 0).sort((x, y) => y.e / y.o.g.ap - x.e / x.o.g.ap);
    let ap = q.sa.ap; const used = {};
    for (const x of Ls) {
      const g = x.o.g, lim = Math.min(g.mpt || 99, g.int > 0 ? 1 : 99);
      while ((used[x.o.s.id] || 0) < lim && g.ap <= ap && tg.hp > 0 && md(q, tg) >= g.r[0] && md(q, tg) <= rr(x.o)) {
        ap -= g.ap; used[x.o.s.id] = (used[x.o.s.id] || 0) + 1;
        const crit = R.chance((g.cc || 0) / 100), ef = crit && g.c.length ? g.c : g.e;
        ev.push({ k: 'cast', who: q.id, sid: x.o.s.id, n: x.o.s.n, crit, x: tg.x, y: tg.y, cells: [[tg.x, tg.y]], el: null });
        for (const e of ef) {
          const [eid, lo, hi, , , mask, , delay] = e; if (delay || !isDmg(eid) || !mask.split(',').includes('A')) continue;
          const d = stats(S, true).d; d.eh = tg.eh || 0; const [el, dm] = roll(R, eid, lo, hi, q.sa, d, crit, md(q, tg) <= 1, g, 0, 0); damageFoe(S, tg, dm, 'inv', ev, el, crit);
        }
      }
    }
  }
  function ctl(E, S, q, ev) {
    if (!S.act) S.heroPos = { x: S.hero.x, y: S.hero.y };
    S.act = q.id; S.pa = q.sa.ap; S.pm = q.sa.pm; S.used = {}; S.usedT = {};
    ev.push({ k: 'turn', who: q.id, ctl: 1 });
  }
  // máquina de turnos: tu turno (y el de tus invocaciones controladas) → invocaciones no controladas → cada muñeco
  // (inicio de su turno: glifos; el poutch no actúa y pasa) → fin de la ronda (duraciones y recargas) → tu turno
  function end(E, S, R) {
    const ev = [];
    const alive = S.inv.filter(q => q.hp > 0), nx = S.act ? alive.findIndex(q => q.id === S.act) + 1 : 0;
    if (E.ctl && nx < alive.length) { ctl(E, S, alive[nx], ev); return { ok: true, ev } }
    if (S.act) { S.act = null; S.heroPos = null }
    if (!E.ctl) for (const q of S.inv) if (q.hp > 0) { ev.push({ k: 'turn', who: q.id }); invAI(E, S, q, R, ev); deaths(S, ev) }
    for (const f of S.foes) {
      if (f.hp <= 0) continue;
      ev.push({ k: 'turn', who: f.id });
      for (const mk of S.marks) if (mk.k === 'glifo' && mk.cells.some(([x, y]) => x === f.x && y === f.y)) trigger(E, S, mk, f, R, ev);
      deaths(S, ev);
      if (f.hp > 0) ev.push({ k: 'pass', who: f.id });
    }
    S.marks = S.marks.filter(mk => mk.left < 0 || --mk.left > 0); S.shs = S.shs.filter(q => --q.left > 0);
    S.turns.push(S.dT); ev.push({ k: 'round', n: S.turn, v: S.dT });
    S.buffs = S.buffs.filter(f => f.left < 0 || --f.left > 0);
    for (const k in S.cd) if (S.cd[k] > 0) S.cd[k]--;
    for (const f of S.foes) for (const k of Object.keys(f.st)) { const l = f.st[k]; if (l > 0) { if (l <= 1) delete f.st[k]; else f.st[k] = l - 1 } }
    S.turn++; S.dT = 0; S.pa = E.pa; S.pm = E.pm; S.used = {}; S.usedT = {};
    ev.push({ k: 'turn', who: 'h', n: S.turn });
    return { ok: true, ev };
  }
  // aplica una acción. R: generador (por defecto, el de la semilla del estado)
  function apply(E, S, a, R) {
    const r = R || seeded(S);
    const out = a.t === 'move' ? move(E, S, a.x, a.y) : a.t === 'cast' ? cast(E, S, a.i, a.x, a.y, r) : a.t === 'end' ? end(E, S, r) : { ok: false, why: 'accion', ev: [] };
    return out;
  }

  // --- previsualización ---
  // Clona el estado y lanza el hechizo con tiradas forzadas: normal y crítico (mín y máx de cada uno) y la esperanza
  // con la probabilidad de crítico. Devuelve por muñeco {n:[mín,máx], c:[mín,máx], exp}. No toca S.
  function preview(E, S, i, x, y) {
    const o = spells(E, S)[i]; if (!o || why(E, S, o) || whyAt(E, S, o, x, y)) return null;
    const sum = (crit, rl) => { const S2 = clone(S), r = cast(E, S2, i, x, y, forced({ roll: rl, crit })), m = {}; for (const e of r.ev) if (e.k === 'dmg') m[e.to] = (m[e.to] || 0) + e.v; return m };
    const n0 = sum(false, 'min'), n1 = sum(false, 'max'), na = sum(false, 'avg'), hasC = o.g.cc > 0;
    const c0 = hasC ? sum(true, 'min') : n0, c1 = hasC ? sum(true, 'max') : n1, ca = hasC ? sum(true, 'avg') : na;
    const a = stats(S, true).a, p = hasC ? Math.min(100, Math.max(0, o.g.cc + a.cc)) / 100 : 0, out = {};
    for (const id of new Set([...Object.keys(n1), ...Object.keys(c1)])) out[id] = { n: [n0[id] || 0, n1[id] || 0], c: [c0[id] || 0, c1[id] || 0], exp: (1 - p) * (na[id] || 0) + p * (ca[id] || 0), p };
    return out;
  }

  return { VERSION, create, apply, move, cast, end, preview, reach, pathTo, why, whyAt, spells, me, stats, shieldTot, seeded, forced, clone, HANDLERS, afterTackle, tackleAt, ent };
});
