// Modelos oficiales de clase (Ankama, uso autorizado con aviso en el pie) para el tablero de combate.
// Hojas de sprites generadas desde el cliente de Dofus 3:
//   modelos/<clase>/<m|f>/{stand,walk,hit,die}_{1,5}.webp, aNNN_{1,5}.webp + anims.json {anims, sp:{hechizo:[pasos]}}
//   modelos/fx/<gfx>_<dir>.webp + fx.json  (efectos sobre el objetivo, el lanzador o las marcas)
// Direcciones de Dofus: 1 abajo-derecha, 3 abajo-izquierda (espejo de 1), 5 arriba-izquierda, 7 arriba-derecha (espejo de 5).
// Uso: await DCO.load(cls,sexo); DCO.svg(key) pinta al luchador con los pies en (0,0);
//      DCO.cast(key,sid,dir,{at:[X,Y],me:[X,Y]}) anima el hechizo y sus efectos; DCO.state(key,'walk'|'run'|'hit'|'die'|null).
(function (root) {
  const HAS = new Set([1]);
  const base = 'modelos/';
  let FX = null; const PK = {}, ST = {}, LIVE = [];
  const RM = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pre = u => { if (typeof Image !== 'undefined') { const i = new Image(); i.src = u } };
  function load(cls, sex) {
    sex = sex === 'f' ? 'f' : 'm'; const id = cls + '/' + sex;
    if (!HAS.has(+cls)) return Promise.resolve(null);
    if (PK[id]) return Promise.resolve(PK[id]);
    const fx = FX ? Promise.resolve(FX) : fetch(base + 'fx/fx.json').then(r => r.json()).then(j => (FX = j)).catch(() => (FX = {}));
    return Promise.all([fetch(base + id + '/anims.json').then(r => r.json()), fx]).then(([m]) => {
      m.dir = base + id + '/'; PK[id] = m;
      for (const k of ['stand_1', 'stand_5', 'walk_1', 'walk_5', 'run_1', 'run_5', 'hit_1', 'hit_5']) pre(m.dir + k + '.webp');
      return m;
    }).catch(() => null);
  }
  function bind(key, cls, sex) { const s = st(key); s.pk = PK[cls + '/' + (sex === 'f' ? 'f' : 'm')] || null; return !!s.pk }
  const has = key => !!(ST[key] && ST[key].pk);
  function dirTo(fx, fy, tx, ty) {
    const sx = (tx - fx) - (ty - fy), sy = (tx - fx) + (ty - fy);
    if (!sx && !sy) return null;
    return sy >= 0 ? (sx >= 0 ? 1 : 3) : (sx < 0 ? 5 : 7);
  }
  function st(key) { return ST[key] || (ST[key] = { dir: 1, a: null, t0: 0, loop: null, pk: null }) }
  const side = d => (d === 1 || d === 3 ? 1 : 5), flip = d => d === 3 || d === 7;
  function face(key, dir) { if (dir) st(key).dir = dir }
  // estado continuo (walk) o de una vez (hit, die); null vuelve al stand
  function state(key, s) {
    const S = st(key); if (!S.pk) return 0;
    if (s === 'walk' || s === 'run') { S.loop = s; return 0 }
    if (!s) { S.loop = null; return 0 }
    const k = s + '_' + side(S.dir), A = S.pk.anims[k]; if (!A) return 0;
    S.a = k; S.t0 = performance.now(); S.hold = s === 'die'; pre(S.pk.dir + k + '.webp');
    return A.n * 1000 / S.pk.fps;
  }
  // lanza la animación del hechizo y programa sus efectos (target en la casilla, caster sobre el lanzador, mark en el suelo)
  function cast(key, sid, dir, pos) {
    const S = st(key), m = S.pk; if (!m) return { ms: 0, hit: 0 };
    if (dir) S.dir = dir;
    const plan = m.sp[sid] || m.sp[0] || []; let ms = 0, hit = 0, t = 0;
    const a = plan.find(p => p[0] === 'a');
    if (a) {
      const k = a[1] + '_' + side(S.dir), A = m.anims[k];
      if (A) { S.a = k; S.t0 = performance.now(); S.hold = false; pre(m.dir + k + '.webp'); ms = A.n * 1000 / m.fps; hit = (A.shot != null ? A.shot : A.n * .4) * 1000 / m.fps }
    }
    t = a ? hit : 0;
    for (const p of plan) {
      if (p[0] === 'a') continue;
      const [ty, g, , ori, strata] = p, at = ty === 'c' ? pos.me : pos.at; if (!at) continue;
      const d = ori ? S.dir : 0, f = fxMeta(g, d); if (!f) continue;
      pre(base + 'fx/' + f.k + '.webp');
      const life = f.n * 1000 / FX.fps;
      LIVE.push({ k: f.k, x: at[0], y: at[1], t0: performance.now() + t, end: performance.now() + t + life, bg: strata === 'background' || ty === 'm', id: Math.random().toString(36).slice(2) });
      ms = Math.max(ms, t + life);
    }
    return { ms, hit: hit || 0 };
  }
  function fxMeta(g, d) {
    if (!FX || !FX.a) return null;
    for (const k of [g + '_' + d, g + '_0', g + '_1']) if (FX.a[k]) return Object.assign({ k }, FX.a[k]);
    return null;
  }
  function cur(key) {
    const S = st(key), m = S.pk, sd = side(S.dir), now = performance.now();
    if (S.a && m.anims[S.a]) { const A = m.anims[S.a]; if (S.hold || now - S.t0 < A.n * 1000 / m.fps) return { k: S.a, once: true, t0: S.t0, A } }
    S.a = null;
    const k = (S.loop && m.anims[S.loop + '_' + sd] ? S.loop : 'stand') + '_' + sd;
    return { k, once: false, t0: 0, A: m.anims[k] };
  }
  // sprite = <svg> anidado con viewBox sobre la hoja: Chrome no siempre repinta un <div> dentro de foreignObject
  const rows = A => Math.ceil(A.n / A.c);
  function fo(attrs, cls, data, url, A, K, fl) {
    return `<g ${attrs}${fl ? ' transform="scale(-1,1)"' : ''}><svg class="${cls}" ${data} x="${(-A.ox * K).toFixed(1)}" y="${(-A.oy * K).toFixed(1)}" width="${(A.w * K).toFixed(1)}" height="${(A.h * K).toFixed(1)}" viewBox="0 0 ${A.w} ${A.h}" preserveAspectRatio="none" overflow="hidden" style="pointer-events:none"><image href="${url}" width="${A.c * A.w}" height="${rows(A) * A.h}"/></svg></g>`;
  }
  function svg(key) {
    const S = st(key), m = S.pk; if (!m) return '';
    const c = cur(key);
    return fo('', 'dco', `data-key="${key}" data-k="${c.k}"`, m.dir + c.k + '.webp', c.A, m.k, flip(S.dir));
  }
  // efectos vivos: el tablero los vuelve a pintar en cada redibujado; el bucle añade los nuevos
  function fxSvg(bg) {
    const now = performance.now(); let h = '';
    for (const L of LIVE) if (L.bg === !!bg && now >= L.t0 && now < L.end) h += fxOne(L);
    return h;
  }
  function fxOne(L) { const A = FX.a[L.k]; return `<g class="dcofx" data-id="${L.id}" transform="translate(${L.x},${L.y})">${fo('', 'dcf', `data-id="${L.id}"`, base + 'fx/' + L.k + '.webp', A, FX.k, false)}</g>` }
  function pos(el, A, K, f) { el.setAttribute('viewBox', `${(f % A.c) * A.w} ${Math.floor(f / A.c) * A.h} ${A.w} ${A.h}`) }
  function tick(now) {
    try { step(now) } catch (e) { if (typeof console !== 'undefined') console.warn('DCO', e) }
    requestAnimationFrame(tick);
  }
  function step(now) {
    for (const el of document.querySelectorAll('.dco')) {
      const key = el.dataset.key, S = ST[key]; if (!S || !S.pk) continue;
      const m = S.pk, c = cur(key), A = c.A, K = m.k, fl = flip(S.dir); if (!A) continue;
      if (el.dataset.k !== c.k || el.dataset.fl !== String(fl)) {
        el.dataset.k = c.k; el.dataset.fl = String(fl);
        el.setAttribute('x', (-A.ox * K).toFixed(1)); el.setAttribute('y', (-A.oy * K).toFixed(1));
        el.setAttribute('width', (A.w * K).toFixed(1)); el.setAttribute('height', (A.h * K).toFixed(1));
        const im = el.querySelector('image'); im.setAttribute('href', m.dir + c.k + '.webp');
        im.setAttribute('width', A.c * A.w); im.setAttribute('height', rows(A) * A.h);
        fl ? el.parentNode.setAttribute('transform', 'scale(-1,1)') : el.parentNode.removeAttribute('transform');
      }
      let fr = Math.floor((now - c.t0) * m.fps / 1000);
      fr = c.once ? Math.min(A.n - 1, Math.max(0, fr)) : ((fr % A.n) + A.n) % A.n;
      if (RM() && !c.once) fr = 0;
      pos(el, A, K, fr);
    }
    if (FX && LIVE.length) {
      const bd = document.getElementById('cbd');
      for (let i = LIVE.length - 1; i >= 0; i--) {
        const L = LIVE[i], A = FX.a[L.k];
        let g = bd && bd.querySelector(`g.dcofx[data-id="${L.id}"]`);
        if (now >= L.end) { if (g) g.remove(); LIVE.splice(i, 1); continue }
        if (now < L.t0) continue;
        if (!g && bd) {
          const tmp = document.createElementNS('http://www.w3.org/2000/svg', 'g'); tmp.innerHTML = fxOne(L); g = tmp.firstChild;
          const tok = L.bg ? bd.querySelector('.tok') : null; tok ? bd.insertBefore(g, tok) : bd.appendChild(g);
        }
        if (g) pos(g.querySelector('.dcf'), A, FX.k, Math.min(A.n - 1, Math.floor((now - L.t0) * FX.fps / 1000)));
      }
    }
  }
  if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(tick);
  root.DCO = { load, bind, has, svg, fxSvg, cast, state, face, dirTo, HAS };
})(typeof window !== 'undefined' ? window : globalThis);
