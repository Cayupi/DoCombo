// Modelos oficiales de clase (Ankama, uso autorizado con aviso en el pie) dibujados EN VIVO con WebGL,
// pieza por pieza en cada fotograma, como el cliente de Dofus 3 (sin hojas de sprites prerenderizadas).
// Datos (scripts/pack4.py, sacados del cliente del usuario):
//   modelos/c/<clase>.json  {fps, m|f:{s:[skins], c:[colores]}, an:{stand:'bundle/Anim',...}, sp:{hechizo:[pasos]}}
//   modelos/g/<id>.json|.dat.gz|.webp  mallas (skins s<id> y huesos)   modelos/a/<bundle>/<Anim>_<dir>.bin.gz  animaciones
//   modelos/fx.json  {fx:{gfx:[dirs]}}
// Capas: el tablero SVG (#cbd) -> lienzo WebGL (personajes y efectos) -> SVG frontal (#cbdf) con lo que va delante.
// Direcciones de Dofus: 1 abajo-derecha, 3 abajo-izquierda (espejo de 1), 5 arriba-izquierda, 7 arriba-derecha (espejo de 5).
// Uso: await DCO.load(cls,sexo); DCO.bind(key,cls,sexo); DCO.svg(key) deja un ancla en el tablero;
//      tras pintar el tablero, DCO.after(svg); await DCO.cast(key,sid,dir,{at,me}); DCO.state(key,'walk'|'run'|'hit'|'die'|null).
(function (root) {
  const HAS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 21]);
  const MON = new Set([431]); // monstruos con modelo (huesos con malla propia): 431 Poutch Ingball
  const base = 'modelos/';
  const K = 0.44; // unidades del mundo -> unidades del tablero SVG
  const JC = {}, DATA = {}, PK = {}, ST = {}, LIVE = [], TX = {};
  let FXI = null, GL = null, BOARD = null, FRONT = null, CV = null, GEN = 0, CUR = null;
  const RMQ = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : null, RM = () => !!(RMQ && RMQ.matches);
  const now = () => performance.now();
  const getJ = (u, g = GEN) => JC[u] || (JC[u] = fetch(base + u).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json() }).then(j => (g === GEN && (DATA[u] = j), j)));
  // binarios comprimidos con gzip (.gz): se descomprimen en el navegador si el servidor no lo ha hecho ya
  async function getB(u) {
    const r = await fetch(base + u); if (!r.ok) throw new Error(u + ' ' + r.status);
    const ab = await r.arrayBuffer(), h = new Uint8Array(ab, 0, 2);
    if (h[0] !== 0x1f || h[1] !== 0x8b) return ab;
    return new Response(new Blob([ab]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  const getG = (u, g = GEN) => JC[u] || (JC[u] = getB(u).then(b => (g === GEN && (DATA[u] = b), b)));
  // binario de animación del cliente: u16 nFrames, nSlots, nLabels, ?; etiquetas; tabla de offsets; registros por ranura
  function parseAnim(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf), n = dv.getUint16(0, true), nl = dv.getUint16(4, true);
    let p = 8, shot = null;
    for (let k = 0; k < nl; k++) { const fr = dv.getUint16(p, true), L = u8[p + 2]; if (String.fromCharCode(...u8.subarray(p + 3, p + 3 + L)) === 'SHOT' && shot == null) shot = fr; p += 3 + L }
    let q0 = -1; for (let q = 8; q < 8 + 64 * Math.max(1, nl) + 64 && q + 4 <= buf.byteLength; q++) if (dv.getUint32(q, true) === q + 4 * n) { q0 = q; break }
    if (q0 < 0) throw new Error('anim');
    const off = []; for (let i = 0; i < n; i++) off.push(dv.getUint32(q0 + 4 * i, true));
    const f = [];
    for (let i = 0; i < n; i++) {
      let q = off[i]; const end = i + 1 < n ? off[i + 1] : buf.byteLength, recs = [];
      while (q < end) {
        const idx = dv.getUint16(q, true), fl = dv.getUint16(q + 2, true); q += 4;
        let g = -1, s = -1, x = 0, col = null, m = null, add = null;
        if (fl & 0x21) { g = dv.getInt16(q, true); s = dv.getInt16(q + 2, true); x = dv.getUint32(q + 4, true); q += 8 }
        if (fl & 0x04) { col = [u8[q] / 127, u8[q + 1] / 127, u8[q + 2] / 127, u8[q + 3] / 127]; q += 4 }
        if (fl & 0x08) { add = [dv.getInt8(q) / 127, dv.getInt8(q + 1) / 127, dv.getInt8(q + 2) / 127, dv.getInt8(q + 3) / 127]; q += 4 }
        if (fl & 0x10) { m = []; for (let k = 0; k < 6; k++) m.push(dv.getFloat32(q + 4 * k, true)); q += 24 }
        recs.push([idx, fl, g, s, x, col, m, add]);
      }
      f.push(recs);
    }
    const o = { n, f }; if (shot != null) o.shot = shot; return o;
  }
  const timeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);

  // ---------- WebGL ----------
  function glInit() {
    if (GL !== null) return GL;
    GL = false;
    if (typeof document === 'undefined') return GL;
    const c = document.createElement('canvas');
    const o = { alpha: true, premultipliedAlpha: true, antialias: true };
    const gl = c.getContext('webgl2', o) || c.getContext('webgl', o);
    if (!gl) return GL;
    const vs = `attribute vec2 p;attribute vec2 uv;attribute vec4 c;attribute vec4 d;uniform vec4 T;uniform vec2 R;varying vec2 t;varying vec4 k;varying vec4 e;
      void main(){gl_Position=vec4((T.x+p.x*T.z)/R.x*2.0-1.0,1.0-(T.y-p.y*T.w)/R.y*2.0,0.0,1.0);t=uv;k=c;e=d;}`;
    const fs = `precision mediump float;varying vec2 t;varying vec4 k;varying vec4 e;uniform sampler2D s;
      void main(){vec4 x=texture2D(s,t);float m=clamp(k.a+e.a,0.0,1.0);gl_FragColor=vec4(min(x.rgb*k.rgb+e.rgb*x.a,vec3(x.a))*m,x.a*m);}`; // color del clip: multiplicador k y desplazamiento e (colorTransform)
    const sh = (ty, src) => { const o = gl.createShader(ty); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o };
    try {
      const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr); gl.useProgram(pr);
      const L = n => gl.getAttribLocation(pr, n), buf = gl.createBuffer(), at = [[L('p'), 2, 0], [L('uv'), 2, 8], [L('c'), 4, 16], [L('d'), 4, 32]];
      for (const [l] of at) gl.enableVertexAttribArray(l);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      GL = { gl, c, buf, at, vb: null, uT: gl.getUniformLocation(pr, 'T'), uR: gl.getUniformLocation(pr, 'R'), w2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext };
      c.className = 'dcocv';
      c.style.cssText = 'position:absolute;pointer-events:none;z-index:1';
    } catch (e) { console.warn('DCO WebGL', e); GL = false }
    return GL;
  }
  // texturas: la imagen se decodifica fuera del hilo principal (createImageBitmap) y se sube a la GPU desde tick(),
  // como mucho una por fotograma, para que cargar los efectos de un hechizo no congele el combate
  const TXQ = [];
  function tex(u) {
    if (TX[u]) return TX[u];
    const T = TX[u] = { ok: false, t: null }, g0 = GEN;
    const done = im => { if (g0 === GEN) TXQ.push({ T, im }) };
    if (typeof createImageBitmap === 'function') fetch(base + u).then(r => r.ok ? r.blob() : Promise.reject(u)).then(b => createImageBitmap(b, { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' })).then(done).catch(() => old());
    else old();
    function old() { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => done(im); im.src = base + u }
    return T;
  }
  function upload(budget) { // sube texturas pendientes sin pasar de ~budget ms por fotograma (siempre al menos una)
    const t0 = now();
    while (TXQ.length && GL) {
      const { T, im } = TXQ.shift(), { gl, w2 } = GL, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !(typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap)); // el ImageBitmap ya viene premultiplicado
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      const pot = n => (n & (n - 1)) === 0, mip = w2 || (pot(im.width) && pot(im.height));
      if (mip) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (im.close) im.close();
      T.t = t; T.ok = true; dirty = true; SIG = '';
      if (now() - t0 > budget) break;
    }
  }
  // dibujo: o bien un búfer ya subido (geometría cacheada) o vértices sueltos (retratos)
  function bindVB(vb) { const { gl, at } = GL; if (GL.vb === vb) return; gl.bindBuffer(gl.ARRAY_BUFFER, vb); for (const [l, n, o] of at) gl.vertexAttribPointer(l, n, gl.FLOAT, false, 48, o); GL.vb = vb }
  function drawArr(v) { const { gl } = GL; bindVB(GL.buf); gl.bufferData(gl.ARRAY_BUFFER, v instanceof Float32Array ? v : new Float32Array(v), gl.STREAM_DRAW); gl.drawArrays(gl.TRIANGLES, 0, v.length / 12) }
  // geometría de un fotograma (en coordenadas del modelo): se monta una vez y se queda en la GPU; cada fotograma
  // posterior solo cambia la posición/escala (uniforme T). ck distingue paquetes con distinto color/piezas
  const VBS = []; const PKID = new WeakMap(); let PKN = 0;
  function geo(A, f, ctx, ck) {
    const C = A._gc || (A._gc = {}), L = C[ck] || (C[ck] = []);
    if (L[f]) return L[f];
    ctx.out = []; build(A, f, ctx);
    const { gl } = GL;
    return (L[f] = ctx.out.filter(b => b.v.length).map(b => { const vb = gl.createBuffer(); bindVB(vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(b.v), gl.STATIC_DRAW); VBS.push(vb); return { tk: b.tk, vb, n: b.v.length / 12 } }));
  }
  const ckOf = pk => { let k = PKID.get(pk); if (!k) PKID.set(pk, k = 'p' + (++PKN)); return k };

  // ---------- datos ----------
  // malla: g/<id>.json (partes) + g/<id>.dat.gz (Float32 x,y | Uint16 u,v por vértice; Uint16 índices) + g/<id>.webp
  const GEO = {};
  function geomOf(id) {
    return GEO[id] || (GEO[id] = Promise.all([getJ('g/' + id + '.json'), getG('g/' + id + '.dat.gz')]).then(([g, b]) => {
      const dv = new DataView(b), V = new Float32Array(g.nv * 4);
      for (let i = 0; i < g.nv; i++) { const o = i * 12; V[i * 4] = dv.getFloat32(o, true); V[i * 4 + 1] = dv.getFloat32(o + 4, true); V[i * 4 + 2] = dv.getUint16(o + 8, true) / 65535; V[i * 4 + 3] = dv.getUint16(o + 10, true) / 65535 }
      g.V = V; g.I = new Uint16Array(b.slice(g.nv * 12, g.nv * 12 + g.ni * 2)); g.tk = 'g/' + id + '.webp'; if (GL) tex(g.tk);
      return g;
    }));
  }
  const AN = {};
  async function animOf(path, d) { // path 'bundle/Anim', d dirección
    const [b, a] = path.split('/'), k = path + '_' + d;
    const g0 = GEN;
    if (!AN[k]) AN[k] = Promise.all([geomOf(b), getG('a/' + b + '/' + a + '_' + d + '.bin.gz')]).then(([B, buf]) => { const A = parseAnim(buf); A.B = B; if (g0 === GEN) DATA['A' + k] = A; return A });
    return AN[k];
  }
  const animNow = (path, d) => DATA['A' + path + '_' + d] || null;

  // monstruo: c/m<hueso>.json {fps, an}; sus piezas están en el propio hueso (sin skins ni colores)
  function loadMon(bone) {
    const id = 'm' + bone;
    if (!glInit()) return Promise.resolve(null);
    if (PK[id]) return Promise.resolve(PK[id]);
    return (PK['p' + id] || (PK['p' + id] = (async () => {
      const [C] = await Promise.all([getJ('c/' + id + '.json'), FXI ? null : getJ('fx.json').then(j => (FXI = j)).catch(() => null)]); C.sp = C.sp || {};
      const core = ['stand', 'walk', 'run', 'hit', 'die'].filter(k => C.an[k]);
      await Promise.all(core.flatMap(k => (C.an[k + 'D'] ? [C.an[k + 'D']] : [1, 5]).map(d => animOf(C.an[k], d).catch(e => { if (k === 'stand') throw e }))));
      return (PK[id] = { C, idx: {}, colors: null, fps: C.fps || 25 });
    })().catch(e => { console.warn('DCO', e); delete PK['p' + id]; return null })));
  }
  function bindMon(key, bone, sc) { const s = st(key); s.pk = PK['m' + bone] || null; s.sc = sc ? sc / 100 : 1; return !!s.pk }
  // invocaciones: c/inv.json {idMonstruo: [hueso, escala %]}
  const invLook = mid => getJ('c/inv.json').then(j => j[mid] || null).catch(() => null);
  function load(cls, sex) {
    sex = sex === 'f' ? 'f' : 'm'; const id = cls + '/' + sex;
    if (!HAS.has(+cls) || !glInit()) return Promise.resolve(null);
    if (CUR !== null && CUR !== +cls && !(root.DCO && root.DCO.multi)) unload(); // solo una clase en memoria (salvo en partidas online)
    CUR = +cls;
    if (PK[id]) return Promise.resolve(PK[id]);
    return (PK['p' + id] || (PK['p' + id] = (async () => {
      const [C] = await Promise.all([getJ('c/' + cls + '.json'), getJ('fx.json').then(j => (FXI = j)).catch(() => (FXI = { fx: {} }))]);
      const S = C[sex], G = await Promise.all(S.s.map(s => geomOf('s' + s)));
      const idx = {}; for (const g of G) for (const k in g.parts) idx[k] = g;
      const m = { C, idx, colors: S.c, fps: C.fps || 30 };
      const core = ['stand', 'walk', 'run', 'hit', 'die'].filter(k => C.an[k]);
      await Promise.all(core.map(k => C.an[k]).flatMap(p => [1, 5].map(d => animOf(p, d).catch(e => { if (p === C.an.stand) throw e; console.warn('DCO', e) }))));
      PK[id] = m; preFx(C); return m;
    })().catch(e => { console.warn('DCO', e); delete PK['p' + id]; return null })));
  }
  // efectos de los hechizos de la clase: se cargan en segundo plano, de 4 en 4
  function preFx(C) {
    const g0 = GEN, Q = [];
    // primero las animaciones de ataque de cada hechizo (antes solo se pedían al lanzarlo: pausa de hasta 2,5 s), luego los efectos
    for (const P of Object.values(C.sp)) for (const p of P) if (p[0] === 'a' && C.an[p[1]]) for (const d of (C.an[p[1] + 'D'] ? [C.an[p[1] + 'D']] : [1, 5])) Q.push([C.an[p[1]], d]);
    for (const P of Object.values(C.sp)) for (const p of P) if (p[0] !== 'a') { const dirs = (FXI && FXI.fx[p[1]]) || []; for (const d of dirs) Q.push([p[1] + '/FX', d]) }
    const seen = new Set(), L = Q.filter(([a, d]) => !seen.has(a + d) && seen.add(a + d));
    const run = () => { if (g0 !== GEN || !L.length) return; const [a, d] = L.shift(); animOf(a, d).catch(() => null).then(run) };
    for (let i = 0; i < 4; i++) run();
  }
  // olvida todo (mallas, animaciones, texturas) al salir del simulador
  function unload() {
    GEN++; CUR = null;
    if (GL) { for (const k in TX) if (TX[k].t) GL.gl.deleteTexture(TX[k].t); const { gl } = GL; for (const b of VBS) gl.deleteBuffer(b); VBS.length = 0; GL.vb = null; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT) }
    for (const q of TXQ) if (q.im.close) q.im.close(); TXQ.length = 0; SIG = '';
    for (const o of [JC, DATA, PK, TX, GEO, AN]) for (const k in o) delete o[k];
    for (const k in ST) ST[k].pk = null;
    LIVE.length = 0; FXI = null; if (FRONT) FRONT.textContent = ''; dirty = false;
  }
  function bind(key, cls, sex) { const s = st(key); s.pk = PK[cls + '/' + (sex === 'f' ? 'f' : 'm')] || null; return !!s.pk }
  const has = key => !!(GL && ST[key] && ST[key].pk);
  function dirTo(fx, fy, tx, ty) {
    const sx = (tx - fx) - (ty - fy), sy = (tx - fx) + (ty - fy);
    if (!sx && !sy) return null;
    return sy >= 0 ? (sx >= 0 ? 1 : 3) : (sx < 0 ? 5 : 7);
  }
  function st(key) { return ST[key] || (ST[key] = { dir: 1, a: null, t0: 0, loop: null, pk: null }) }
  const side = d => (d === 1 || d === 3 ? 1 : 5), sideOf = (C, k, d) => C.an[k + 'D'] || side(d), flip = d => d === 3 || d === 7;
  function face(key, dir) { if (dir) st(key).dir = dir }
  function state(key, s) {
    const S = st(key); if (!S.pk) return 0;
    if (s === 'walk' || s === 'run') { S.loop = s; return 0 }
    if (!s) { S.loop = null; return 0 }
    const A = S.pk.C.an[s] && animNow(S.pk.C.an[s], sideOf(S.pk.C, s, S.dir)); if (!A) return 0;
    S.a = s; S.t0 = now(); S.hold = s === 'die';
    return A.n * 1000 / S.pk.fps;
  }
  // lanza la animación del hechizo y programa sus efectos (target en la casilla, caster sobre el lanzador, mark en el suelo)
  async function cast(key, sid, dir, pos) {
    const S = st(key), m = S.pk; if (!m) return { ms: 0, hit: 0 };
    if (dir) S.dir = dir;
    let plan = m.C.sp[sid] || m.C.sp[0] || []; if (!plan.length && m.C.an.atk) plan = [['a', 'atk', 0]]; // monstruo sin guion: su ataque genérico
    const a = plan.find(p => p[0] === 'a'), d = a ? sideOf(m.C, a[1], S.dir) : side(S.dir);
    const fxs = plan.filter(p => p[0] !== 'a').map(p => { const [ty, g, , ori] = p, dirs = (FXI && FXI.fx[g]) || []; const fd = ori && dirs.includes(S.dir) ? S.dir : (dirs.includes(0) ? 0 : dirs[0]); return fd == null ? null : { p, path: g + '/FX', fd } }).filter(Boolean);
    await timeout(Promise.all([a && m.C.an[a[1]] ? animOf(m.C.an[a[1]], d) : null, ...fxs.map(f => animOf(f.path, f.fd))]).catch(() => null), 2500);
    let ms = 0, hit = 0;
    const A = a && m.C.an[a[1]] && animNow(m.C.an[a[1]], d);
    if (A) { S.a = a[1]; S.t0 = now(); S.hold = false; ms = A.n * 1000 / m.fps; hit = (A.shot != null ? A.shot : A.n * .4) * 1000 / m.fps }
    const t = A ? hit : 0;
    for (const f of fxs) {
      const [ty, , , , strata] = f.p, at = ty === 'c' ? pos.me : pos.at; const F = at && animNow(f.path, f.fd); if (!F) continue;
      const life = F.n * 1000 / 30;
      LIVE.push({ path: f.path, d: f.fd, x: at[0], y: at[1], t0: now() + t, end: now() + t + life, bg: strata === 'background' || ty === 'm' });
      ms = Math.max(ms, t + life);
    }
    return { ms, hit };
  }
  function cur(key) {
    const S = st(key), m = S.pk, t = now();
    if (S.a && m.C.an[S.a]) {
      const A = animNow(m.C.an[S.a], sideOf(m.C, S.a, S.dir));
      if (A && (S.hold || t - S.t0 < A.n * 1000 / m.fps)) return { A, f: Math.min(A.n - 1, Math.max(0, Math.floor((t - S.t0) * m.fps / 1000))) };
    }
    S.a = null;
    const A = (S.loop && m.C.an[S.loop] && animNow(m.C.an[S.loop], sideOf(m.C, S.loop, S.dir))) || animNow(m.C.an.stand, sideOf(m.C, 'stand', S.dir));
    if (!A) return null;
    return { A, f: RM() ? 0 : Math.floor(t * m.fps / 1000) % A.n };
  }

  // ---------- montaje de un fotograma ----------
  const mul = (A, B) => [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3], A[0] * B[4] + A[1] * B[5] + A[4], A[2] * B[4] + A[3] * B[5] + A[5]];
  const frT = m => [m[0], m[1], m[3], m[4], m[2], m[5]];
  const intCol = n => [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  function frameList(A, f) { // estado acumulado por fotograma (cada ranura recuerda su último sprite, matriz y color)
    if (!A._s) {
      A._s = []; const slotRef = {}, refM = {}, refC = {};
      for (let k = 0; k < A.n; k++) {
        const draw = [];
        for (const [i, fl, g, s, x, col, m, add] of A.f[k]) {
          const ref = (fl & 0x21) ? (s >= 0 ? 's' + s : 'g' + g) : slotRef[i]; slotRef[i] = ref;
          if (m) refM[ref] = frT(m); if (col || add) { const o = refC[ref] || [1, 1, 1, 1, 0, 0, 0, 0]; refC[ref] = [...(col || o.slice(0, 4)), ...(add || o.slice(4))] } draw.push([i, ref, x]);
        }
        draw.sort((a, b) => a[0] - b[0]);
        A._s.push(draw.map(([, ref, x]) => [ref, x, ref && refM[ref], ref && refC[ref]]));
      }
    }
    return A._s[f];
  }
  function build(A, f, ctx) {
    const B = A.B, EX = B.ex || [], list = frameList(A, f);
    // ranuras animadas aparte: si su padre (x 2) las contiene, se dibujan en su sitio dentro del padre (orden del juego)
    ctx.active = new Map(); ctx.done = new Set();
    for (const d of list) if (d[0] && d[0][0] === 's' && d[2]) ctx.active.set(EX[+d[0].slice(1)], [d[2], d[3] || [1, 1, 1, 1, 0, 0, 0, 0]]);
    for (const [ref, x, M, tint] of list) {
      if (!ref || !M) continue; const t = tint || [1, 1, 1, 1, 0, 0, 0, 0];
      if (ref[0] === 's' && ctx.done.has(EX[+ref.slice(1)])) continue;
      if (ref[0] === 's') { const nm = EX[+ref.slice(1)], G = ctx.idx[nm] || (B.parts[nm] && B); ctx.done.add(nm); if (G) part(ctx, G, nm, M, [1, 1, 1], t, 0, x === 2) }
      else { const nm = 'sprite_' + ref.slice(1); if (B.parts[nm]) part(ctx, B, nm, M, [1, 1, 1], t, 0, false) }
    }
  }
  function part(ctx, G, nm, M, col, tint, depth, skip) {
    if (depth > 12) return; const p = G.parts[nm]; if (!p) return;
    const dl = p.dl; let ch = 0; const stk = [{ M, col, left: Infinity }];
    for (let k = 0; k < dl.length; k++) {
      const [sym, ent, t] = dl[k], top = stk[stk.length - 1], T = mul(top.M, t);
      if (sym < 0) mesh(ctx, G, p.ch[ch++], T, top.col, tint);
      else {
        const n2 = G.refs[sym]; let c = top.col;
        const mc = /^ColorGray_(\d+)_/.exec(n2); if (mc && ctx.colors) { const ci = ctx.colors[+mc[1] - 1]; if (ci != null) c = intCol(ci).map(v => v * 2) }
        if (skip && ctx.active.has(n2)) { // hijo animado aparte: se dibuja aquí con su propia matriz y se salta su subárbol
          if (!ctx.done.has(n2)) { const [M2, t2] = ctx.active.get(n2), G2 = ctx.idx[n2] || (G.parts[n2] && G); ctx.done.add(n2); if (G2) part(ctx, G2, n2, M2, [1, 1, 1], t2, depth + 1, false) }
          if (ent > 0) { for (let j = 1; j <= ent; j++) if (dl[k + j][0] < 0) ch++; for (let s = stk.length - 1; s > 0; s--) stk[s].left -= ent; k += ent }
        }
        else if (ent > 0) stk.push({ M: top.M, col: c, left: ent + 1 }); // los grupos no aplican su transformación (vértices ya colocados)
        else if (G.parts[n2]) part(ctx, G, n2, T, c, tint, depth + 1, false);
        else if (ctx.idx[n2]) part(ctx, ctx.idx[n2], n2, T, c, tint, depth + 1, false);
      }
      for (let s = stk.length - 1; s > 0; s--) stk[s].left--;
      while (stk.length > 1 && stk[stk.length - 1].left <= 0) stk.pop();
    }
  }
  function mesh(ctx, G, c, M, col, t) {
    if (!c) return; const [sv, , si, ic] = c, V = G.V, I = G.I;
    let b = ctx.out[ctx.out.length - 1]; if (!b || b.tk !== G.tk) ctx.out.push(b = { tk: G.tk, v: [] });
    const a = b.v, r = col[0] * t[0], g = col[1] * t[1], bl = col[2] * t[2], al = t[3], o0 = t[4] || 0, o1 = t[5] || 0, o2 = t[6] || 0, o3 = t[7] || 0;
    for (let k = 0; k < ic; k++) {
      const vi = (sv + I[si + k]) * 4, x = V[vi], y = V[vi + 1];
      a.push(M[0] * x + M[1] * y + M[4], M[2] * x + M[3] * y + M[5], V[vi + 2], V[vi + 3], r, g, bl, al, o0, o1, o2, o3);
    }
  }

  // ---------- capas y dibujo ----------
  function svg(key) { return has(key) ? `<g class="dco" data-key="${key}"></g>` : '' }
  function fxSvg() { return '' }
  // tras pintar el tablero: lo que va después del primer personaje pasa a la capa frontal, encima del lienzo
  let ANCS = [], LAY = null, SIG = '', RO = null, LAYT = 0;
  function after(svgEl) {
    BOARD = svgEl; if (!GL || !svgEl) return;
    const host = svgEl.parentNode; if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    if (GL.c.parentNode !== host) host.appendChild(GL.c);
    if (!FRONT || FRONT.parentNode !== host) {
      FRONT = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); FRONT.id = 'cbdf'; FRONT.setAttribute('aria-hidden', 'true');
      FRONT.style.cssText = 'position:absolute;pointer-events:none;z-index:2;overflow:visible'; host.appendChild(FRONT);
    }
    if (typeof ResizeObserver !== 'undefined' && (!RO || RO.el !== svgEl)) { if (RO) RO.disconnect(); RO = new ResizeObserver(() => { LAY = null }); RO.el = svgEl; RO.observe(svgEl); RO.observe(host) }
    FRONT.setAttribute('viewBox', svgEl.getAttribute('viewBox')); const par = svgEl.getAttribute('preserveAspectRatio'); par ? FRONT.setAttribute('preserveAspectRatio', par) : FRONT.removeAttribute('preserveAspectRatio');
    FRONT.textContent = ''; LAY = null; SIG = '';
    ANCS = [...svgEl.querySelectorAll('.dco')];
    const anc = ANCS[0]; if (!anc) return;
    let top = anc; while (top.parentNode !== svgEl) top = top.parentNode;
    for (let n = top.nextElementSibling; n; n = n.nextElementSibling) { FRONT.appendChild(n.cloneNode(true)); n.style.visibility = 'hidden' }
  }
  // medidas del tablero (fuerzan un cálculo de diseño): solo tras repintar el tablero, al cambiar de tamaño o desplazar,
  // y como red de seguridad cada medio segundo; antes se medía varias veces en cada fotograma
  function lay() {
    if (LAY && now() - LAYT < 500) return LAY;
    const s = BOARD, hp = s.parentNode, r = s.getBoundingClientRect(), hr = hp.getBoundingClientRect(), m = s.getScreenCTM(); if (!m) return null;
    const l = (r.left - hr.left - hp.clientLeft + hp.scrollLeft) + 'px', t = (r.top - hr.top - hp.clientTop + hp.scrollTop) + 'px', w = r.width + 'px', h = r.height + 'px';
    for (const e of [GL.c, FRONT]) if (e && (e.style.left !== l || e.style.top !== t || e.style.width !== w || e.style.height !== h)) Object.assign(e.style, { left: l, top: t, width: w, height: h });
    const old = LAY; LAY = { a: m.a, b: m.b, c: m.c, d: m.d, e: m.e - r.left, f: m.f - r.top, w: r.width, h: r.height }; LAYT = now();
    if (!old || old.a !== LAY.a || old.e !== LAY.e || old.f !== LAY.f || old.w !== LAY.w || old.h !== LAY.h) SIG = '';
    return LAY;
  }
  if (typeof addEventListener !== 'undefined') { const inv = () => { LAY = null }; addEventListener('resize', inv); addEventListener('scroll', inv, { capture: true, passive: true }); addEventListener('fullscreenchange', inv) }
  // posición de un ancla en unidades del tablero sin medir el diseño: se componen las transformaciones SVG de sus padres
  function userPos(el) {
    let x = 0, y = 0, sc = 1;
    for (let e = el; e && e !== BOARD; e = e.parentNode) {
      const tl = e.transform && e.transform.baseVal; if (!tl) continue;
      for (let i = tl.numberOfItems - 1; i >= 0; i--) { const m = tl.getItem(i).matrix, nx = m.a * x + m.c * y + m.e; y = m.b * x + m.d * y + m.f; x = nx; sc *= m.a }
    }
    return [x, y, sc];
  }
  let dirty = false;
  function render() {
    if (!GL || !BOARD || !BOARD.isConnected) return;
    const { gl, c } = GL, t = now();
    for (let i = LIVE.length - 1; i >= 0; i--) if (t >= LIVE[i].end) LIVE.splice(i, 1);
    const fx = LIVE.filter(L => t >= L.t0);
    const ancs = ANCS.filter(a => a.isConnected && ST[a.dataset.key] && ST[a.dataset.key].pk);
    if (!ancs.length && !fx.length) { if (dirty) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); dirty = false; SIG = '' } return }
    const Ly = lay(); if (!Ly) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(Ly.w * dpr), H = Math.round(Ly.h * dpr);
    // qué se va a dibujar; si nada cambió desde el último fotograma (los modelos van a 25-30 fps y la pantalla a 60+) no se repinta
    const acts = [], fxs = [];
    for (const a of ancs) { const k = a.dataset.key, S = ST[k], C = cur(k); if (!C) continue; const [x, y, sc] = userPos(a); acts.push({ S, C, x, y, sc }) }
    acts.sort((p, q) => p.y - q.y);
    for (const L of fx) { const F = animNow(L.path, L.d); if (F) fxs.push({ L, F, f: Math.min(F.n - 1, Math.floor((t - L.t0) * 30 / 1000)) }) }
    let sig = W + 'x' + H + '|' + TXQ.length;
    for (const o of acts) sig += '|' + ckOf(o.S.pk) + (o.C.A._id || (o.C.A._id = ++PKN)) + ':' + o.C.f + '@' + o.x.toFixed(1) + ',' + o.y.toFixed(1) + (flip(o.S.dir) ? 'f' : '') + o.sc;
    for (const o of fxs) sig += '|' + o.L.path + o.L.d + ':' + o.f + '@' + o.L.x + ',' + o.L.y;
    if (sig === SIG) return;
    SIG = sig;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); dirty = true;
    gl.uniform2f(GL.uR, W, H);
    const px = (x, y) => [(Ly.a * x + Ly.c * y + Ly.e) * dpr, (Ly.b * x + Ly.d * y + Ly.f) * dpr];
    let miss = false;
    const one = (A, f, ctx, ck, p, s, fl) => {
      gl.uniform4f(GL.uT, p[0], p[1], (fl ? -1 : 1) * K * s, K * s);
      for (const b of geo(A, f, ctx, ck)) { const T = TX[b.tk]; if (!T || !T.ok) { miss = true; continue } bindVB(b.vb); gl.bindTexture(gl.TEXTURE_2D, T.t); gl.drawArrays(gl.TRIANGLES, 0, b.n) }
    };
    const FXC = { idx: {}, colors: null }, sB = Ly.a * dpr;
    const fxOne = o => one(o.F, o.f, FXC, 'fx', px(o.L.x, o.L.y), sB, false);
    for (const o of fxs) if (o.L.bg) fxOne(o);
    for (const o of acts) one(o.C.A, o.C.f, { idx: o.S.pk.idx, colors: o.S.pk.colors }, ckOf(o.S.pk), px(o.x, o.y), sB * o.sc * (o.S.sc || 1), flip(o.S.dir));
    for (const o of fxs) if (!o.L.bg) fxOne(o);
    if (miss) SIG = ''; // falta una textura: se vuelve a pintar cuando llegue
  }
  // retrato para la fila de turnos: un fotograma quieto (mirando abajo-derecha) del modelo, encuadrado de medio cuerpo arriba
  const SNQ = [], SN = 128;
  function snap(key) { const m = ST[key] && ST[key].pk; if (!m || !GL) return Promise.resolve(null); return m.snapP || (m.snapP = new Promise(r => SNQ.push({ m, r }))) }
  function snapUrl(key) { const m = ST[key] && ST[key].pk; return (m && m.snapU) || null }
  function doSnaps() {
    if (!SNQ.length || !GL) return;
    const { gl, c } = GL;
    for (let i = SNQ.length - 1; i >= 0; i--) {
      const { m, r } = SNQ[i], A = animNow(m.C.an.stand, sideOf(m.C, 'stand', 1)); if (!A) continue;
      const ctx = { idx: m.idx, colors: m.colors, out: [] }; build(A, 0, ctx);
      if (!ctx.out.length || !ctx.out.every(b => TX[b.tk] && TX[b.tk].ok)) continue;
      let y1 = -1e9, y0 = 1e9; for (const b of ctx.out) for (let k = 1; k < b.v.length; k += 12) { y1 = Math.max(y1, b.v[k]); y0 = Math.min(y0, b.v[k]) }
      const show = (y1 - y0) * .6, lo = y1 - show; let x0 = 1e9, x1 = -1e9;
      for (const b of ctx.out) for (let k = 0; k < b.v.length; k += 12) if (b.v[k + 1] >= lo) { x0 = Math.min(x0, b.v[k]); x1 = Math.max(x1, b.v[k]) }
      const sc = Math.min(SN / (show * 1.06), SN / ((x1 - x0) * 1.06));
      c.width = SN; c.height = SN; gl.viewport(0, 0, SN, SN); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(GL.uR, SN, SN); gl.uniform4f(GL.uT, SN / 2 - sc * (x0 + x1) / 2, sc * (y1 + show * .03), sc, sc);
      for (const b of ctx.out) { gl.bindTexture(gl.TEXTURE_2D, TX[b.tk].t); drawArr(b.v) }
      const o = document.createElement('canvas'); o.width = o.height = SN; o.getContext('2d').drawImage(c, 0, 0);
      m.snapU = o.toDataURL('image/png'); SNQ.splice(i, 1); dirty = true; SIG = ''; r(m.snapU);
      break; // un retrato por fotograma: leer píxeles de la GPU detiene el dibujo
    }
  }
  function tick() {
    try { upload(4) } catch (e) { console.warn('DCO tex', e) }
    try { doSnaps() } catch (e) { console.warn('DCO snap', e) }
    try { render() } catch (e) { console.warn('DCO', e) }
    requestAnimationFrame(tick);
  }
  if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(tick);
  root.DCO = { invLook, snap, snapUrl, load, unload, bind, loadMon, bindMon, MON, has, svg, fxSvg, after, cast, state, face, dirTo, HAS };
})(typeof window !== 'undefined' ? window : globalThis);
