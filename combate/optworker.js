/* DoCombo · Web Worker del optimizador de combate: corre el algoritmo genético (optcombate.js) fuera del hilo de la página
   para que el tablero y los botones sigan respondiendo. Mensajes: start {cfg, map, mk, data, o} · pause · resume · stop.
   Envía prog {gen, evals, bf, since, tr?} (tr = partida del mejor, solo cuando mejora) y, al parar, end {tr, m}. */
importScripts('motor.js?v=5', 'reglas.js?v=3', 'combate.js?v=7', 'optcombate.js?v=1');
let X = null, st = null, on = false, tm = 0;
const trace = () => { const tr = DCG.play(X, st.best, true); tr.g = st.best.slice(); return tr };
function loop() {
  if (!on || !st) return;
  const up = st.run(120);
  postMessage({ t: 'prog', gen: st.gen, evals: st.evals, bf: st.bf, since: st.since, tr: up ? trace() : null });
  tm = setTimeout(loop, 0);
}
onmessage = e => {
  const m = e.data;
  if (m.t === 'start') {
    try {
      const G = DCM.fromRows(m.mk, m.map);
      X = DCG.setup({ ...m.cfg, G, data: m.data }, m.o);
      st = DCG.ga(X, m.o);
      if (!st) { postMessage({ t: 'err', why: 'sin hechizos' }); return }
      on = true; postMessage({ t: 'prog', gen: 0, evals: st.evals, bf: st.bf, since: 0, tr: trace() }); tm = setTimeout(loop, 0);
    } catch (err) { postMessage({ t: 'err', why: String(err && err.message || err) }) }
  } else if (m.t === 'pause') { on = false; clearTimeout(tm) }
  else if (m.t === 'resume') { if (st && !on) { on = true; loop() } }
  else if (m.t === 'stop') {
    on = false; clearTimeout(tm);
    if (st && st.best) postMessage({ t: 'end', tr: trace(), m: DCG.measure(X, st.best, 100) });
  }
};
