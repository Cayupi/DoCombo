/* DoCombo · optimizador sobre combates completos (lógica pura, sin DOM). Usa el motor de combate (DCC) y la geometría (DCM).
   Un algoritmo genético busca la mejor partida en el tablero: casilla de inicio, movimientos y hechizos con su casilla
   objetivo, turno a turno, jugando cada candidato con el motor real del Simulador (alcance, línea de visión, placaje,
   empujes, glifos, invocaciones, portales, recargas…). Los muñecos no actúan.
   - Genoma: [inicio?] + T bloques de L genes; cada gen son dos enteros (acción, elección).
     acción < nS → lanzar el hechizo X.S[acción]; nS → moverse; nS+1 → nada. La elección indica qué casilla, de una lista
     ordenada por cercanía a los muñecos (0 = la mejor según esa heurística); el gen que ya no se puede aplicar se salta.
   - Azar: tiradas medias y críticos repartidos según su probabilidad (difusión de error), así cada combo se evalúa igual
     siempre y el resultado se acerca a la esperanza. Al final se puede medir con azar real (mean de N combates).
   - Las invocaciones juegan solas (no controladas). */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const M = factory(isNode ? require('./combate.js') : root.DCC, isNode ? require('./motor.js') : root.DCM);
  if (isNode) module.exports = M; else root.DCG = M;
})(typeof self !== 'undefined' ? self : this, function (DCC, DCM) {
  'use strict';
  const md = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y);

  // azar «esperado»: jet medio y críticos por difusión de error (p = 0.3 → un crítico de cada tres o cuatro lanzamientos)
  function expR() {
    let acc = 0.5;
    return { int: (lo, hi) => Math.floor((lo + hi) / 2), chance: p => { acc += p; if (acc >= 1) { acc -= 1; return true } return false }, forced: true };
  }

  // cfg: la del Simulador (DCC.create) con G y data. o: {T, L, start:[{x,y}] casillas de inicio posibles, pick: elegir inicio}
  function setup(cfg, o) {
    o = o || {};
    const cfg2 = { ...cfg, ctl: false };
    const { E } = DCC.create(cfg2);
    const S = []; (E.L || []).forEach((q, i) => { if (q && !q.sep && q.g) S.push(i) });
    const T = Math.max(1, Math.min(10, o.T || 1));
    const minAp = Math.min(...S.map(i => E.L[i].g.ap || 1), 99);
    const L = Math.max(4, Math.min(40, o.L || Math.ceil(cfg.hero.pa / Math.max(1, minAp)) + Math.ceil((cfg.hero.pm || 0) / 2) + 3));
    const start = o.pick && o.start && o.start.length > 1 ? o.start : null;
    return { cfg: cfg2, S, nS: S.length, T, L, start, off: start ? 1 : 0, cache: new Map() };
  }
  const len = X => X.off + X.T * X.L * 2;

  // clave de posiciones (para la caché de casillas): quién está dónde
  const posKey = S => DCC.ents(S).map(q => q.x + ',' + q.y).join(';');
  function cacheGet(X, k, f) { let v = X.cache.get(k); if (v === undefined) { v = f(); if (X.cache.size > 50000) X.cache.clear(); X.cache.set(k, v) } return v }

  // casillas donde se puede lanzar el hechizo i (según alcance, línea y visión), ordenadas: muñecos vivos (el más cercano
  // primero), luego el resto por cercanía al muñeco vivo más próximo
  function castCells(X, E, S, i) {
    const o = E.L[i], w = DCC.me(S);
    if (o.self) return [{ x: w.x, y: w.y }];
    return cacheGet(X, 'c' + i + '|' + (S.act || 'h') + '|' + posKey(S), () => {
      const ent = DCC.ent(S), po = S.act ? 0 : S.hero.po, live = S.foes.filter(f => f.hp > 0), out = [];
      for (const c of E.G.cells) if (!DCM.why(E.G, w, c, o.g, po, ent, ent)) {
        const f = live.find(q => q.x === c.x && q.y === c.y), dn = live.length ? Math.min(...live.map(q => md(q, c))) : 0;
        out.push({ x: c.x, y: c.y, s: (f ? 0 : 1000) + (f ? md(w, c) : dn * 10 + md(w, c) / 100) });
      }
      out.sort((a, b) => a.s - b.s || a.y - b.y || a.x - b.x);
      return out;
    });
  }
  // casillas a las que se puede ir, ordenadas por cercanía al muñeco vivo más próximo (y luego más PM restantes)
  function moveCells(X, E, S) {
    return cacheGet(X, 'm' + S.pm + ',' + S.pa + '|' + posKey(S), () => {
      const live = S.foes.filter(f => f.hp > 0), out = [];
      for (const c of DCC.reach(E, S).values()) out.push({ x: c.x, y: c.y, s: (live.length ? Math.min(...live.map(q => md(q, c))) : 0) * 100 - c.pm });
      out.sort((a, b) => a.s - b.s || a.y - b.y || a.x - b.x);
      return out;
    });
  }

  // juega el genoma. trace: devuelve las acciones aplicadas (para verlas en el tablero) y un resumen por paso
  function play(X, g, trace, R) {
    const cfg = X.start ? { ...X.cfg, hero: { ...X.cfg.hero, ...X.start[g[0] % X.start.length] } } : X.cfg;
    const { E, S } = DCC.create(cfg);
    R = R || expR();
    const acts = trace ? [] : null, steps = trace ? [] : null, turns = [];
    let k = X.off, killT = 0;
    const alive = () => S.foes.some(f => f.hp > 0);
    for (let t = 0; t < X.T && alive(); t++) {
      const t0 = S.tot;
      for (let j = 0; j < X.L && alive(); j++, k += 2) {
        const a = g[k], b = g[k + 1];
        if (S.pa <= 0 && S.pm <= 0) break;
        let act = null;
        if (a < X.nS) {
          const i = X.S[a], o = E.L[i];
          if (DCC.why(E, S, o)) continue;
          const C = castCells(X, E, S, i); if (!C.length) continue;
          for (let n = 0; n < Math.min(3, C.length) && !act; n++) { const c = C[(b + n) % C.length]; if (!DCC.whyAt(E, S, o, c.x, c.y)) act = { t: 'cast', i, x: c.x, y: c.y } }
        } else if (a === X.nS) {
          if (S.pm <= 0) continue;
          const C = moveCells(X, E, S); if (!C.length) continue;
          const c = C[b % C.length]; act = { t: 'move', x: c.x, y: c.y };
        } else continue;
        if (!act) continue;
        const before = S.tot, pm0 = S.pm, on = act.t === 'cast' ? (S.foes.find(f => f.hp > 0 && f.x === act.x && f.y === act.y) || {}).i || 0 : 0, r = DCC.apply(E, S, act, R);
        if (!r.ok) continue;
        if (trace) { acts.push(act); steps.push({ t, act, n: act.t === 'cast' ? E.L[act.i].s.n : '', sid: act.t === 'cast' ? E.L[act.i].s.id : 0, i: act.i, x: act.x, y: act.y, dmg: S.tot - before, pa: S.pa, pm: S.pm, pm0, on, self: act.t === 'cast' && !!E.L[act.i].self }) }
      }
      if (!alive()) { killT = t + 1; turns.push(S.tot - t0); break }
      const r = DCC.apply(E, S, { t: 'end' }, R);
      turns.push(S.tot - t0);
      if (trace) acts.push({ t: 'end' });
      if (!r.ok) break;
      if (!alive()) { killT = t + 1; break }
    }
    // a igual daño, mejor matar antes: con todos los muñecos muertos, cada turno que sobra vale un 5 % del daño
    const fit = S.tot * (killT ? 1 + 0.05 * (X.T - killT) : 1);
    return trace ? { fit, tot: S.tot, acts, steps, turns, killT, hero: { x: cfg.hero.x, y: cfg.hero.y } } : fit;
  }

  // media con azar real: N combates con semillas distintas siguiendo las mismas acciones (las que ya no valgan se saltan)
  function measure(X, g, N) {
    const tr = play(X, g, true), cfg = X.start ? { ...X.cfg, hero: { ...X.cfg.hero, ...X.start[g[0] % X.start.length] } } : X.cfg, v = [];
    for (let n = 0; n < (N || 100); n++) {
      const { E, S } = DCC.create({ ...cfg, seed: 1 + n * 7919 });
      for (const a of tr.acts) { DCC.apply(E, S, a); if (!S.foes.some(f => f.hp > 0)) break }
      v.push(S.tot);
    }
    v.sort((a, b) => a - b);
    return { mean: v.reduce((s, x) => s + x, 0) / v.length, min: v[0], max: v[v.length - 1], p10: v[Math.floor(v.length * 0.1)], p90: v[Math.floor(v.length * 0.9)] };
  }

  // --- algoritmo genético ---
  const rnd = k => Math.floor(Math.random() * k);
  const choice = () => Math.min(63, Math.floor(-Math.log(1 - Math.random()) * 2.5)); // casi siempre una de las primeras casillas
  function randGene(X) { const r = Math.random(); return [r < 0.25 ? X.nS : r < 0.3 ? X.nS + 1 : rnd(X.nS), choice()] }
  function randG(X) {
    const g = [];
    if (X.off) g.push(rnd(X.start.length));
    for (let k = 0; k < X.T * X.L; k++) g.push(...randGene(X));
    return g;
  }
  // semillas: «lanzar lo que se pueda sobre el muñeco más cercano», con y sin acercarse primero
  function seeds(X) {
    const out = [];
    for (const mv of [0, 1, 2]) {
      const g = X.off ? [0] : [];
      for (let t = 0; t < X.T; t++) for (let j = 0; j < X.L; j++) {
        if (j < mv) g.push(X.nS, 0); else g.push((j + t) % X.nS, 0);
      }
      out.push(g);
    }
    return out;
  }
  function ga(X, o) {
    o = o || {};
    if (!X.nS) return null;
    const P = Math.max(20, Math.min(400, o.pop || 80)), N = len(X), G2 = N - X.off;
    let pop = seeds(X); while (pop.length < P) pop.push(randG(X));
    let fit = pop.map(g => play(X, g));
    const st = { gen: 0, since: 0, best: null, bf: -1, hist: [], evals: P };
    const track = () => { let up = false; for (let i = 0; i < P; i++) if (fit[i] > st.bf + 1e-9) { st.bf = fit[i]; st.best = pop[i].slice(); up = true } if (up) { st.since = 0; st.hist.push([st.gen, st.bf]) } return up };
    track();
    const tour = () => { let b = rnd(P); for (let k = 0; k < 2; k++) { const c = rnd(P); if (fit[c] > fit[b]) b = c } return pop[b] };
    // una generación: élite, cruce por bloques de turno o por punto, mutación de genes (acción o casilla), inserción y borrado
    st.step = () => {
      st.gen++; st.since++;
      const hot = st.since > 60, mut = (hot ? 3 : 1.2) / (X.T * X.L);
      const idx = [...pop.keys()].sort((i, j) => fit[j] - fit[i]), next = [st.best.slice(), pop[idx[1]].slice(), pop[idx[2]].slice()];
      while (next.length < P) {
        const p1 = tour(), p2 = tour();
        let ch;
        if (Math.random() < 0.8) {
          if (X.T > 1 && Math.random() < 0.5) { ch = p1.slice(); for (let t = 0; t < X.T; t++) if (Math.random() < 0.5) for (let k = X.off + t * X.L * 2, e = k + X.L * 2; k < e; k++) ch[k] = p2[k] }
          else { const c1 = X.off + 2 * rnd(G2 / 2), c2 = c1 + 2 * rnd((N - c1) / 2 + 1); ch = p1.slice(0, c1).concat(p2.slice(c1, c2), p1.slice(c2)) }
        } else ch = p1.slice();
        if (X.off && Math.random() < 0.1) ch[0] = rnd(X.start.length);
        for (let k = X.off; k < N; k += 2) if (Math.random() < mut) { const r = Math.random(); if (r < 0.45) ch[k + 1] = choice(); else if (r < 0.55) ch[k + 1] = (ch[k + 1] + 1) % 64; else { const q = randGene(X); ch[k] = q[0]; if (Math.random() < 0.5) ch[k + 1] = q[1] } }
        if (Math.random() < 0.3) { const x = X.off + 2 * rnd(G2 / 2), y = X.off + 2 * rnd(G2 / 2); [ch[x], ch[y]] = [ch[y], ch[x]]; [ch[x + 1], ch[y + 1]] = [ch[y + 1], ch[x + 1]] }
        if (Math.random() < 0.15) { const x = X.off + 2 * rnd(G2 / 2); ch.splice(x, 0, ...randGene(X)); ch.length = N }
        if (Math.random() < 0.1) { const x = X.off + 2 * rnd(G2 / 2); ch.splice(x, 2); ch.push(...randGene(X)) }
        next.push(ch);
      }
      pop = next; fit = pop.map(g => play(X, g)); st.evals += P;
      return track();
    };
    // hasta ms milisegundos de generaciones seguidas
    st.run = ms => { const t0 = Date.now(); let up = false; do { up = st.step() || up } while (Date.now() - t0 < ms); return up };
    return st;
  }

  return { setup, play, measure, ga, expR, castCells, moveCells, len };
});
