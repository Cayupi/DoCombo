// Modelos oficiales de clase (Ankama, uso autorizado con aviso en el pie) para el tablero de combate.
// Las hojas de sprites están en modelos/<clase>/ (stand_1/5 y aNNN_1/5, generadas desde el cliente de Dofus 3).
// Direcciones de Dofus: 1 = abajo-derecha, 3 = abajo-izquierda (espejo de 1), 5 = arriba-izquierda, 7 = arriba-derecha (espejo de 5).
// Uso: DCO.load(cls) una vez; DCO.svg(cls,key) devuelve el <foreignObject> con los pies en (0,0); DCO.play(cls,key,sid,dir) lanza la animación del hechizo.
(function (root) {
  const HAS = new Set([1]);
  const META = {}, ST = {};
  const base = 'modelos/';
  function load(cls) {
    if (!HAS.has(+cls) || META[cls]) return Promise.resolve(META[cls]);
    return fetch(base + cls + '/anims.json').then(r => r.json()).then(m => {
      META[cls] = m;
      for (const k of ['stand_1', 'stand_5']) { const i = new Image(); i.src = url(cls, k) }
      return m;
    }).catch(() => null);
  }
  const url = (cls, k) => base + cls + '/' + k + '.webp';
  const has = cls => !!META[cls];
  // dirección según el vector en el tablero (x,y de casillas); pantalla: X ∝ x-y, Y ∝ x+y
  function dirTo(fx, fy, tx, ty) {
    const sx = (tx - fx) - (ty - fy), sy = (tx - fx) + (ty - fy);
    if (!sx && !sy) return null;
    return sy >= 0 ? (sx >= 0 ? 1 : 3) : (sx < 0 ? 5 : 7);
  }
  function st(key) { return ST[key] || (ST[key] = { dir: 1, a: null, t0: 0 }) }
  function face(key, dir) { if (dir) st(key).dir = dir }
  function play(cls, key, sid, dir) {
    const m = META[cls]; if (!m) return 0;
    const s = st(key); if (dir) s.dir = dir;
    const a = m.sp[sid]; if (!a) return 0;
    const k = a + '_' + (s.dir === 1 || s.dir === 3 ? 1 : 5), A = m.anims[k]; if (!A) return 0;
    s.a = k; s.t0 = performance.now();
    const i = new Image(); i.src = url(cls, k);
    return A.n * 1000 / m.fps;
  }
  function cur(cls, key) {
    const m = META[cls], s = st(key), side = s.dir === 1 || s.dir === 3 ? 1 : 5;
    if (s.a && m.anims[s.a] && performance.now() - s.t0 < m.anims[s.a].n * 1000 / m.fps) return { k: s.a, once: true, t0: s.t0 };
    s.a = null; return { k: 'stand_' + side, once: false, t0: 0 };
  }
  function svg(cls, key) {
    const m = META[cls]; if (!m) return '';
    const c = cur(cls, key), A = m.anims[c.k], s = st(key), K = m.k, flip = s.dir === 3 || s.dir === 7;
    const w = A.w * K, h = A.h * K, x = flip ? -(A.w - A.ox) * K : -A.ox * K, y = -A.oy * K;
    return `<foreignObject x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" style="overflow:visible;pointer-events:none"><div xmlns="http://www.w3.org/1999/xhtml" class="dco" data-c="${cls}" data-key="${key}" style="width:100%;height:100%;background:url(${url(cls, c.k)}) 0 0/${(A.c * w).toFixed(1)}px ${(Math.ceil(A.n / A.c) * h).toFixed(1)}px no-repeat;${flip ? 'transform:scaleX(-1);' : ''}"></div></foreignObject>`;
  }
  // un solo bucle mueve todas las hojas; si termina un hechizo vuelve al stand sin redibujar el tablero
  function tick(now) {
    for (const el of document.querySelectorAll('.dco')) {
      const cls = el.dataset.c, key = el.dataset.key, m = META[cls]; if (!m) continue;
      const c = cur(cls, key), A = m.anims[c.k], K = m.k;
      if (el.dataset.k !== c.k) {
        el.dataset.k = c.k;
        const fo = el.parentNode, flip = st(key).dir === 3 || st(key).dir === 7, w = A.w * K, h = A.h * K;
        fo.setAttribute('x', (flip ? -(A.w - A.ox) * K : -A.ox * K).toFixed(1)); fo.setAttribute('y', (-A.oy * K).toFixed(1));
        fo.setAttribute('width', w.toFixed(1)); fo.setAttribute('height', h.toFixed(1));
        el.style.backgroundImage = `url(${url(cls, c.k)})`; el.style.backgroundSize = `${(A.c * w).toFixed(1)}px ${(Math.ceil(A.n / A.c) * h).toFixed(1)}px`;
        el.style.transform = flip ? 'scaleX(-1)' : '';
      }
      let f = Math.floor((now - c.t0) * m.fps / 1000);
      f = c.once ? Math.min(A.n - 1, Math.max(0, f)) : ((f % A.n) + A.n) % A.n;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches && !c.once) f = 0;
      el.style.backgroundPosition = `${(-(f % A.c) * A.w * K).toFixed(1)}px ${(-Math.floor(f / A.c) * A.h * K).toFixed(1)}px`;
    }
    requestAnimationFrame(tick);
  }
  if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(tick);
  root.DCO = { load, has, svg, play, face, dirTo, HAS };
})(typeof window !== 'undefined' ? window : globalThis);
