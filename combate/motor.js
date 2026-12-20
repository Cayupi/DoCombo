/* DoCombo · motor táctico del combate (lógica pura, sin DOM).
   Coordenadas (x,y) de rejilla en rombo: la distancia entre casillas es |dx|+|dy|, «en línea» es dx=0 o dy=0 y
   «en diagonal» |dx|=|dy|. Los mapas del juego vienen por cellId (0..559, 20 pares de filas de 14) y se pasan a (x,y)
   con la conversión estándar de Dofus (MapPoint). El dibujo y la proyección isométrica son cosa del render.
   Tipos de casilla: 0 fuera del mapa, 1 caminable, 2 obstáculo (corta movimiento y visión), 3 foso (corta movimiento, deja ver).
   Se carga en el navegador (window.DCM) y en Node (require) para las pruebas. */
(function (root, factory) {
  const M = factory();
  if (typeof module === 'object' && module.exports) module.exports = M; else root.DCM = M;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MW = 14, MH = 20, NCELL = MW * MH * 2;
  const T = { VOID: 0, WALK: 1, BLOCK: 2, HOLE: 3 };
  const POS = new Array(NCELL), IDS = new Map();
  {
    let sx = 0, sy = 0, c = 0;
    for (let a = 0; a < MH; a++) {
      for (let b = 0; b < MW; b++, c++) { POS[c] = [sx + b, sy + b]; IDS.set((sx + b) + ',' + (sy + b), c) }
      sx++;
      for (let b = 0; b < MW; b++, c++) { POS[c] = [sx + b, sy + b]; IDS.set((sx + b) + ',' + (sy + b), c) }
      sy--;
    }
  }
  const key = (x, y) => x + ',' + y;
  const cellId = (x, y) => { const c = IDS.get(key(x, y)); return c === undefined ? -1 : c };
  const pos = id => POS[id] ? { x: POS[id][0], y: POS[id][1] } : null;
  const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

  // --- mapa ---
  // Rejilla genérica: lista de casillas {x,y,t}. Se construye desde mapas.js (filas de texto) o desde un mapa
  // del juego por cellId (docs/mapas/*.json). Lo demás del motor solo usa x,y y el tipo.
  function grid(def) {
    const t = new Map(), list = [];
    for (const c of def.cells) if (c.t) { t.set(key(c.x, c.y), c.t); list.push({ x: c.x, y: c.y, t: c.t }) }
    const type = (x, y) => t.get(key(x, y)) || T.VOID;
    return {
      id: def.id, n: def.n, cells: list, type,
      has: (x, y) => t.has(key(x, y)),
      walk: (x, y) => type(x, y) === T.WALK,
      blocksLos: (x, y) => type(x, y) === T.BLOCK,
      startA: def.startA || [], startB: def.startB || [],
    };
  }
  // mapas.js: g = filas de texto ('.' caminable, '#' obstáculo, '~' foso, 'R'/'B' inicio, ' ' fuera), me, fo
  const CH = { '.': T.WALK, R: T.WALK, B: T.WALK, '#': T.BLOCK, '~': T.HOLE };
  function fromRows(id, m) {
    const cells = [], A = [], B = [];
    m.g.forEach((row, y) => [...row].forEach((ch, x) => { const tt = CH[ch]; if (!tt) return; cells.push({ x, y, t: tt }); if (ch === 'R') A.push({ x, y }); if (ch === 'B') B.push({ x, y }) }));
    const me = m.me ? { x: m.me[0], y: m.me[1] } : A[0], fo = (m.fo || []).map(([x, y]) => ({ x, y }));
    return grid({ id, n: m.n, cells, startA: me ? [me, ...A.filter(p => p.x !== me.x || p.y !== me.y)] : A, startB: fo.length ? fo : B });
  }
  // mapa del juego: cells[cellId] = tipo, start.a/b = cellIds. Se invierte y (x, −y) para que la proyección
  // del render (X ∝ x−y, Y ∝ x+y) lo dibuje igual que el cliente (X ∝ x+y, Y ∝ x−y). Las distancias no cambian.
  function fromCellIds(def) {
    const cells = [], P = id => { const p = pos(id); return p && { x: p.x, y: -p.y } };
    (def.cells || []).forEach((tt, i) => { if (tt && POS[i]) cells.push({ x: POS[i][0], y: -POS[i][1], t: tt }) });
    const st = def.start || {};
    return grid({ id: def.id, n: def.n, cells, startA: (st.a || []).map(P).filter(Boolean), startB: (st.b || []).map(P).filter(Boolean) });
  }

  // --- movimiento ---
  // libre(x,y): la casilla se puede pisar (caminable y sin nadie). Movimiento en 4 direcciones, 1 PM por casilla.
  function reach(G, from, pm, libre) {
    const out = new Map([[key(from.x, from.y), 0]]);
    let fr = [[from.x, from.y]];
    for (let d = 1; d <= pm && fr.length; d++) {
      const nx = [];
      for (const [x, y] of fr) for (const [ux, uy] of DIRS) {
        const a = x + ux, b = y + uy, k = key(a, b);
        if (out.has(k) || !G.walk(a, b) || !libre(a, b)) continue;
        out.set(k, d); nx.push([a, b]);
      }
      fr = nx;
    }
    out.delete(key(from.x, from.y));
    return out;
  }
  // A*: devuelve la ruta [{x,y},…] sin la casilla de salida, o null. max = PM disponibles.
  function path(G, from, to, libre, max) {
    if (!G.walk(to.x, to.y) || !libre(to.x, to.y)) return null;
    const lim = max == null ? Infinity : max;
    if (dist(from, to) > lim) return null;
    const sk = key(from.x, from.y), tk = key(to.x, to.y);
    const g = new Map([[sk, 0]]), prev = new Map(), open = [[dist(from, to), 0, from.x, from.y, 0]];
    let seq = 0;
    while (open.length) {
      // montículo pequeño: el mapa tiene 560 casillas, basta con buscar el mínimo
      let bi = 0;
      for (let i = 1; i < open.length; i++) { const p = open[i], q = open[bi]; if (p[0] < q[0] || (p[0] === q[0] && (p[1] > q[1] || (p[1] === q[1] && p[4] < q[4])))) bi = i }
      const [, gc, x, y] = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      const k = key(x, y);
      if (gc > g.get(k)) continue;
      if (k === tk) break;
      for (const [ux, uy] of DIRS) {
        const a = x + ux, b = y + uy, nk = key(a, b), ng = gc + 1;
        if (ng > lim || !G.walk(a, b) || (nk !== tk && !libre(a, b))) continue;
        if (g.has(nk) && g.get(nk) <= ng) continue;
        g.set(nk, ng); prev.set(nk, k);
        const h = Math.abs(a - to.x) + Math.abs(b - to.y);
        if (ng + h <= lim) open.push([ng + h, ng, a, b, ++seq]);
      }
    }
    if (!g.has(tk)) return null;
    const out = [];
    for (let k = tk; k !== sk; k = prev.get(k)) { const [x, y] = k.split(',').map(Number); out.push({ x, y }) }
    return out.reverse();
  }

  // --- línea de visión ---
  // Recorre las casillas que cruza el segmento entre los centros (supercover). Cuando pasa justo por una esquina
  // solo se corta si las dos casillas de los lados tapan (supuesto S14). Tapan los obstáculos y las criaturas
  // (tapa(x,y)); ni la casilla de salida ni la de llegada cuentan.
  function lineCells(a, b) {
    const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y), sx = Math.sign(b.x - a.x), sy = Math.sign(b.y - a.y), out = [];
    let x = a.x, y = a.y, ix = 0, iy = 0;
    while (ix < dx || iy < dy) {
      const dec = (1 + 2 * ix) * dy - (1 + 2 * iy) * dx;
      if (dec === 0) { out.push({ x, y, corner: [[x + sx, y], [x, y + sy]] }); x += sx; y += sy; ix++; iy++ }
      else if (dec < 0) { x += sx; ix++ }
      else { y += sy; iy++ }
      out.push({ x, y });
    }
    return out.filter(c => c.corner || c.x !== b.x || c.y !== b.y);
  }
  function los(G, a, b, tapa) {
    const blk = (x, y) => G.blocksLos(x, y) || (tapa ? tapa(x, y) : false);
    for (const c of lineCells(a, b)) {
      if (c.corner) { if (c.corner.every(([x, y]) => blk(x, y))) return false; continue }
      if (blk(c.x, c.y)) return false;
    }
    return true;
  }

  // --- alcance ---
  // g: grado del hechizo {r:[min,max], rb, line, diag, los, free}; po: alcance extra.
  // Devuelve '' si se puede, o el motivo: 'rango', 'linea', 'casilla', 'ocupada', 'vision'.
  function rangeOf(g, po) { return [g.r[0], g.r[1] + (g.rb ? po || 0 : 0)] }
  function why(G, from, to, g, po, tapa, ocupada) {
    const dx = to.x - from.x, dy = to.y - from.y, dd = Math.abs(dx) + Math.abs(dy), [r0, r1] = rangeOf(g, po);
    if (!G.has(to.x, to.y)) return 'casilla';
    if (dd < r0 || dd > Math.max(r0, r1)) return 'rango';
    if (g.line || g.diag) { const ln = dx === 0 || dy === 0, dg = Math.abs(dx) === Math.abs(dy); if (!((g.line && ln) || (g.diag && dg))) return 'linea' }
    if (!G.walk(to.x, to.y)) return 'casilla';
    if (g.free && ocupada && ocupada(to.x, to.y)) return 'ocupada';
    if (g.los && dd > 0 && !los(G, from, to, tapa)) return 'vision';
    return '';
  }
  // casillas que se pintan al elegir un hechizo: ok = se puede lanzar, si no, motivo 'vision' u 'ocupada' (gris)
  function rangeCells(G, from, g, po, tapa, ocupada) {
    const out = [];
    for (const c of G.cells) {
      const w = why(G, from, c, g, po, tapa, ocupada);
      if (w === '' || w === 'vision' || w === 'ocupada') out.push({ x: c.x, y: c.y, ok: !w, w });
    }
    return out;
  }

  // --- zonas de efecto ---
  // z: zona del efecto ('P1', 'C2', 'X3', 'L4'…), (cx,cy) centro, (fx,fy) lanzador. Devuelve [[x,y,distanciaAlCentro]].
  function zone(z, cx, cy, fx, fy, G) {
    const has = G ? G.has : null;
    const sh = (z || 'P1')[0], [p1 = 0, p2 = 0] = (z || 'P1').slice(1).split(',').map(n => +n || 0), out = [];
    let ux = Math.sign(cx - fx), uy = Math.sign(cy - fy);
    if (Math.abs(cx - fx) >= Math.abs(cy - fy)) uy = 0; else ux = 0;
    if (!ux && !uy) uy = -1;
    const add = (x, y, dz) => { if (!has || has(x, y)) out.push([x, y, dz]) };
    if (sh === 'L' || sh === 'l') { for (let k = 0; k <= p1; k++) add(cx + ux * k, cy + uy * k, k); return out }
    if (sh === 'T' || sh === '-') { add(cx, cy, 0); for (let k = 1; k <= p1; k++) { add(cx + uy * k, cy + ux * k, k); add(cx - uy * k, cy - ux * k, k) } return out }
    if (sh === 'V') { for (let k = 0; k <= p1; k++) for (let j = -k; j <= k; j++) add(cx + ux * k + uy * j, cy + uy * k + ux * j, k); return out }
    if (sh === 'U') { add(cx, cy, 0); for (let k = 1; k <= p1; k++) { add(cx + uy * k, cy + ux * k, k); add(cx - uy * k, cy - ux * k, k); add(cx + uy * k - ux, cy + ux * k - uy, k); add(cx - uy * k - ux, cy - ux * k - uy, k) } return out }
    if (sh === 'A' || sh === 'a') { for (const c of G ? G.cells : []) add(c.x, c.y, 0); return out }
    for (let x = cx - p1; x <= cx + p1; x++) for (let y = cy - p1; y <= cy + p1; y++) {
      const ax = Math.abs(x - cx), ay = Math.abs(y - cy), d = ax + ay; let ok;
      // Q = cruz sin el centro (las casillas «en contacto» con Q1) · # = diagonales sin el centro · + = diagonales
      // (comprobado con los datos: Turbina atrae 1/2/3 casillas en Q1/Q2/Q3 dentro de su cruz X3 hasta el centro)
      if (sh === 'X' || sh === 'Q') ok = (ax === 0 || ay === 0) && d <= p1 && d >= Math.max(p2, sh === 'Q' ? 1 : 0);
      else if (sh === '+' || sh === '#') ok = ax === ay && ax <= p1 && ax >= Math.max(p2, sh === '#' ? 1 : 0);
      else if (sh === 'G') ok = Math.max(ax, ay) <= p1;
      else if (sh === 'O') ok = d === p1;
      else if (sh === 'P') ok = d === 0;
      else ok = d <= p1 && d >= p2;
      if (ok) add(x, y, sh === 'G' ? Math.max(ax, ay) : d);
    }
    // zona sin su centro (anillos, cruces que empiezan en 1…): la pérdida por distancia empieza en el primer anillo,
    // así que una cible al contacto recibe el daño entero (comportamiento observado en DoPoutch, igual que en el juego)
    if (G) { const th = zone(z, cx, cy, fx, fy, null), lo = th.length ? Math.min(...th.map(q => q[2])) : 0; if (lo > 0) for (const q of out) q[2] -= lo }
    return out;
  }

  // --- empuje y atracción ---
  // Mueve a (p) n casillas alejándolo (away) o acercándolo al origen (ox,oy). Se para ante una casilla no caminable u ocupada.
  // Devuelve {x,y,moved,rest}: rest = casillas que faltaban al chocar (solo al empujar; dan daño de colisión).
  function push(G, p, ox, oy, n, away, libre) {
    let ux = Math.sign(p.x - ox), uy = Math.sign(p.y - oy);
    const diag = Math.abs(p.x - ox) === Math.abs(p.y - oy);
    if (!diag) { if (Math.abs(p.x - ox) > Math.abs(p.y - oy)) uy = 0; else ux = 0 }
    if (!away) { ux = -ux; uy = -uy }
    if (!ux && !uy) return { x: p.x, y: p.y, moved: 0, rest: 0 };
    let x = p.x, y = p.y, k = 0;
    for (; k < n; k++) {
      const a = x + ux, b = y + uy;
      if (!G.walk(a, b) || !libre(a, b)) break;
      // en diagonal tampoco se pasa entre dos casillas que cortan el paso
      if (ux && uy && (!G.walk(x + ux, y) || !libre(x + ux, y)) && (!G.walk(x, y + uy) || !libre(x, y + uy))) break;
      x = a; y = b;
    }
    const rest = away ? n - k : 0;
    return { x, y, moved: k, rest, bx: rest ? x + ux : null, by: rest ? y + uy : null };
  }
  // daño de empuje (supuesto S3): ⌊(nivel/2 + 32 + daño_empuje − res_empuje) × casillas_que_faltaban / 4⌋.
  // Lo recibe entero el empujado; la primera criatura contra la que choca recibe la mitad (supuesto S15).
  function pushDamage(lvl, pd, pr, rest) {
    const d = Math.max(0, Math.floor((lvl / 2 + 32 + (pd || 0) - (pr || 0)) * rest / 4));
    return { main: d, hit: Math.floor(d / 2) };
  }

  return { T, NCELL, key, cellId, pos, dist, grid, fromRows, fromCellIds, reach, path, lineCells, los, rangeOf, why, rangeCells, zone, push, pushDamage };
});
