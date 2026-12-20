/* DoCombo · motor de combate (lógica pura, sin DOM). Usa la geometría de motor.js (DCM) y las fórmulas de reglas.js (DCR).
   - Todo el estado vive en un objeto S serializable (JSON / structuredClone): se puede clonar para previsualizar y guardar.
   - Lo fijo (mapa, hechizos, datos de invocaciones, opciones) va aparte en E y no se clona.
   - Las acciones ({t:'move',x,y} · {t:'cast',i,x,y} · {t:'end'}) devuelven eventos ({k:'dmg',…}); el render solo pinta eventos.
   - El azar sale de un generador con semilla guardado en S (la misma semilla y las mismas acciones dan el mismo combate).
     También admite tiradas forzadas (mínimo / medio / máximo, crítico sí o no) para previsualizar y calcular la esperanza.
   - Cada efecto se resuelve con un manejador por actionId (HANDLERS).
   - Máscaras de objetivo (a aliados con el lanzador, g aliados sin él, A enemigos, C lanzador, P/p invocación propia o no,
     F/f monstruo, E/e estado del objetivo, *E/*e estado del lanzador, T telefragueado, R/r a través de un portal).
   - Subhechizos (1160, 792, 2160, 2794, 2960, 1017, 1019): lanzan otro hechizo de extra.json sobre el objetivo; así
     funcionan el telefrag, el combo de las bombas, las runas, las torretas y los glifos aura con los datos del juego.
   - Recursos de clase: portales del Selotrop, bombas y muros del Tymador, torretas del Steamer, runas del Hipermago,
     glifos aura del Feca.
   - Disparadores (columna [8] de cada efecto: TB, TE, D, DM, PD, M, R, APA, MPA, H, EON123…): el efecto no se aplica al
     lanzar; queda como «buff disparable» sobre cada objetivo y se aplica cuando ocurre el suceso (ver TRIG). Los efectos
     con retardo ([7]) se aplican al empezar tu turno tras ese número de turnos. Los efectos marcados «solo cliente» ([9])
     son copias del tooltip y no se aplican (su lógica real está en subhechizos y disparadores). Supuestos S22–S24. */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const M = factory(isNode ? require('./motor.js') : root.DCM, isNode ? require('./reglas.js') : root.DCR);
  if (isNode) module.exports = M; else root.DCC = M;
})(typeof self !== 'undefined' ? self : this, function (DCM, DCR) {
  'use strict';
  const { DMG, STEAL, PHP, BEST, BESTS, MARK, SUMM, SHL, FX, pBase, hit, buffsOf, hasB, applyB, dmgG, invStats, isDmg, actsOn } = DCR;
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
  // bombas del Tymador: explosión directa y muro de cada tipo (el cliente los enlaza fuera de los efectos, en SpellBombs)
  const BOMB = { 3112: { exp: 13455, wall: 13458 }, 3113: { exp: 13467, wall: 13461 }, 3114: { exp: 13462, wall: 13465 }, 5161: { exp: 13504, wall: 13501 } };
  const ENCENDIDO = 13468, COMBO = 20497, COMBO0 = 2484, WALL_MAX = 7, PORTAL_MAX = 4, PORTAL_STACK = 10;
  // estados de variante del Selotrop: con Portal (3737) o con Errancia (3738) en la barra
  const PASSIVE = { 14574: 3737, 14604: 3738 };
  const TURN_ST = 2483; // «en el turno del lanzador»: los muros pegan más fuerte (supuesto S19)
  function invSpells(data, m, lvl) {
    const L = [];
    (m.sp || []).forEach((id, j) => {
      const s = data.sp[id]; if (!s) return; let gr = 1;
      for (const t of String((m.sg || [])[j] || '').split(';')) { const [g2, l2] = t.split(','); if (l2 && l2 !== 'null' && +l2 <= lvl) gr = +g2 || 1 }
      const g = s.grades[Math.min(gr, s.grades.length) - 1]; if (g) L.push({ s, g });
    });
    return L;
  }
  function invL(E, q) {
    return invSpells(E.data, E.data.inv[q.mid], E.lvl).map(o => { const g = o.g; if (!g.ap) return null; return { s: o.s, g, b: buffsOf(g), sum: 1, self: !actsOn(g) || g.r[1] === 0 } }).filter(Boolean);
  }

  // --- creación ---
  // cfg = {G, L, data:{sp,inv}, lvl, seed, hero:{a0,hp,pa,pm,po,pd,esc,x,y}, foes:[{x,y}], hp0, d0, pr, pairOf, maxInv, ctl, tackle, cd:{sid:turnos}}
  function create(cfg) {
    const E = { G: cfg.G, L: cfg.L, data: cfg.data || { sp: {}, inv: {} }, lvl: cfg.lvl || 200, pairOf: cfg.pairOf || {}, maxInv: cfg.maxInv || 1, ctl: cfg.ctl !== false, tackle: cfg.tackle || 0, states: cfg.states || [], pa: cfg.hero.pa, pm: cfg.hero.pm,
      // PA/PM y retiro/esquiva base: tú (de tu equipo) y los muñecos (de la configuración)
      hb: { pa: cfg.hero.pa, pm: cfg.hero.pm, rpa: cfg.hero.rpa || 0, rpm: cfg.hero.rpm || 0, epa: cfg.hero.epa || 0, epm: cfg.hero.epm || 0 },
      fb: { pa: 6, pm: 3, rpa: 0, rpm: 0, epa: 0, epm: 0, ...(cfg.foe || {}) } };
    const h = cfg.hero, d0 = cfg.d0;
    const S = {
      v: VERSION, turn: 1, rng: { s: (cfg.seed >>> 0) || 1, n: 0 }, seed: (cfg.seed >>> 0) || 1,
      hero: { id: 'h', x: h.x, y: h.y, hp: h.hp, hpMax: h.hp, a0: h.a0, po: h.po || 0, esc: h.esc || 0, st: { [TURN_ST]: -1 } },
      pa: h.pa, pm: h.pm, act: null, heroPos: null, cur: null,
      foes: cfg.foes.map((p, k) => ({ id: 'f' + (k + 1), i: k + 1, x: p.x, y: p.y, hp: cfg.hp0, hp0: cfg.hp0, sh: d0.sh || 0, eh: 0, dmg: 0, st: {}, dead: 0 })),
      d0, pr: cfg.pr || 0, inv: [], nInv: 0, shs: [], buffs: [], marks: [], cd: { ...(cfg.cd || {}) }, used: {}, usedT: {}, lock: [], rf: 0, dT: 0, tot: 0, turns: [],
      portals: [], nPortal: 0, walls: [], wallHit: {}, apm: [],
      tb: [], nTb: 0, dly: [], pend: [], pmUsed: 0,
    };
    for (const o of cfg.L || []) if (o && o.s && PASSIVE[o.s.id]) S.hero.st[PASSIVE[o.s.id]] = -1;
    return { E, S };
  }

  // --- consultas ---
  const me = S => (S.act ? S.inv.find(q => q.id === S.act) : S.hero);
  const spells = (E, S) => (S.act ? invL(E, S.inv.find(q => q.id === S.act)) : E.L);
  const ent = S => (x, y) => (S.heroPos ? S.heroPos.x === x && S.heroPos.y === y : false) || (S.hero.x === x && S.hero.y === y) || S.inv.some(q => q.hp > 0 && q.x === x && q.y === y) || S.foes.some(f => f.hp > 0 && f.x === x && f.y === y);
  const libre = S => { const o = ent(S); return (x, y) => !o(x, y) };
  const foeAt = (S, x, y) => S.foes.find(f => f.hp > 0 && f.x === x && f.y === y);
  // todas las entidades vivas: tú, tus invocaciones (bombas y torretas incluidas) y los muñecos
  const ents = S => [S.hero, ...S.inv.filter(q => q.hp > 0), ...S.foes.filter(f => f.hp > 0)];
  const entAt = (S, x, y) => ents(S).find(q => q.x === x && q.y === y);
  const byId = (S, id) => (id === 'h' ? S.hero : id[0] === 'f' ? S.foes.find(f => f.id === id) : S.inv.find(q => q.id === id));
  const team = q => (q.id[0] === 'f' ? 1 : 0);
  const stOf = q => q.st || (q.st = {});
  const isBomb = q => !!(q && q.mid && BOMB[q.mid]);
  // coste en PA: las bombas cuestan 1 PA más por cada bomba del mismo tipo que ya tengas en el terreno
  function apCost(E, S, o) {
    let ap = o.g.ap;
    for (const e of o.g.e) if (SUMM.has(e[0]) && BOMB[e[1]]) ap += S.inv.filter(q => q.hp > 0 && q.mid === e[1]).length;
    return ap;
  }
  // PA, PM, retiro y esquiva de una entidad: base + bonus y retiros que sigan activos (S.apm). tot: sin contar los retiros
  const isAct = (S, q) => (S.act ? q.id === S.act : q.id === 'h');
  function apStat(E, S, q, k, tot) {
    let v = q.id === 'h' ? E.hb[k] : q.id[0] === 'f' ? (q.fb || E.fb)[k] : k === 'pa' ? q.sa.ap : k === 'pm' ? q.sa.pm : 0;
    for (const m of S.apm || []) if (m.to === q.id && m.k === k && (!tot || m.v > 0)) v += m.v;
    return Math.max(0, v || 0);
  }
  // PA o PM que le quedan: los del turno si está jugando; si no, los que tendrá al empezar su turno
  const apCur = (E, S, q, k) => (isAct(S, q) ? (k === 'pa' ? S.pa : S.pm) : apStat(E, S, q, k));
  function addApm(E, S, q, k, v, dur) {
    if (dur) (S.apm || (S.apm = [])).push({ to: q.id, k, v, left: dur < 0 ? -1 : dur });
    if (isAct(S, q) && k === 'pa') S.pa = Math.max(0, S.pa + v);
    if (isAct(S, q) && k === 'pm') S.pm = Math.max(0, S.pm + v);
  }
  const apOf = (E, S, q) => ({ pa: apCur(E, S, q, 'pa'), pm: apCur(E, S, q, 'pm') });
  const po = S => (S.act ? 0 : S.hero.po);
  // f: el objetivo (en multijugador cada rival tiene sus resistencias en f.d0; los muñecos usan S.d0)
  function stats(S, melee, f) {
    const w = me(S), a = cl(S.act ? w.sa : S.hero.a0), d = cl((f && f.d0) || S.d0), a2 = cl(a);
    for (const f of S.buffs) applyB(S.act ? a2 : a, d, f.b, melee);
    return { a, d };
  }
  // buffs del hechizo para el motor: sin las copias del tooltip ([9]) ni los efectos con disparador (van por addTrig)
  const BE = new WeakMap();
  function bEng(o) {
    if (!o.g) return o.b; if (BE.has(o.g)) return BE.get(o.g);
    const b = buffsOf({ e: o.g.e.filter(e => !e[9] && !trg(e)) }); BE.set(o.g, b); return b;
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
    if (apCost(E, S, o) > S.pa) return 'pa';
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
    if (!(E.tackle > 0 || S.foes.some(f => f.tk > 0)) || S.act) return 0;
    let t = 0; for (const f of S.foes) if (f.hp > 0 && md(f, { x, y }) === 1) t += f.tk ?? E.tackle; return t;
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
    const er = stats(S, true, f).d.er || 0; f.eh = (f.eh || 0) + Math.floor(r * er / 100);
    ev.push({ k: 'dmg', to: f.id, v: x, el, src: why || 'hit', crit: !!crit });
    // reenvío: solo golpes directos (no glifos, trampas ni invocaciones); como mucho la mitad del golpe
    if (!why && (f.d0 || S.d0).ren > 0) { const back = Math.min((f.d0 || S.d0).ren, Math.floor(x / 2)); if (back > 0) { S.rf += back; hurtMe(S, back); ev.push({ k: 'ren', to: me(S).id, v: back }) } }
  }
  // daño a una entidad de tu equipo (muros y explosiones de bombas, zonas que tocan a aliados)
  const DN = () => ({ rp: [0, 0, 0, 0, 0], rf: [0, 0, 0, 0, 0], rc: 0, rm: 0, pj: false, eh: 0 });
  function hurtAlly(S, q, x, ev, el, why) {
    if (x <= 0) return;
    if (q.id === 'h') { for (const s2 of S.shs) { const t = Math.min(s2.v, x); s2.v -= t; x -= t } S.shs = S.shs.filter(s2 => s2.v > 0); S.hero.hp = Math.max(0, S.hero.hp - x) }
    else q.hp = Math.max(0, q.hp - x);
    ev.push({ k: 'dmg', to: q.id, v: x, el, src: why || 'hit', ally: 1 });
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
    if (eid === BEST || eid === BESTS) { let el = 0, x = -1; for (let e = 0; e < 5; e++) { const t = hit(r, e, a, d, crit, melee, g.zs, g.zm, zd, null, g.wpn); if (t > x) { x = t; el = e } } return [el, x] }
    const el = DMG[eid] ?? STEAL[eid] ?? PHP[eid] ?? 0;
    return [el, hit(r, el, a, d, crit, melee, g.zs, g.zm, zd, pBase(eid, a, d), g.wpn)];
  }

  // --- manejadores por actionId ---
  // cada uno recibe el contexto del lanzamiento (c) y el efecto [actionId, min, max, valor, duración, máscara, zona, retardo]
  const HANDLERS = {};
  const on = (ids, f) => { for (const id of ids) HANDLERS[id] = f };
  const inZone = (c, zs) => DCM.zone(zs, c.x, c.y, c.from.x, c.from.y, c.E.G);
  // estados del lanzador: los de una invocación incluyen los de su invocador (para «*E» en muros y explosiones)
  const srcSt = (S, q) => (q.owner ? { ...stOf(byId(S, q.owner) || {}), ...stOf(q) } : stOf(q));
  // condiciones que dependen del lanzamiento y no del objetivo: *E/*e (estado del lanzador), R/r (portal)
  function gate(c, mask) {
    const st = srcSt(c.S, c.src);
    for (const t of mask.split(',')) {
      if (t === 'R' && !c.proj) return false; if (t === 'r' && c.proj) return false;
      if (t[0] === '*' && t.length > 2) { const n = +t.slice(2); if (t[1] === 'E' && !(n in st)) return false; if (t[1] === 'e' && n in st) return false }
    }
    return true;
  }
  // ¿la máscara del efecto acepta a la entidad q?
  function maskOk(c, q, m) {
    const src = c.src, self = q.id === src.id, ally = team(q) === team(src), sum = src.owner ? src.owner : src.id;
    let base = false, via = '';
    for (const t of m) if (t.length === 1) {
      if ((t === 'a' && ally) || (t === 'g' && ally && !self) || (t === 'A' && !ally)) { base = true; via = via || 'z' }
      else if ((t === 'C' || t === 'c') && self) { base = true; via = 'C' }
      else if (t === 'h' && src.owner === q.id) { base = true; via = 'C' }
    }
    if (!base) return false;
    const st = c.st0[q.id] || stOf(q), F = [];
    for (const t of m) {
      if (t === 'T' && !c.tele.has(q.id)) return false;
      if (via === 'z' && t === 'P' && q.owner !== sum) return false;
      if (via === 'z' && t === 'p' && q.owner) return false;
      if (t.length > 1 && t[0] !== '*') {
        const n = +t.slice(1); if (!n) continue;
        if (t[0] === 'F') F.push(n); else if (t[0] === 'f' && q.mid === n) return false;
        else if (t[0] === 'E' && !(n in st)) return false; else if (t[0] === 'e' && n in st) return false;
      }
    }
    return !F.length || F.includes(q.mid);
  }
  // cibles del efecto en su zona, más el lanzador (C) o su invocador (h) estén donde estén. c.only: solo esa entidad.
  function targets(c, e) {
    const m = e[5].split(','), cells = inZone(c, e[6] || 'P1'), out = [], seen = new Set();
    for (const q of ents(c.S)) {
      if (c.only && q.id !== c.only) continue;
      const p0 = !c.depth && c.p0[q.id] || q, z = cells.find(([x, y]) => x === p0.x && y === p0.y);
      const free = (m.includes('C') || m.includes('c')) && q.id === c.src.id || m.includes('h') && q.id === c.src.owner;
      if ((z || free) && maskOk(c, q, m) && !seen.has(q.id)) { seen.add(q.id); out.push([q, z ? z[2] : 0]) }
    }
    return byOrder(c.from, out);
  }
  const foes = L => L.filter(([q]) => q.id[0] === 'f');
  // orden del juego en las zonas: primero la cible más cercana al lanzador y, a igual distancia, en el sentido de las agujas del reloj
  const ang = (o, f) => { const a = Math.atan2(f.x - o.x, -(f.y - o.y)); return a < 0 ? a + 2 * Math.PI : a };
  const byOrder = (o, L) => L.sort(([p], [q]) => md(o, p) - md(o, q) || ang(o, p) - ang(o, q));
  // características del lanzador: tú (o la invocación que controlas) con tus buffs; otra invocación con las suyas y su combo
  function atk(c, melee, f) {
    const q = c.src;
    if (q.id === 'h' || q.id === c.S.act) return stats(c.S, melee, f);
    const a = cl(q.sa); a.pF = (a.pF || 0) + (q.combo || 0);
    return { a, d: stats(c.S, melee, f).d };
  }
  on([...Object.keys(DMG), ...Object.keys(STEAL), ...Object.keys(PHP), ...Object.keys(DCR.ERO), BEST, BESTS].map(Number), (c, e) => {
    const [eid, lo, hi] = e, T = targets(c, e);
    if (!T.length) return;
    const r0 = c.R.int(lo, Math.max(lo, hi || lo)); // un solo jet para todas las cibles de la zona
    for (const [f, dz] of T) {
      const melee = !c.proj && md(c.from, f) <= 1, { a, d: d1 } = atk(c, melee, f), foe = f.id[0] === 'f', d = foe ? d1 : f.d0 ? cl(f.d0) : DN(); d.eh = f.eh || 0;
      let [el, dm] = roll(c.R, eid, lo, hi, a, d, c.crit, melee, c.g, c.bo, dz, r0);
      if (c.proj) dm = Math.floor(dm * (100 + c.proj.bonus) / 100);
      const codes = dCodes(el, melee, team(f) === team(c.src)), why = c.tinfo ? 'trig' : c.src.id === 'h' || c.src.id === c.S.act ? (c.depth ? 'sub' : null) : 'inv';
      for (const [q, v] of preDmg(c, f, dm, codes)) {
        if (q.id[0] === 'f') damageFoe(c.S, q, v, q === f ? why : 'trig', c.ev, el, c.crit); else hurtAlly(c.S, q, v, c.ev, el, 'hit');
        if (v > 0) emit(c.S, q, codes, { by: c.src.id, v });
      }
      c.hitAny = true;
      if (eid in STEAL || eid === BESTS) c.heal += Math.floor(dm / 2);
    }
  });
  on([950], (c, e) => { for (const [f] of targets(c, e)) setSt(c, f, e[3], e[4] || 1) });
  on([951], (c, e) => { for (const [f] of targets(c, e)) delSt(c.S, f, e[3], c.ev) });
  // 406: quita los efectos de un hechizo (estados, buffs disparables, efectos con retardo y buffs) del objetivo
  on([406], (c, e) => { for (const [q] of targets(c, e)) dispel(c.S, q, e[3], c.ev) });
  // intentos de retirada de PA / PM y retirada de alcance: solo avisan a los disparadores (los muñecos no juegan)
  // (los retiros de APM avisan desde su manejador; aquí los dos que no retira: 101 PA y 127 PM)
  on([101], (c, e) => { for (const [q] of targets(c, e)) emit(c.S, q, ['APA']) });
  on([127], (c, e) => { for (const [q] of targets(c, e)) emit(c.S, q, ['MPA']) });
  on([116], (c, e) => { for (const [q] of targets(c, e)) emit(c.S, q, ['R']) });
  // curas: 108 cura elemental (fuego, con la inteligencia) · 1109 % de la vida máxima del objetivo
  on([108], (c, e) => {
    const a = atk(c, true).a, r = c.R.int(e[1], Math.max(e[1], e[2] || e[1]));
    for (const [q] of targets(c, e)) healEnt(c, q, Math.floor(r * (100 + Math.max(0, a.int || 0)) / 100) + (a.heal || 0), 'cura');
  });
  on([1109], (c, e) => { for (const [q] of targets(c, e)) healEnt(c, q, Math.floor(hpMax(q) * e[1] / 100), 'cura') });
  // 786: cura al que golpea al portador una parte (valor %) del daño que le hizo (disparador D: Fuego de Mina, Presa…)
  on([786], (c, e) => { const t = c.tinfo; if (!t || !t.by || !(t.v > 0)) return; const w = byId(c.S, t.by); if (w) healEnt(c, w, Math.floor(t.v * e[3] / 100), 'cura') });
  // empujes de zona: primero la cible más alejada (así las de delante no chocan con las de detrás); atracciones, la más cercana
  on([5, 6], (c, e) => {
    const L = targets(c, e).map(([f, dz]) => [f, e[0], e[1], dz ? { x: c.x, y: c.y } : { x: c.from.x, y: c.from.y }]);
    L.sort((p, q) => (e[0] === 5 ? -1 : 1) * (md(p[0], p[3]) - md(q[0], q[3])));
    c.moves.push(...L);
  });
  // --- posición: teletransportes, intercambios y telefrag ---
  // Mueve q a (x,y): si la casilla está ocupada, intercambia el sitio con quien la ocupa (telefrag: las dos entidades quedan
  // marcadas para los efectos con máscara T de este lanzamiento, que les aplican el estado Telefrag con los datos del juego).
  function setPos(S, q, x, y) { q.prev = { x: q.x, y: q.y }; q.x = x; q.y = y }
  function place(c, q, x, y, why) {
    const S = c.S; if (!c.E.G.walk(x, y) || (q.x === x && q.y === y)) return false;
    const o = entAt(S, x, y), fx = q.x, fy = q.y;
    setPos(S, q, x, y); c.ev.push({ k: 'tp', who: q.id, x, y, why }); emit(S, q, o && o !== q ? ['M', 'MS', 'TP'] : ['TP']);
    if (o && o !== q) { setPos(S, o, fx, fy); c.ev.push({ k: 'tp', who: o.id, x: fx, y: fy, swap: 1 }); emit(S, o, ['M', 'MS', 'TP']); c.tele.add(q.id); c.tele.add(o.id); c.ev.push({ k: 'telefrag', a: q.id, b: o.id }) }
    c.moved.add(q.id); if (o) c.moved.add(o.id);
    return true;
  }
  // 4 teletransporte a la casilla objetivo · 8 intercambio con el objetivo · 1104 el lanzador salta al simétrico respecto al objetivo
  // 1105 el objetivo salta al simétrico respecto al lanzador · 1106 los objetivos saltan al simétrico respecto al centro de la zona
  // 1100 vuelven a su posición anterior
  on([4], c => { place(c, c.src, c.x, c.y) });
  on([8], (c, e) => { for (const [q] of targets(c, e)) if (q !== c.src) place(c, c.src, q.x, q.y) });
  on([1104], (c, e) => { for (const [q] of targets(c, e)) if (q !== c.src) place(c, c.src, 2 * q.x - c.src.x, 2 * q.y - c.src.y) });
  on([1105], (c, e) => { for (const [q] of targets(c, e)) if (q !== c.src) place(c, q, 2 * c.src.x - q.x, 2 * c.src.y - q.y) });
  on([1106], (c, e) => { for (const [q] of targets(c, e)) place(c, q, 2 * c.x - q.x, 2 * c.y - q.y) });
  on([1100], (c, e) => {
    const L = targets(c, e).map(([q]) => q).filter(q => q.prev && (q.prev.x !== q.x || q.prev.y !== q.y)), go = new Set(L.map(q => q.id)), mv = [];
    for (const q of L) { const o = entAt(c.S, q.prev.x, q.prev.y); if (!o || go.has(o.id)) mv.push([q, q.prev.x, q.prev.y]); else place(c, q, q.prev.x, q.prev.y) }
    for (const [q, x, y] of mv) { setPos(c.S, q, x, y); c.moved.add(q.id); c.ev.push({ k: 'tp', who: q.id, x, y }) } // todos a la vez
  });
  on(Object.keys(MARK).map(Number), (c, e) => {
    const [eid, lo, hi, , dur, mask, zs = 'P1'] = e, sp = c.E.data.sp[lo]; if (!sp) return;
    // si exige un estado en el objetivo (E/e), solo se pone cuando la entidad de la casilla lo cumple
    const m = (mask || '').split(','); if (m.some(t => /^[Ee]\d/.test(t))) { const q = entAt(c.S, c.x, c.y); if (!q || !maskOk(c, q, m)) return }
    const mk = { k: MARK[eid], sid: lo, gr: hi, n: sp.n, cells: inZone(c, zs), cx: c.x, cy: c.y, left: eid === 400 ? -1 : Math.max(1, dur || 1) };
    c.S.marks.push(mk); c.ev.push({ k: 'mark', kind: mk.k, n: sp.n });
  });
  on([...SUMM], (c, e) => {
    const S = c.S, E = c.E, mo = E.data.inv[e[1]]; if (!mo) return;
    const lib = libre(S); let p0 = lib(c.x, c.y) && E.G.walk(c.x, c.y) ? { x: c.x, y: c.y } : null;
    // solo si se lanza sobre uno mismo se busca una casilla libre al lado; sobre una casilla ocupada no invoca (como en el juego)
    // si el mismo hechizo pone un glifo o trampa (Feca) y la casilla está ocupada, solo queda el glifo: no se busca otra casilla
    const mark = [...(c.g.e || []), ...(c.g.c || [])].some(x => MARK[x[0]] || x[0] === 1091);
    if (!p0 && !mark && c.x === c.from.x && c.y === c.from.y) for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const q = { x: c.from.x + dx, y: c.from.y + dy }; if (E.G.walk(q.x, q.y) && lib(q.x, q.y)) { p0 = q; break } }
    if (!p0) { c.ev.push({ k: 'nosum', why: 'casilla' }); return }
    const sa = invStats(mo, e[2], stats(S, true).a);
    if (sa.slot && S.inv.filter(q => q.hp > 0 && q.slot).length >= E.maxInv) { c.ev.push({ k: 'nosum', why: 'limite', max: E.maxInv }); return }
    const q = { id: 'i' + (++S.nInv), mid: e[1], n: mo.n, x: p0.x, y: p0.y, sa, hp: sa.hp, slot: !!sa.slot, owner: 'h', gr: e[2] || 1, st: {}, combo: 0 };
    if (isBomb(q)) { q.bomb = 1; q.st[COMBO0] = -1 } else if (!sa.pm) q.fixed = 1; // las torretas (y otras invocaciones fijas) no se mueven
    S.inv.push(q); c.lastSum = q.id; c.ev.push({ k: 'summon', to: q.id, n: mo.n, hp: sa.hp, x: p0.x, y: p0.y, bomb: q.bomb || 0 });
  });
  on(Object.keys(SHL).map(Number), (c, e) => {
    const [eid, lo, hi, , dur, mask] = e;
    if (c.S.act || !mask.split(',').some(t => t === 'a' || t === 'c' || t === 'C')) return;
    const a = stats(c.S, true).a, v = Math.floor((lo + (hi || lo)) / 2 * (eid === 1020 ? a.lvl : a.hp) / 100);
    if (v > 0) { c.S.shs.push({ v, left: Math.max(1, dur || 1) }); c.ev.push({ k: 'shield', to: 'h', v }) }
  });
  on([1026], c => { c.actG = true });

  // PA inmediatos al lanzador (Detonador y Estopín los devuelven justo antes de la explosión)
  // (una sola vez por lanzamiento: el juego lo pone a la vez en el hechizo y en su subhechizo de «antes de la explosión»)
  on([120], (c, e) => { if (c.once.ap) return; for (const [q] of targets(c, e)) if (q.id === 'h' && !c.S.act || q.id === c.S.act) { c.once.ap = 1; c.S.pa += e[1]; c.ev.push({ k: 'ap', to: q.id, v: e[1] }) } });
  on([141], (c, e) => { for (const [q] of targets(c, e)) if (q.id !== 'h') { q.hp = 0; c.ev.push({ k: 'gone', to: q.id }) } });
  // combo de una bomba: % de daño de su explosión (el grado n del hechizo Combo da 20·n %)
  on([1027], (c, e) => { for (const [q] of targets(c, e)) if (q.bomb) { q.combo = Math.max(q.combo || 0, e[1]); c.ev.push({ k: 'combo', to: q.id, v: q.combo }) } });
  on([1009], (c, e) => { for (const [q] of targets(c, e)) if (q.bomb) explode(c, q) });
  // subhechizos: 1160/2160/2960 el lanzador lo lanza sobre el objetivo; 792/1017/1019 el objetivo lo lanza sobre sí mismo;
  // 2794 el objetivo lo lanza sobre la casilla del lanzamiento (torretas activadas por el Steamer)
  on([1160, 2160, 2960, 792, 1017, 1019, 2794], (c, e) => {
    if (c.depth >= 6) return;
    const g = subG(c.E.data, e[1], e[2]); if (!g) return;
    for (const [q] of targets(c, e)) {
      if (e[0] === 792 || e[0] === 1017 || e[0] === 1019) sub(c, q, q.x, q.y, g, e[1]);
      else if (e[0] === 2794) sub(c, q, c.x, c.y, g, e[1]);
      else sub(c, c.src, q.x, q.y, g, e[1]);
    }
  });
  // --- PA y PM: retiros, robos y bonus (S22) ---
  // [característica, signo, modo]: modo 0 fijo (no se esquiva), 1 retiro esquivable, 2 robo (esquivable; el lanzador gana lo robado)
  const APM = { 111: ['pa', 1, 0], 128: ['pm', 1, 0], 168: ['pa', -1, 0], 169: ['pm', -1, 0], 1079: ['pa', -1, 1], 1080: ['pm', -1, 1], 84: ['pa', -1, 2], 77: ['pm', -1, 2],
    410: ['rpa', 1, 0], 411: ['rpa', -1, 0], 412: ['rpm', 1, 0], 413: ['rpm', -1, 0], 160: ['epa', 1, 0], 161: ['epm', 1, 0], 162: ['epa', -1, 0], 163: ['epm', -1, 0] };
  on(Object.keys(APM).map(Number), (c, e) => {
    const [k, sg, mode] = APM[e[0]], T = targets(c, e); if (!T.length) return;
    const n0 = c.R.int(e[1], Math.max(e[1], e[2] || e[1])), dur = e[4] || 0, S = c.S, E = c.E, pool = k === 'pa' || k === 'pm';
    for (const [q] of T) {
      // el mismo efecto a la misma entidad una sola vez por lanzamiento: muchos hechizos lo llevan a la vez en el hechizo
      // (para la descripción) y en el subhechizo que lo aplica (Pacto Bestial), y el juego solo lo aplica una vez (S22)
      const key = 'apm|' + q.id + '|' + e[0] + '|' + n0 + '|' + dur; if (c.once[key]) continue; c.once[key] = 1;
      if (sg > 0) { addApm(E, S, q, k, n0, dur); c.ev.push({ k: 'apm', to: q.id, s: k, v: n0 }); continue }
      if (!pool) { addApm(E, S, q, k, -n0, dur); c.ev.push({ k: 'apm', to: q.id, s: k, v: -n0 }); continue }
      emit(S, q, [k === 'pa' ? 'APA' : 'MPA']); // intento de retirada (Moneda Sonante, Búsqueda de Oro…)
      let cur = apCur(E, S, q, k), got = 0, miss = 0;
      if (mode) {
        // como en el juego: punto a punto, 50 % × retiro del lanzador / esquiva del objetivo × PA actuales / PA totales, entre 10 y 90 %
        const ret = Math.max(1, apStat(E, S, c.src, k === 'pa' ? 'rpa' : 'rpm')), esq = Math.max(1, apStat(E, S, q, k === 'pa' ? 'epa' : 'epm')), tot = Math.max(1, apStat(E, S, q, k, true));
        for (let i = 0; i < n0 && cur > 0; i++) { const p = Math.min(0.9, Math.max(0.1, 0.5 * ret / esq * cur / tot)); if (c.R.chance(p)) { got++; cur-- } else miss++ }
      } else got = Math.min(n0, cur);
      if (got > 0 || !mode) addApm(E, S, q, k, mode ? -got : -n0, dur);
      c.ev.push({ k: 'apm', to: q.id, s: k, v: got ? -got : 0, miss, steal: mode === 2 ? 1 : 0 });
      if (got > 0 && q !== c.src) emit(S, c.src, [k === 'pa' ? 'CAPAS' : 'CMPAS']); // retirada conseguida por el lanzador
      if (mode === 2 && got > 0) { addApm(E, S, c.src, k, got, dur); c.ev.push({ k: 'apm', to: c.src.id, s: k, v: got }) }
    }
  });
  // --- portales (Selotrop) ---
  // 1181 pone un portal (máximo 4: el quinto quita el más antiguo) · 1182 lo activa · 1183 lo desactiva (duración del efecto)
  on([1181], (c, e) => {
    const S = c.S; if (!c.E.G.walk(c.x, c.y)) return;
    S.portals = S.portals.filter(p => p.x !== c.x || p.y !== c.y);
    S.portals.push({ x: c.x, y: c.y, off: 0, n: ++S.nPortal, b: e[1] || 0 });
    while (S.portals.length > PORTAL_MAX) S.portals.shift();
    c.ev.push({ k: 'portal', x: c.x, y: c.y, on: 1 });
  });
  on([1182], (c, e) => { for (const [x, y] of inZone(c, e[6] || 'P1')) for (const p of c.S.portals) if (p.x === x && p.y === y) { p.off = 0; c.ev.push({ k: 'portal', x, y, on: 1 }) } });
  on([1183], (c, e) => { for (const [x, y] of inZone(c, e[6] || 'P1')) for (const p of c.S.portals) if (p.x === x && p.y === y) { p.off = Math.max(1, e[4] || 1); c.ev.push({ k: 'portal', x, y, on: 0 }) } });
  // --- runas (Hipermago): 2022 pone una runa con su hechizo; 2023 activa las runas de la zona (lanza su hechizo y la consume)
  on([2022], (c, e) => {
    const sp = c.E.data.sp[e[1]]; if (!sp || !c.E.G.walk(c.x, c.y)) return;
    c.S.marks = c.S.marks.filter(m => !(m.k === 'runa' && m.cx === c.x && m.cy === c.y));
    c.S.marks.push({ k: 'runa', sid: e[1], gr: e[2], n: sp.n, cells: [[c.x, c.y, 0]], cx: c.x, cy: c.y, left: e[4] > 0 ? e[4] : -1 });
    c.ev.push({ k: 'mark', kind: 'runa', n: sp.n, x: c.x, y: c.y });
  });
  on([2023], (c, e) => {
    const cells = inZone(c, e[6] || 'P1');
    for (const mk of [...c.S.marks]) if (mk.k === 'runa' && cells.some(([x, y]) => x === mk.cx && y === mk.cy)) {
      c.S.marks.splice(c.S.marks.indexOf(mk), 1); c.ev.push({ k: 'rune', n: mk.n, x: mk.cx, y: mk.cy });
      const g = subG(c.E.data, mk.sid, mk.gr); if (g) sub(c, c.src, mk.cx, mk.cy, g, mk.sid);
    }
  });
  // --- glifo aura (Feca): sigue a la entidad sobre la que se pone y aplica su hechizo a quien esté dentro al empezar su turno
  on([1091], (c, e) => {
    const sp = c.E.data.sp[e[1]]; if (!sp) return;
    const on2 = entAt(c.S, c.x, c.y), zs = e[6] || 'P1';
    c.S.marks = c.S.marks.filter(m => !(m.k === 'aura' && m.sid === e[1]));
    const mk = { k: 'aura', sid: e[1], gr: e[2], n: sp.n, zs, cx: c.x, cy: c.y, follow: on2 ? on2.id : null, left: Math.max(1, e[4] || 1), cells: [] };
    auraCells(c.E, c.S, mk); c.S.marks.push(mk); c.ev.push({ k: 'mark', kind: 'aura', n: sp.n });
    for (const q of ents(c.S)) if (mk.cells.some(([x, y]) => x === q.x && y === q.y)) auraHit(c, mk, q);
  });


  // --- estados, buffs disparables y efectos con retardo ---
  // Supuesto S22: un efecto con disparador y duración 0 dura lo mismo que el efecto más largo del mismo hechizo (su estado,
  // su retirada…); si el hechizo no tiene ninguno, hasta el final del turno. -1 = hasta que se retire.
  // Supuesto S23: las condiciones de estado de un efecto se miran al empezar el hechizo (o subhechizo); así funcionan los
  // contadores del juego (Desprendimiento, Moneda Sonante… cuentan 3410 → 3411 → 3412 → 5497 y al llegar se retiran solos).
  // Supuesto S24: un efecto con retardo n se aplica al empezar tu n-ésimo turno siguiente, sobre los objetivos de entonces.
  // Códigos (los del juego): I inmediato · TB/TE inicio/fin del turno del portador · D daño sufrido (DN/DE/DF/DW/DA por
  // elemento, DM cuerpo a cuerpo, DR distancia, DBE de un enemigo, DBA de un aliado, DT de una trampa, XD = D) · PD daño de
  // empuje sufrido · XPD daño de empuje por chocar con él · M desplazado (empuje, atracción, intercambio) · MA atraído ·
  // MS intercambio · TP teletransportado · R retirada de alcance · APA / MPA intento de retirada de PA / PM · H curado ·
  // CC golpe crítico del portador · X muerte · EON<n> / EOFF<n> el portador gana / pierde el estado n · CCMPARR cada PM que
  // usa el portador · CMPARR cada PM que usa quien puso el buff · PT cruza un portal · CPT alguien cruza un portal.
  const trg = e => (e[8] && e[8] !== 'I' ? e[8] : null);
  const ELC = ['DN', 'DE', 'DF', 'DW', 'DA'];
  const dCodes = (el, melee, ally, extra) => ['D', 'XD', ELC[el ?? 0] || 'DN', melee ? 'DM' : 'DR', ally ? 'DBA' : 'DBE', ...(extra || [])];
  const hpMax = q => (q.id === 'h' ? q.hpMax : q.id[0] === 'f' ? q.hp0 : (q.sa && q.sa.hp) || q.hp);
  // suceso sobre la entidad q (o, con src, sobre los buffs que puso src); se resuelve en flush()
  function emit(S, q, codes, info, src) { if (q && S.tb && S.tb.length) S.pend.push({ to: q.id, src: src || null, codes, info: info || null }) }
  function setSt(c, q, id, dur, why) {
    const st = stOf(q), had = id in st; st[id] = dur; (q.sto || (q.sto = {}))[id] = c.sid || 0;
    c.ev.push({ k: 'state', to: q.id, id, on: 1 }); if (!had) emit(c.S, q, ['EON' + id]);
  }
  function delSt(S, q, id, ev) {
    if (!(id in stOf(q))) return; delete q.st[id]; if (q.sto) delete q.sto[id];
    ev.push({ k: 'state', to: q.id, id, on: 0 }); emit(S, q, ['EOFF' + id]);
  }
  function dispel(S, q, sid, ev) {
    for (const k of Object.keys(q.sto || {})) if (q.sto[k] === sid) delSt(S, q, +k, ev);
    const n0 = S.tb.length; S.tb = S.tb.filter(t => !(t.on === q.id && t.sid === sid)); S.dly = S.dly.filter(d => !(d.on === q.id && d.sid === sid));
    if (q.id === 'h' || q.id[0] === 'f') S.buffs = S.buffs.filter(f => f.sid !== sid);
    if (S.tb.length < n0) ev.push({ k: 'dispel', to: q.id, sid });
  }
  function healEnt(c, q, x, why) {
    x = healMul(c.S, q, x);
    if (!(x > 0) || q.hp <= 0) return; const h0 = q.hp; q.hp = Math.min(hpMax(q), h0 + x);
    c.ev.push({ k: 'heal', to: q.id, v: q.hp - h0, want: x, why }); emit(c.S, q, ['H'], { v: q.hp - h0 });
  }
  function trigDur(e, ef) {
    if (e[4]) return e[4];
    let d = 0; for (const x of ef) if (x !== e && !x[9]) { if (x[4] < 0) return -1; d = Math.max(d, x[4] || 0) }
    return Math.max(1, d);
  }
  const spName = (c, sid) => ((c.E.data.sp[sid] || {}).n || (c.o && c.o.s.n) || 'Efecto');
  // pone el efecto con disparador como buff sobre cada objetivo
  function addTrig(c, e, ef) {
    const S = c.S, left = trigDur(e, ef), n = spName(c, c.sid);
    for (const [q] of targets(c, e)) {
      const tb = { id: ++S.nTb, on: q.id, src: c.src.id, sid: c.sid || 0, e: e.slice(0, 8), trig: trg(e).split('|'), left, n, k: 0 };
      // modificadores del golpe (se aplican antes del daño o de la cura, no después): ver preDmg
      if (PRE.has(e[0])) { tb.pre = 1; if (e[0] === 765 || e[0] === 1061) { tb.via = c.lastSum || c.src.id; if (c.lastSum) tb.left = -1 } }
      S.tb.push(tb);
      if (!c.ev.some(x => x.k === 'trig' && x.to === q.id && x.n === n)) c.ev.push({ k: 'trig', to: q.id, n, left });
    }
  }
  function addDelay(c, e) {
    // las condiciones de estado ya se cumplieron al ponerlo (el estado puede haberse ido cuando vence)
    const m = e[5].split(',').filter(t => !/^[Ee]\d/.test(t)).join(',');
    // muerte programada de la invocación que acaba de crear el hechizo («C» en el tooltip: la ejecuta la invocación)
    if (e[0] === 141 && c.lastSum && e[5].split(',').includes('C')) { c.S.dly.push({ on: c.lastSum, src: c.src.id, sid: c.sid || 0, e: [141, 1, 0, 0, 0, 'a,A', 'P1', 0], left: e[7], n: spName(c, c.sid) }); return }
    for (const [q] of targets(c, e)) c.S.dly.push({ on: q.id, src: c.src.id, sid: c.sid || 0, e: [e[0], e[1], e[2], e[3], e[4], m, 'P1', 0], left: e[7], n: spName(c, c.sid) });
  }
  // resuelve los sucesos pendientes: cada buff disparable que coincide aplica su efecto (lanzado por quien lo puso,
  // centrado en el portador). Un buff no se dispara a sí mismo en cadena.
  function flush(c) {
    const S = c.S; if (!S.pend.length) return;
    if (c.depth >= 8) { S.pend.length = 0; return }
    while (S.pend.length) {
      const p = S.pend.shift();
      for (const tb of S.tb.slice()) {
        if (tb.pre || tb.busy || !S.tb.includes(tb)) continue;
        if (p.src ? tb.src !== p.src : tb.on !== p.to) continue;
        if (!tb.trig.some(t => p.codes.includes(t))) continue;
        fireTb(c, tb, p);
      }
    }
  }
  function fireTb(c, tb, p) {
    const S = c.S, q = byId(S, tb.on); if (!q || (q.hp <= 0 && !p.codes.includes('X'))) return;
    const src = byId(S, tb.src) || S.hero;
    tb.busy = 1; tb.k++;
    const c2 = ctx(c.E, S, c.R, src, q.x, q.y, { g: { e: [tb.e], c: [] }, ev: c.ev, tele: c.tele, moved: c.moved, boom: c.boom, once: {}, proj: null, depth: c.depth + 1 });
    c2.sid = tb.sid; c2.tinfo = p.info || {}; c2.o = c.o;
    c.ev.push({ k: 'trigger', to: q.id, n: tb.n, code: tb.trig.find(t => p.codes.includes(t)) });
    run(c2, [tb.e]); tb.busy = 0; c.hitAny = c.hitAny || c2.hitAny;
  }
  // contexto «de turno» (sin hechizo) para resolver sucesos fuera de un lanzamiento
  const tctx = (E, S, R, ev) => ctx(E, S, R, S.hero, S.hero.x, S.hero.y, { ev });
  // efectos con retardo que vencen ahora
  function delayed(E, S, R, ev) {
    const due = []; S.dly = S.dly.filter(d => (--d.left > 0) || (due.push(d), false));
    for (const d of due) {
      const q = byId(S, d.on), src = byId(S, d.src) || S.hero; if (!q || q.hp <= 0) continue;
      const c = ctx(E, S, R, src, q.x, q.y, { g: { e: [d.e], c: [] }, ev, depth: 1, only: q.id }); c.sid = d.sid;
      ev.push({ k: 'delayed', to: q.id, n: d.n }); run(c, [d.e]);
    }
  }


  // --- modificadores del golpe recibido (disparadores D…: no esperan al final, cambian el daño) ---
  // 1163 daños sufridos × valor % · 265 −valor de daño recibido · 765 intercepta (el daño lo recibe quien lo puso, o la
  // invocación que creó el hechizo: Mochila Animada, Albarrama) · 1061 reparte el daño a partes iguales entre los que
  // tienen el buff del mismo hechizo y quien lo puso (Morral Animado) · 1159 curas recibidas × valor % (disparador H).
  // Supuesto S26: el daño interceptado o repartido llega tal cual (sin volver a aplicar resistencias) y dispara los D
  // de quien lo recibe; la intercepción no se encadena.
  const PRE = new Set([1163, 265, 765, 1061, 1159]), SUMFCO = new Set([765, 1061, 141]);
  const preOf = (S, q, codes) => S.tb.filter(t => t.pre && t.on === q.id && t.trig.some(k => codes.includes(k)) && (!t.via || ((byId(S, t.via) || {}).hp > 0)));
  function preDmg(c, f, dm, codes) {
    const S = c.S, L = preOf(S, f, codes); if (!L.length || dm <= 0) return [[f, dm]];
    let x = dm;
    for (const t of L) {
      if (t.e[0] === 1163) x = Math.floor(x * t.e[1] / 100);
      else if (t.e[0] === 265) x = Math.max(0, x - c.R.int(t.e[1], Math.max(t.e[1], t.e[2] || t.e[1])));
    }
    const live = id => { const q = byId(S, id); return q && q.hp > 0 ? q : null };
    for (const t of L) if (t.e[0] === 765) {
      const w = live(t.via); if (!w || w === f) continue;
      c.ev.push({ k: 'intercept', to: w.id, from: f.id, v: x }); return [[w, x]];
    }
    for (const t of L) if (t.e[0] === 1061) {
      const grp = [], seen = new Set();
      for (const id of [t.via, ...S.tb.filter(u => u.pre && u.e[0] === 1061 && u.sid === t.sid && u.via === t.via).map(u => u.on)]) { const q = live(id); if (q && !seen.has(q.id)) { seen.add(q.id); grp.push(q) } }
      if (!grp.includes(f)) grp.push(f);
      if (grp.length < 2) break;
      const part = Math.floor(x / grp.length), out = grp.map(q => [q, part]); out.find(o => o[0] === f)[1] += x - part * grp.length;
      c.ev.push({ k: 'share', from: f.id, n: grp.length, v: x }); return out;
    }
    return [[f, x]];
  }
  function healMul(S, q, x) { for (const t of preOf(S, q, ['H'])) if (t.e[0] === 1159) x = Math.floor(x * t.e[1] / 100); return x }
  // después del golpe: 1223 daña a los objetivos con un % del daño final que sufrió el portador · 2020 cura un % del daño
  // sufrido · 2973 cura un % del daño ocasionado (con disparador D, el daño del suceso)
  on([1223], (c, e) => {
    const t = c.tinfo; if (!t || !(t.v > 0)) return; const v = Math.floor(t.v * e[1] / 100); if (v <= 0) return;
    for (const [q] of targets(c, e)) { if (q.id[0] === 'f') damageFoe(c.S, q, v, 'trig', c.ev, null); else hurtAlly(c.S, q, v, c.ev, null, 'trig'); emit(c.S, q, ['D', 'XD'], { by: c.src.id, v }) }
  });
  on([2020, 2973], (c, e) => { const t = c.tinfo; if (!t || !(t.v > 0)) return; for (const [q] of targets(c, e)) healEnt(c, q, Math.floor(t.v * e[1] / 100), 'cura') });

  // --- contexto de un lanzamiento y ejecución de una lista de efectos ---
  function ctx(E, S, R, src, x, y, o) {
    const st0 = {}, p0 = {}; for (const q of ents(S)) { st0[q.id] = { ...stOf(q) }; p0[q.id] = { x: q.x, y: q.y } }
    return { E, S, R, src, x, y, from: { x: src.x, y: src.y }, g: o.g || { e: [], c: [] }, crit: !!o.crit, bo: o.bo || 0, ev: o.ev || [], moves: [], heal: 0, actG: false, hitAny: false,
      st0, p0, tele: o.tele || new Set(), moved: o.moved || new Set(), boom: o.boom || new Set(), once: o.once || {}, proj: o.proj || null, depth: o.depth || 0, only: o.only || null };
  }
  function run(c, ef) {
    for (const e of ef) {
      // [9]: copia del tooltip («solo cliente»). Excepción (S26): en un hechizo que invoca, la intercepción, el reparto y la
      // muerte programada de la invocación solo están en el tooltip (Mochila y Morral Animados: el monstruo no tiene hechizos)
      if (e[9] && !(SUMFCO.has(e[0]) && ef.some(x => !x[9] && SUMM.has(x[0])))) continue;
      if (!gate(c, e[5] || '')) continue;
      if (trg(e)) { addTrig(c, e, ef); continue }
      if (e[7]) { addDelay(c, e); continue }
      const h = HANDLERS[e[0]]; if (h) h(c, e); if (FX[e[0]] && e[4] && c.depth) buffEff(c, e);
      flush(c);
    }
    const { E, S } = c;
    for (const [f, eid, n, org] of c.moves) {
      if (f.hp <= 0) continue;
      const r = DCM.push(E.G, f, org.x, org.y, n, eid === 5, libre(S)), at = { x: f.x, y: f.y };
      if (r.moved) { setPos(S, f, r.x, r.y); c.moved.add(f.id); c.ev.push({ k: 'push', to: f.id, from: at, x: f.x, y: f.y, moved: r.moved, pull: eid === 6 }); emit(S, f, eid === 6 ? ['M', 'MA'] : ['M']) }
      if (r.rest > 0) {
        const pd = DCM.pushDamage(E.lvl, stats(S, true).a.pd, S.pr, r.rest), other = ents(S).find(q => q !== f && q.x === r.bx && q.y === r.by);
        if (f.id[0] === 'f') damageFoe(S, f, pd.main, 'push', c.ev, null); else hurtAlly(S, f, pd.main, c.ev, null, 'push');
        c.ev.push({ k: 'collide', to: f.id, v: pd.main, with: other ? other.id : 'obst' });
        if (pd.main > 0) emit(S, f, ['PD', 'D', 'XD'], { by: c.src.id, v: pd.main });
        if (other && pd.hit > 0) { if (other.id[0] === 'f') damageFoe(S, other, pd.hit, 'push', c.ev, null); else hurtAlly(S, other, pd.hit, c.ev, null, 'push'); emit(S, other, ['XPD', 'D', 'XD'], { by: c.src.id, v: pd.hit }) }
      }
    }
    c.moves = [];
    if (c.heal > 0) {
      const w = c.src.id === 'h' ? S.hero : c.src, mx = w.id === 'h' ? S.hero.hpMax : w.sa.hp, h0 = w.hp;
      c.heal = healMul(S, w, c.heal); w.hp = Math.min(mx, h0 + c.heal); c.ev.push({ k: 'heal', to: w.id, v: w.hp - h0, want: c.heal }); c.heal = 0;
      if (w.hp > h0) emit(S, w, ['H'], { v: w.hp - h0 });
    }
    flush(c);
  }
  // lanza el hechizo g (subhechizo) desde src centrado en (x,y); only: solo afecta a esa entidad
  function sub(c, src, x, y, g, sid, only) {
    const c2 = ctx(c.E, c.S, c.R, src, x, y, { g, ev: c.ev, tele: c.tele, moved: c.moved, boom: c.boom, once: c.once, proj: c.proj, depth: c.depth + 1, only: only || null }); c2.sid = sid; c2.tinfo = c.tinfo; c2.o = c.o;
    run(c2, g.e); c.hitAny = c.hitAny || c2.hitAny;
  }
  // efecto con duración de un subhechizo sobre ti (o debuff a los muñecos): se suma a los buffs como en el lanzamiento normal
  function buffEff(c, e) {
    const T = targets(c, e), me2 = T.some(([q]) => q.id === 'h'), foe = T.some(([q]) => q.id[0] === 'f');
    if (!me2 && !foe) return;
    const b = buffsOf({ e: [[e[0], e[1], e[2], e[3], e[4], me2 && foe ? 'C,A' : me2 ? 'C' : 'A', 'P1', 0]] });
    if (!hasB(b)) return;
    if (b.self.length || b.foe.length || b.boost.length) c.S.buffs.push({ b, left: b.dur, n: (c.E.data.sp[c.sid] || {}).n || 'Efecto', sid: 'sub' });
  }
  // --- bombas: explosión en cadena y muros ---
  // Al activar una bomba explotan también las bombas a 2 casillas o menos y las del mismo tipo unidas por un muro
  // (la cadena del juego, hechizos 13457…); cada una lanza su explosión con sus características y su combo y desaparece.
  function explode(c, q) {
    if (c.boom.has(q.id) || q.hp <= 0) return;
    const S = c.S, chain = [q]; c.boom.add(q.id);
    for (let i = 0; i < chain.length; i++) {
      const b = chain[i];
      for (const o of S.inv) if (o.bomb && o.hp > 0 && !c.boom.has(o.id) && o.owner === b.owner && (md(o, b) <= 2 || S.walls.some(w => (w.a === b.id && w.b === o.id) || (w.b === b.id && w.a === o.id)))) { c.boom.add(o.id); chain.push(o) }
    }
    for (const b of chain) {
      c.ev.push({ k: 'boom', to: b.id, combo: b.combo || 0, x: b.x, y: b.y });
      const g = subG(c.E.data, BOMB[b.mid].exp, b.gr); if (g) sub(c, b, b.x, b.y, g, BOMB[b.mid].exp);
      if (b.hp > 0) { b.hp = 0; c.ev.push({ k: 'gone', to: b.id }) }
    }
  }
  // muros: entre dos bombas del mismo tipo y del mismo dueño, en la misma fila o columna, a 2–7 casillas, si todas las
  // casillas de en medio son caminables (supuesto S19)
  function calcWalls(E, S) {
    const B = S.inv.filter(q => q.bomb && q.hp > 0), W = [];
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const p = B[i], q = B[j], d = md(p, q);
      if (p.mid !== q.mid || p.owner !== q.owner || (p.x !== q.x && p.y !== q.y) || d < 2 || d > WALL_MAX) continue;
      const ux = Math.sign(q.x - p.x), uy = Math.sign(q.y - p.y), cells = [];
      let ok = true; for (let k = 1; k < d; k++) { const x = p.x + ux * k, y = p.y + uy * k; if (!E.G.walk(x, y)) { ok = false; break } cells.push([x, y]) }
      if (ok) W.push({ mid: p.mid, a: p.id, b: q.id, cells });
    }
    return W;
  }
  // golpe de muro a una entidad (una vez por turno y muro, salvo al empezar su turno dentro)
  function wallHit(c, w, q, force) {
    const k = w.a + '|' + w.b + '|' + q.id, S = c.S;
    if (!force && S.wallHit[k] === S.turn) return; S.wallHit[k] = S.turn;
    const b = byId(S, w.a), g = b && subG(c.E.data, BOMB[w.mid].wall, b.gr); if (!g) return;
    c.ev.push({ k: 'wall', to: q.id, mid: w.mid });
    sub(c, b, q.x, q.y, g, BOMB[w.mid].wall, q.id);
  }
  // rehace los muros y golpea a quien quede dentro de un muro nuevo o haya entrado en uno
  function walls(c) {
    const S = c.S, old = new Set(S.walls.flatMap(w => w.cells.map(([x, y]) => w.a + w.b + ':' + x + ',' + y)));
    S.walls = calcWalls(c.E, S);
    for (const w of S.walls) for (const [x, y] of w.cells) {
      const q = entAt(S, x, y); if (!q || q.bomb) continue;
      if (!old.has(w.a + w.b + ':' + x + ',' + y) || c.moved.has(q.id)) wallHit(c, w, q);
    }
  }
  // --- glifos aura ---
  function auraCells(E, S, mk) {
    const f = mk.follow && byId(S, mk.follow); if (f && f.hp > 0) { mk.cx = f.x; mk.cy = f.y }
    mk.cells = DCM.zone(mk.zs, mk.cx, mk.cy, mk.cx, mk.cy - 1, E.G);
  }
  function auraHit(c, mk, q) { const g = subG(c.E.data, mk.sid, mk.gr); if (g) sub(c, c.S.hero, mk.cx, mk.cy, g, mk.sid, q.id) }
  // --- portales: red y proyección ---
  // Desde el portal de entrada se va al portal activo más cercano, de ahí al siguiente más cercano… y se sale por el último
  // (a igual distancia, el más antiguo). Bonus de daño y curas: valor del portal (2 %) × casillas recorridas entre portales (S17).
  const portalAt = (S, x, y) => S.portals.find(p => p.x === x && p.y === y && p.off <= 0);
  function network(S, p0) {
    const act = S.portals.filter(p => p.off <= 0); if (act.length < 2 || !act.includes(p0)) return null;
    const path = [p0], rest = act.filter(p => p !== p0); let dist = 0;
    while (rest.length) { const cur = path[path.length - 1]; rest.sort((a, b) => md(cur, a) - md(cur, b) || a.n - b.n); const nx = rest.shift(); dist += md(cur, nx); path.push(nx) }
    return { path, exit: path[path.length - 1], prev: path[path.length - 2], dist, bonus: (p0.b || 0) * dist };
  }
  const hasPortalFx = g => g.e.some(e => e[0] === 1181 || e[0] === 1182 || e[0] === 1183);

  // activa el hechizo de un glifo o trampa: centrado en la marca, o solo sobre «only» (glifo al empezar el turno de alguien)
  function trigger(E, S, mk, only, R, ev) {
    const g = subG(E.data, mk.sid, mk.gr); if (!g) return 0;
    const a = stats(S, false).a; let tot = 0;
    for (const e of g.e) {
      const [eid, lo, hi, , , mask, zs = 'P1', delay = 0] = e;
      if (delay || !isDmg(eid) || !mask.split(',').includes('A')) continue;
      const cells = only ? [[only.x, only.y, 0]] : DCM.zone(zs, mk.cx, mk.cy, me(S).x, me(S).y, E.G);
      for (const [x, y, dz] of cells) for (const f of S.foes) if (f.hp > 0 && f.x === x && f.y === y) {
        const d = stats(S, false, f).d; d.eh = f.eh || 0;
        const [el, dm] = roll(R, eid, lo, hi, a, d, false, false, g, 0, dz); damageFoe(S, f, dm, 'mk', ev, el); tot += dm;
        if (dm > 0) emit(S, f, dCodes(el, false, false, mk.k === 'trampa' ? ['DT'] : []), { by: 'h', v: dm });
      }
    }
    ev.push({ k: mk.k === 'trampa' ? 'trap' : 'glyph', n: mk.n, v: tot });
    return tot;
  }
  function traps(E, S, R, ev) {
    for (const mk of [...S.marks]) if (mk.k === 'trampa' && S.foes.some(f => f.hp > 0 && mk.cells.some(([x, y]) => x === f.x && y === f.y))) { S.marks.splice(S.marks.indexOf(mk), 1); trigger(E, S, mk, null, R, ev) }
  }
  function deaths(S, ev) {
    for (const f of S.foes) if (f.hp <= 0 && !f.dead) { f.dead = 1; ev.push({ k: 'dead', to: f.id }); emit(S, f, ['X']) }
    for (const q of S.inv) if (q.hp <= 0 && !q.dead) { q.dead = 1; ev.push({ k: 'dead', to: q.id }); emit(S, q, ['X']) }
  }

  // --- acciones ---
  // Al pisar un portal activo (con otro activo en el terreno) se sale por el portal de salida de la red: el movimiento
  // se corta ahí y los dos portales usados quedan desactivados hasta el final del turno.
  function move(E, S, x, y, R) {
    let p = pathTo(E, S, x, y); if (!p) return { ok: false, why: 'pm', ev: [] };
    const w = me(S), ev = [], lost = { pm: 0, pa: 0 };
    let cut = null;
    for (let k = 0; k < p.length; k++) { const pt = portalAt(S, p[k].x, p[k].y), nw = pt && network(S, pt); if (nw) { cut = nw; p = p.slice(0, k + 1); break } }
    let pm = S.pm, pa = S.pa, at = { x: w.x, y: w.y }; const from = at;
    for (const c of p) {
      const tk = tackleAt(E, S, at.x, at.y), esc = S.act ? 0 : S.hero.esc, pm2 = afterTackle(pm, esc, tk), pa2 = afterTackle(pa, esc, tk);
      lost.pm += pm - pm2; lost.pa += pa - pa2; pm = pm2 - 1; pa = pa2; at = c;
    }
    const used = Math.max(0, S.pm - pm - lost.pm);
    setPos(S, w, at.x, at.y); S.pm = pm; S.pa = pa; if (!S.act) S.pmUsed = (S.pmUsed || 0) + used;
    ev.push({ k: 'move', who: w.id, fx: from.x, fy: from.y, path: p.map(c => ({ x: c.x, y: c.y })), lostPm: lost.pm, lostPa: lost.pa });
    const c = ctx(E, S, R || seeded(S), w, at.x, at.y, { ev });
    // cada PM usado: «CCMPARR» en los buffs del que camina, «CMPARR» en los buffs que puso (Túnel de Fortuna, Agitación, Serenata…)
    for (let k = 0; k < used; k++) { emit(S, w, ['CCMPARR']); emit(S, w, ['CMPARR'], null, w.id); flush(c) }
    for (const q of p) for (const wl of S.walls) if (wl.cells.some(([cx, cy]) => cx === q.x && cy === q.y)) wallHit(c, wl, w);
    if (cut && !entAt(S, cut.exit.x, cut.exit.y)) {
      setPos(S, w, cut.exit.x, cut.exit.y); cut.path[0].off = Math.max(cut.path[0].off, 1); cut.exit.off = Math.max(cut.exit.off, 1);
      ev.push({ k: 'tp', who: w.id, x: w.x, y: w.y, portal: 1 });
      c.moved.add(w.id); walls(c);
      emit(S, w, ['PT']); for (const t of S.tb) if (t.trig.includes('CPT')) emit(S, byId(S, t.on), ['CPT']);
    }
    traps(E, S, c.R, ev); deaths(S, ev); flush(c); deaths(S, ev);
    return { ok: true, ev };
  }
  function cast(E, S, i, x, y, R) {
    const L = spells(E, S), o = L[i]; if (!o || o.sep) return { ok: false, why: 'sep', ev: [] };
    const w0 = why(E, S, o); if (w0) return { ok: false, why: w0, ev: [] };
    const src = me(S), from = { x: src.x, y: src.y };
    if (o.self) { x = from.x; y = from.y }
    const w1 = whyAt(E, S, o, x, y); if (w1) return { ok: false, why: w1, ev: [] };
    const g = o.g, sid = o.s.id, main = foeAt(S, x, y), cost = apCost(E, S, o);
    if (main) { const k = sid + '|' + main.i; S.usedT[k] = (S.usedT[k] || 0) + 1 }
    const a = stats(S, true).a, p = Math.min(100, Math.max(0, g.cc + (g.cc > 0 ? a.cc : 0))) / 100, crit = R.chance(p), ef = crit && g.c.length ? g.c : g.e;
    S.pa -= cost; S.used[sid] = (S.used[sid] || 0) + 1; if (g.int > 0) S.cd[sid] = g.int; if (E.pairOf[sid] && !S.lock.includes(E.pairOf[sid])) S.lock.push(E.pairOf[sid]);
    // proyección a través de un portal: el hechizo sale por el portal de salida y se aplica ahí, con su bonus
    let proj = null;
    if (!o.self && !hasPortalFx(g)) { const pt = portalAt(S, x, y), nw = pt && network(S, pt); if (nw) proj = nw }
    const cx = proj ? proj.exit.x : x, cy = proj ? proj.exit.y : y;
    const c = ctx(E, S, R, src, cx, cy, { g, crit, bo: boostOf(S, sid), proj });
    c.o = o; c.sid = sid; if (proj) c.from = { x: proj.prev.x, y: proj.prev.y };
    if (crit) emit(S, src, ['CC']);
    const z = ef.find(e => !e[7] && (isDmg(e[0]) || e[0] === 5 || e[0] === 6));
    let el0 = null; for (const e of ef) { if (e[0] in DMG) { el0 = DMG[e[0]]; break } if (e[0] in STEAL) { el0 = STEAL[e[0]]; break } }
    c.ev.push({ k: 'cast', who: src.id, sid, n: o.s.n, crit, x, y, cells: z ? DCM.zone(z[6] || 'P1', cx, cy, c.from.x, c.from.y, E.G).map(q => [q[0], q[1]]) : [], el: el0 });
    if (proj) c.ev.push({ k: 'proj', path: proj.path.map(q => [q.x, q.y]), bonus: proj.bonus });
    run(c, ef);
    if (proj) { // daños y curas finales del lanzador +2 % por proyección (3 turnos, acumulable 10 veces)
      const pe = (E.L.find(q => q && q.g && q.g.e.some(e => e[0] === 1181)) || {}).g, v = pe ? (pe.e.find(e => e[0] === 1171) || [0, 2])[1] : 2;
      if (S.buffs.filter(f => f.sid === 'portal').length < PORTAL_STACK) S.buffs.push({ b: { self: [['pF', v, '% daños finales (portal)']], foe: [], ap: 0, boost: [], dur: 3 }, left: 3, n: 'Portal', sid: 'portal' });
    }
    if (c.actG) for (const mk of S.marks) if (mk.k === 'glifo') for (const f of S.foes) if (f.hp > 0 && mk.cells.some(([gx, gy]) => gx === f.x && gy === f.y)) trigger(E, S, mk, f, R, c.ev);
    for (const mk of S.marks) if (mk.k === 'aura') auraCells(E, S, mk);
    walls(c); traps(E, S, R, c.ev); flush(c);
    const b = bEng(o);
    if (b && hasB(b) && !(E.states || []).includes(sid) && !g.e.some(e => e[0] === 1181)) {
      if (b.self.length || b.foe.length || b.boost.length) S.buffs.push({ b, left: b.dur, n: o.s.n, sid });
      c.ev.push({ k: 'buff', sid, n: o.s.n, b, dur: b.dur });
    }
    deaths(S, c.ev); flush(c); deaths(S, c.ev);
    return { ok: true, ev: c.ev, crit };
  }
  // turno de una invocación no controlada (y de las torretas): se acerca al muñeco vivo más cercano (si puede moverse) y lanza
  // sus hechizos de más daño por PA, con todos sus efectos (subhechizos incluidos)
  function invAI(E, S, q, R, ev) {
    const live = S.foes.filter(f => f.hp > 0); if (!live.length) return;
    const tg = live.slice().sort((p2, r2) => md(q, p2) - md(q, r2))[0];
    const sl = invSpells(E.data, E.data.inv[q.mid], E.lvl), hits = g => g.e.some(e => isDmg(e[0]) || ((e[0] === 1160 || e[0] === 792) && (subG(E.data, e[1], e[2]) || { e: [] }).e.some(x => isDmg(x[0]))));
    const sp = sl.filter(o => o.g.ap > 0 && hits(o.g)), rr = o => Math.max(1, o.g.r[1]);
    const need = sp.length ? Math.max(...sp.map(rr)) : 1;
    const mp = apStat(E, S, q, 'pm');
    if (md(q, tg) > need && mp > 0) {
      const R2 = DCM.reach(E.G, q, mp, libre(S)); let best = null, bs = (md(q, tg) - need) * 100;
      for (const [k, d] of R2) { const [cx, cy] = k.split(',').map(Number), sc = Math.max(0, md({ x: cx, y: cy }, tg) - need) * 100 + d; if (sc < bs) { best = [cx, cy]; bs = sc } }
      if (best) { const p = DCM.path(E.G, q, { x: best[0], y: best[1] }, libre(S), mp); setPos(S, q, best[0], best[1]); ev.push({ k: 'move', who: q.id, path: p || [{ x: q.x, y: q.y }], lostPm: 0, lostPa: 0 }) }
    }
    const d0 = stats(S, true, tg).d, Ls = sp.map(o => ({ o, e: Math.max(1, dmgG(o.g, q.sa, d0, true, 0, 0)) })).sort((x, y) => y.e / y.o.g.ap - x.e / x.o.g.ap);
    let ap = apStat(E, S, q, 'pa'); const used = {};
    for (const x of Ls) {
      const g = x.o.g, lim = Math.min(g.mpt || 99, g.int > 0 ? 1 : 99);
      while ((used[x.o.s.id] || 0) < lim && g.ap <= ap && tg.hp > 0 && md(q, tg) >= g.r[0] && md(q, tg) <= rr(x.o)) {
        ap -= g.ap; used[x.o.s.id] = (used[x.o.s.id] || 0) + 1;
        const crit = R.chance((g.cc || 0) / 100), ef = crit && g.c.length ? g.c : g.e;
        ev.push({ k: 'cast', who: q.id, sid: x.o.s.id, n: x.o.s.n, crit, x: tg.x, y: tg.y, cells: [[tg.x, tg.y]], el: null });
        const c = ctx(E, S, R, q, tg.x, tg.y, { g, crit, ev }); c.sid = x.o.s.id; run(c, ef); deaths(S, ev); flush(c);
      }
    }
  }
  function ctl(E, S, q, ev) {
    if (!S.act) S.heroPos = { x: S.hero.x, y: S.hero.y };
    S.act = q.id; S.pa = apStat(E, S, q, 'pa'); S.pm = apStat(E, S, q, 'pm'); S.used = {}; S.usedT = {};
    ev.push({ k: 'turn', who: q.id, ctl: 1 });
  }
  // máquina de turnos: tu turno (y el de tus invocaciones controladas) → invocaciones no controladas y fijas (torretas) →
  // cada muñeco (inicio de su turno: glifos, glifos aura y muros; el poutch no actúa y pasa) → fin de la ronda (duraciones,
  // recargas, portales) → tu turno (glifos aura, y tus bombas ganan combo: Encendimiento)
  const plays = (E, q) => q.hp > 0 && !q.bomb && !q.pl && (E.ctl && !q.fixed);
  function end(E, S, R) {
    const ev = [];
    const c0 = tctx(E, S, R, ev);
    if (!S.act) { emit(S, S.hero, ['TE']); flush(c0); deaths(S, ev) } // fin de tu turno
    const alive = S.inv.filter(q => plays(E, q)), nx = S.act ? alive.findIndex(q => q.id === S.act) + 1 : 0;
    if (nx < alive.length) { ctl(E, S, alive[nx], ev); return { ok: true, ev } }
    if (S.act) { S.act = null; S.heroPos = null }
    delete S.hero.st[TURN_ST];
    for (const q of S.inv) if (q.hp > 0 && !q.bomb && !q.pl && (!E.ctl || q.fixed)) { ev.push({ k: 'turn', who: q.id }); invAI(E, S, q, R, ev); deaths(S, ev) }
    for (const f of S.foes) {
      if (f.hp <= 0) continue;
      ev.push({ k: 'turn', who: f.id });
      emit(S, f, ['TB']); flush(c0); deaths(S, ev); if (f.hp <= 0) continue;
      for (const mk of S.marks) if (mk.k === 'glifo' && mk.cells.some(([x, y]) => x === f.x && y === f.y)) trigger(E, S, mk, f, R, ev);
      startTurn(E, S, R, f, ev);
      deaths(S, ev); flush(c0); deaths(S, ev);
      if (f.hp > 0) { emit(S, f, ['TE']); flush(c0); deaths(S, ev) }
      if (f.hp > 0) ev.push({ k: 'pass', who: f.id, pa: apStat(E, S, f, 'pa'), pm: apStat(E, S, f, 'pm') });
    }
    S.marks = S.marks.filter(mk => mk.left < 0 || --mk.left > 0); S.shs = S.shs.filter(q => --q.left > 0);
    for (const p of S.portals) if (p.off > 0) p.off--;
    S.turns.push(S.dT); ev.push({ k: 'round', n: S.turn, v: S.dT });
    S.buffs = S.buffs.filter(f => f.left < 0 || --f.left > 0);
    S.apm = (S.apm || []).filter(m => m.left < 0 || --m.left > 0);
    for (const k in S.cd) if (S.cd[k] > 0) S.cd[k]--;
    for (const q of [S.hero, ...S.inv, ...S.foes]) for (const k of Object.keys(stOf(q))) { const l = q.st[k]; if (l > 0) { if (l <= 1) delSt(S, q, +k, ev); else q.st[k] = l - 1 } }
    flush(c0); deaths(S, ev);
    S.tb = S.tb.filter(t => t.left < 0 || --t.left > 0);
    S.turn++; S.dT = 0; S.pa = apStat(E, S, S.hero, 'pa'); S.pm = apStat(E, S, S.hero, 'pm'); S.used = {}; S.usedT = {}; S.pmUsed = 0;
    S.hero.st[TURN_ST] = -1;
    ev.push({ k: 'turn', who: 'h', n: S.turn });
    delayed(E, S, R, ev); flush(c0);
    emit(S, S.hero, ['TB']); flush(c0);
    startTurn(E, S, R, S.hero, ev);
    bombTurn(E, S, R, ev);
    deaths(S, ev); flush(c0); deaths(S, ev);
    return { ok: true, ev };
  }
  // Encendimiento: cada bomba gana 2 combos al principio de cada turno de su invocador
  function bombTurn(E, S, R, ev) {
    const enc = subG(E.data, ENCENDIDO, 1), cg = subG(E.data, COMBO, 1);
    for (const q of S.inv) if (q.bomb && q.hp > 0 && !q.pl) {
      const c = ctx(E, S, R, q, q.x, q.y, { g: enc || { e: [] }, ev }); if (enc) run(c, enc.e);
      if (cg) for (let k = 0; k < 2; k++) sub(c, q, q.x, q.y, cg, COMBO);
    }
  }
  // inicio del turno de una entidad: glifos aura que la cubren y muros en los que esté
  function startTurn(E, S, R, q, ev) {
    const c = ctx(E, S, R, S.hero, q.x, q.y, { ev });
    for (const mk of S.marks) if (mk.k === 'aura') { auraCells(E, S, mk); if (mk.cells.some(([x, y]) => x === q.x && y === q.y)) auraHit(c, mk, q) }
    for (const w of S.walls) if (w.cells.some(([x, y]) => x === q.x && y === q.y)) wallHit(c, w, q, true);
  }
  // aplica una acción. R: generador (por defecto, el de la semilla del estado)
  function apply(E, S, a, R) {
    const r = R || seeded(S);
    const out = a.t === 'move' ? move(E, S, a.x, a.y, r) : a.t === 'cast' ? cast(E, S, a.i, a.x, a.y, r) : a.t === 'end' ? end(E, S, r) : { ok: false, why: 'accion', ev: [] };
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

  return { VERSION, create, apply, move, cast, end, preview, reach, pathTo, why, whyAt, spells, me, stats, shieldTot, seeded, forced, clone, HANDLERS, afterTackle, tackleAt, ent, ents, network, calcWalls, apCost, BOMB, apOf, apStat, APM,
    // piezas del turno para el multijugador (multi.js)
    _: { TURN_ST, tctx, flush, deaths, emit, delayed, startTurn, bombTurn, trigger, ctl, plays, invAI, delSt, stOf } };
});
