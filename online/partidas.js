/* DoCombo · pantalla de partidas online (#partidas). Usa DCP (salas.js) y, de index.html, $, H, esc, clsIc y el simulador.
   Los textos de jugadores (apodos, nombres de sala) llevan data-noi18n para que el traductor no los toque. */
(function () {
'use strict';
const qs = new URLSearchParams(location.search);
const NET = DCP.net[qs.get('net') === 'local' ? 'local' : 'supabase'];
const ls = { get(k) { try { return localStorage.getItem(k) } catch (e) { return null } }, set(k, v) { try { localStorage.setItem(k, v) } catch (e) {} } };
const ss = { get(k) { try { return sessionStorage.getItem(k) } catch (e) { return null } }, set(k, v) { try { sessionStorage.setItem(k, v) } catch (e) {} }, del(k) { try { sessionStorage.removeItem(k) } catch (e) {} } };
// identidad por pestaña (sobrevive a recargar: así se vuelve a la partida) y del navegador (la expulsión vale para él)
const ME = ss.get('docombo-me') || DCP.uid(); ss.set('docombo-me', ME);
const DEV = ls.get('docombo-dev') || DCP.uid(); ls.set('docombo-dev', DEV);
const SAVE = 'docombo-sala', PREP_S = 60; // PREP_S: segundos de la fase de colocación
const P = { dir: null, cards: {}, mode: 0, ch: null, S: null, host: false, lid: null, gone: {}, hostSeen: 0, launched: 0, msg: '', timer: null, joinT: null, RQ: [], PQ: [] };
const el = id => document.getElementById(id);
const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const MN = m => m + 'v' + m;
const TEAM = { b: 'Equipo azul', r: 'Equipo rojo' };
const TTN = t => t ? t + ' s por turno' : 'Sin límite de tiempo';
const WHY = { gone: 'La partida ya no existe.', ban: 'El anfitrión te expulsó de esta sala.', play: 'La partida ya empezó.', full: 'La sala está llena.', team: 'Ese equipo ya está completo.', pw: 'Clave incorrecta o la sala ya no existe.', close: 'El anfitrión cerró la sala.', kick: 'El anfitrión te expulsó de la sala.', net: 'No se pudo conectar con el servidor de partidas. Prueba de nuevo en un momento.' };
const nk = () => DCP.nick(el('pnick') ? el('pnick').value : ls.get('docombo-nick'));
const X = () => window.DCHOST || {}, HD = () => X().H;
const myCls = () => el('pcls') ? +el('pcls').value : +((el('clase') || {}).value || 8);
const clsName = id => { const c = HD() && HD().clases.find(c => c.id == id); return c ? c.n : '' };
const ico = (id, sz) => X().clsIc ? `<span class="cico" style="width:${sz}px;height:${sz}px;background-size:${sz * 5}px ${sz * 4}px;${X().clsIc(id, sz)}"></span>` : '';

const CSS = `
#vP{grid-template-columns:minmax(0,1fr)}
#vP .pgrid2{display:grid;gap:16px}
#vP .pme{display:flex;flex-wrap:wrap;gap:12px;align-items:end}
#vP .pme .f{display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--mute)}
#vP .pme input,#vP .pme select,#pcd input:not([type=radio]),#pjd input{font:inherit;font-size:15px;padding:8px 10px;border:1px solid var(--line2);border-radius:10px;background:var(--panel);color:var(--ink);min-height:40px}
#vP .chips{display:flex;gap:6px;flex-wrap:wrap}
#vP .chip{border:1px solid var(--line2);background:var(--raise);color:var(--ink);border-radius:999px;padding:6px 14px;font:inherit;font-size:14px;cursor:pointer;min-height:36px}
#vP .chip[aria-pressed=true]{background:var(--band);color:#fff;border-color:var(--band)}
.plist{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.plist li{display:grid;grid-template-columns:auto 1fr auto auto;gap:12px;align-items:center;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--raise)}
.plist .pmd{font-family:var(--fd);font-size:15px;background:var(--band);color:#fff;border-radius:8px;padding:6px 8px;min-width:52px;text-align:center}
.plist .pn{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.plist .ps{font-size:13px;color:var(--mute)}
.plist .pc{font-variant-numeric:tabular-nums;font-size:14px;color:var(--mute);white-space:nowrap}
.pempty{padding:28px 12px;text-align:center;color:var(--mute);border:1px dashed var(--line2);border-radius:12px}
.plock{display:inline-flex;align-items:center;gap:4px;font-size:12px;border-radius:6px;padding:1px 6px;background:var(--supS);color:var(--sup);margin-left:6px;vertical-align:1px}
.pteams{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media (max-width:640px){.pteams{grid-template-columns:1fr}.plist li{grid-template-columns:auto 1fr auto}.plist .pc{display:none}}
.pteam{border-radius:14px;padding:12px;border:2px solid;display:flex;flex-direction:column;gap:8px}
.pteam.b{border-color:#2f7fd6;background:light-dark(#eef5fd,#14223a)}.pteam.r{border-color:#d64545;background:light-dark(#fdf0f0,#3a1618)}
.pteam h3{font-size:15px;display:flex;justify-content:space-between;align-items:center;gap:8px}
.pteam.b h3{color:light-dark(#1d5fa8,#8cc0ff)}.pteam.r h3{color:light-dark(#a82a2a,#ff9c9c)}
.pslot{display:flex;align-items:center;gap:10px;min-height:52px;padding:6px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--line)}
.pslot.empty{border-style:dashed;color:var(--mute);justify-content:center;font-size:14px;background:transparent}
.pslot .pwho{flex:1;display:flex;flex-direction:column;line-height:1.25}
.pslot .pwho small{color:var(--mute);font-size:12px}
.pslot .rd{font-size:13px;font-weight:700;border-radius:999px;padding:3px 10px;background:var(--raise);color:var(--mute);white-space:nowrap}
.pslot .rd.on{background:#2e9e55;color:#fff}
.pslot .host{font-size:11px;font-weight:700;color:var(--num);text-transform:uppercase;letter-spacing:.04em}
.pkick{border:1px solid var(--line2);background:transparent;color:var(--ink);border-radius:8px;padding:6px 10px;font:inherit;font-size:13px;cursor:pointer;min-height:32px}
.pkick:hover{border-color:#d64545;color:#d64545}
.pstat{font-size:15px;padding:10px 12px;border-radius:10px;background:var(--supS);color:var(--ink)}
.pstat.ok{background:#2e9e55;color:#fff;font-weight:700}
.pmsg{padding:10px 12px;border-radius:10px;background:light-dark(#fdecea,#3a1618);color:light-dark(#8d1f1f,#ffb4b4)}
.pact{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.pready{font-size:16px;min-width:160px}
.pready[aria-pressed=true]{background:#2e9e55;color:#fff;border-color:#2e9e55}
#pcd,#pjd{border:0;border-radius:16px;padding:0;max-width:min(440px,94vw);background:var(--panel);color:var(--ink);box-shadow:var(--sh)}
#pcd::backdrop,#pjd::backdrop{background:#0008}
#pcd form{display:flex;flex-direction:column;gap:14px;padding:20px}
#pcd fieldset{border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:6px}
#pcd legend{font-size:13px;color:var(--mute);margin-bottom:4px}
#pcd .seg{display:flex;gap:6px}
#pcd .seg label{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--line2);border-radius:10px;padding:8px;cursor:pointer;min-height:40px}
#pcd .seg label:has(input:checked){border-color:var(--sup);box-shadow:0 0 0 2px var(--sup) inset;font-weight:600}
#pcd .seg input{accent-color:var(--sup);width:18px;height:18px;margin:0}
#pcpw[hidden]{display:none}
#pcd .row{display:flex;justify-content:flex-end;gap:8px}
`;

function mount() {
  const v = el('vP'); if (!v || v.dataset.on) return; v.dataset.on = 1;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  v.innerHTML = `<section class="p"><div class="top"><div><h2>Partidas online</h2><div class="sub">Juega contra otros jugadores: crea una sala o entra en una de la lista.</div></div></div>
<div class="pgrid2"><div class="pme">
<div class="f"><label for="pnick">Tu nombre</label><input id="pnick" maxlength="20" autocomplete="nickname" data-noi18n></div>
<div class="f"><label for="pcls">Tu clase</label><select id="pcls"></select></div>
</div><div id="pbody" aria-live="polite"></div></div></section>
<dialog id="pcd" aria-labelledby="pcdt"><form method="dialog" id="pcf"><h2 id="pcdt">Crear sala</h2>
<div class="f pme"><label for="pcn">Nombre de la sala</label><input id="pcn" maxlength="40" required data-noi18n></div>
<fieldset><legend>Modo</legend><div class="seg">${DCP.MODES.map(m => `<label><input type="radio" name="pcm" value="${m}"${m === 1 ? ' checked' : ''}>${MN(m)}</label>`).join('')}</div></fieldset>
<fieldset><legend>Tiempo por turno</legend><div class="seg">${DCP.TT.map(t => `<label><input type="radio" name="pct" value="${t}"${t === 30 ? ' checked' : ''}>${t ? t + ' s' : 'Sin límite'}</label>`).join('')}</div></fieldset>
<fieldset><legend>Acceso</legend><div class="seg"><label><input type="radio" name="pca" value="0" checked>Abierta</label><label><input type="radio" name="pca" value="1">Con clave</label></div></fieldset>
<div class="f pme" id="pcpw" hidden><label for="pcp">Clave</label><input id="pcp" type="password" maxlength="40" autocomplete="new-password"></div>
<div class="row"><button class="btn" type="button" id="pcx">Cancelar</button><button class="go" type="submit" id="pcok">Crear sala</button></div></form></dialog>
<dialog id="pjd" aria-labelledby="pjdt"><form method="dialog" id="pjf" style="display:flex;flex-direction:column;gap:14px;padding:20px"><h2 id="pjdt">Sala con clave</h2>
<div class="f pme"><label for="pjp">Clave de la sala</label><input id="pjp" type="password" maxlength="40" required autocomplete="off"></div>
<div class="row" style="display:flex;justify-content:flex-end;gap:8px"><button class="btn" type="button" id="pjx">Cancelar</button><button class="go" type="submit">Entrar</button></div></form></dialog>`;
  el('pnick').value = ls.get('docombo-nick') || '';
  el('pnick').addEventListener('change', () => { ls.set('docombo-nick', nk()); el('pnick').value = nk(); if (P.ch) req({ op: 'join', nk: nk(), cls: myCls(), dev: DEV }) });
  el('pcls').addEventListener('change', () => { ls.set('docombo-pcls', el('pcls').value); if (P.ch) req({ op: 'cls', cls: myCls() }) });
  el('pcf').addEventListener('submit', e => { e.preventDefault(); const lock = el('pcf').pca.value === '1', pw = el('pcp').value; if (lock && !pw) { el('pcp').focus(); return } el('pcd').close(); host(el('pcn').value.trim() || ('Sala de ' + nk()), +el('pcf').pcm.value, lock, pw, +el('pcf').pct.value) });
  el('pcf').addEventListener('change', () => { el('pcpw').hidden = el('pcf').pca.value !== '1' });
  el('pcx').onclick = () => el('pcd').close();
  el('pjx').onclick = () => el('pjd').close();
  el('pjf').addEventListener('submit', e => { e.preventDefault(); const c = P.ask; el('pjd').close(); if (c) join(c, el('pjp').value) });
  el('pbody').addEventListener('click', onClick);
  // en partida, cerrar o recargar no abandona: al volver se recupera el combate (ver resume)
  window.addEventListener('pagehide', () => { if (P.ch && !(P.S && P.S.st === 'play')) leave(true); else save() });
}
function clsOptions() {
  const s = el('pcls'), H = HD(); if (!s || s.options.length || !H) return;
  s.innerHTML = H.clases.map(c => `<option value="${c.id}">${E(c.n)}</option>`).join('');
  s.value = ls.get('docombo-pcls') || (el('clase') && el('clase').value) || H.clases[0].id;
}
// se llama cada vez que se abre #partidas
function show() {
  mount(); clsOptions(); openDir(); draw();
}
function openDir() {
  if (!P.dir) {
    P.dir = NET.open(DCP.DIR, ME);
    P.dir.presence(o => { P.cards = {}; for (const k in o) if (o[k] && o[k].lid) P.cards[o[k].lid] = o[k]; if (!P.ch) draw(); else if (!P.host && P.lid && P.S && !P.cards[P.lid] && P.S.st !== 'play') { /* el anuncio puede tardar: el abandono real lo detecta la presencia de la sala */ } });
    P.dir.ready.catch(() => { P.msg = WHY.net; draw() });
    if (P.host && P.S) { P.dirJ = null; dirTrack(DCP.card(P.S)) }
  }
}

// ---------- anfitrión ----------
async function host(nm, mode, lock, pw, tt) {
  if (P.ch) leave();
  const lid = DCP.uid();
  openHost(DCP.create({ lid, nm, mode, lock, tt, host: ME, nk: nk(), cls: myCls(), dev: DEV }), await DCP.chan(lid, lock, pw));
}
// o = sala guardada al recargar en plena partida: se retoma el combate y se pide a los demás su copia si va más adelantada
function openHost(S, chn, o) {
  P.S = S; P.host = true; P.lid = S.lid; P.chn = chn; P.msg = ''; P.gone = {}; P.launched = 0; P.F = {}; P.M = null; P.RQ = []; P.PQ = [];
  const ch = P.ch = NET.open(chn, ME);
  ch.on('req', x => { if (x && x.from && x.q && x.from !== ME) apply(x.from, x.q) });
  ch.on('preq', x => { const M = P.M; if (P.ch === ch && M && x && M.m.ps[x.k - 1] && M.m.ps[x.k - 1].pid === x.from && x.a && ['place', 'ready'].includes(x.a.t)) P.PQ.push({ k: x.k, a: x.a }) });
  wireMatch(ch);
  ch.presence(o => { if (P.ch !== ch) return; const now = Date.now(); for (const p of P.S.pl) if (p.id !== ME) { if (o[p.id]) delete P.gone[p.id]; else if (!P.gone[p.id]) P.gone[p.id] = now } });
  ch.track({ id: ME });
  ch.ready.catch(() => { P.msg = WHY.net; leave() });
  P.timer = setInterval(() => { if (P.ch !== ch) return; const now = Date.now();
    for (const id in P.gone) if (now - P.gone[id] > 4000 && P.S.st !== 'play') { delete P.gone[id]; apply(id, { op: 'leave' }) } // se fue sin avisar
    if (P.M && !P.M.C.win && !P.M.C.prep) { const k = DCX.active(P.M.C), pid = P.M.m.ps[k - 1].pid; if (pid !== ME && P.gone[pid] && now - P.gone[pid] > 20000) { P.PQ.push({ k, a: { t: 'end' } }); P.gone[pid] = now } } // pasa el turno de quien se fue
    apply(ME, { op: 'tick' }); if (now % 3000 < 500) ch.send('state', P.S) }, 500);
  openDir(); dirTrack(DCP.card(P.S));
  if (o && o.m) {
    P.launched = S.seed || 1; if (location.hash !== '#combate') location.hash = '#combate';
    startMatch(o.m, o.C); pack(o.m).then(z => { P.Mz = z });
    ch.ready.then(() => setTimeout(() => { if (P.ch === ch) ch.send('need', { from: ME }) }, 800)).catch(() => {});
  }
  save(); draw();
}
// lo que hace falta para volver a la sala (y, el anfitrión, a la partida) tras recargar la pestaña
function save() {
  if (!P.ch || !P.S || !P.chn) return;
  const o = { lid: P.lid, lock: P.S.lock, chn: P.chn, host: P.host };
  if (P.host) { o.S = P.S; if (P.M) { o.m = P.M.m; o.C = P.M.C } }
  ss.set(SAVE, JSON.stringify(o));
}
function resume() {
  let o = null; try { o = JSON.parse(ss.get(SAVE) || 'null') } catch (e) {}
  if (!o || !o.chn) return;
  const go = () => { if (!X().ok) return setTimeout(go, 300);
    if (o.host) { if (o.S && o.S.st === 'play') openHost(o.S, o.chn, o); else ss.del(SAVE) }
    else join({ lid: o.lid, lock: o.lock }, null, o.chn) };
  go();
}
// el anuncio en el listado solo se envía si cambia, y como mucho una vez por segundo (Realtime limita los track seguidos)
function dirTrack(m) {
  const j = JSON.stringify(m); if (!P.dir || j === P.dirJ) return; P.dirJ = j; P.dirM = m;
  if (P.dirT) return; P.dir.track(m); P.dirT = setTimeout(function f() { P.dirT = null; if (P.dirM !== P.dirSent) { P.dirSent = P.dirM; P.dir.track(P.dirM); P.dirT = setTimeout(f, 1000) } }, 1000); P.dirSent = m;
}
function apply(from, q) {
  if (!P.host || !P.S) return;
  const r = DCP.reduce(P.S, from, q, Date.now(), Math.random() * 4294967296);
  P.S = r.S;
  for (const m of r.out) {
    if (m.ev === 'state') P.ch.send('state', P.S);
    else if (m.ev === 'deny') P.ch.send('deny', { to: m.to, why: m.why });
    else if (m.ev === 'kick') P.ch.send('kick', { to: m.to });
    else if (m.ev === 'close') P.ch.send('close', {});
  }
  if (r.out.length) { dirTrack(DCP.card(P.S)); save(); draw(); if (P.S.st === 'play') launch() }
}

// ---------- invitado ----------
// chn: nombre del canal ya conocido (al volver tras recargar, sin pedir la clave otra vez)
async function join(c, pw, chn) {
  if (P.ch) leave();
  P.host = false; P.lid = c.lid; P.S = null; P.msg = ''; P.launched = 0; P.hostSeen = Date.now(); P.F = {}; P.M = null; P.RQ = []; P.PQ = []; P.re = !!chn;
  P.chn = chn || await DCP.chan(c.lid, c.lock, pw);
  const ch = P.ch = NET.open(P.chn, ME);
  const mine = x => x && x.to === ME && P.ch === ch;
  wireMatch(ch);
  ch.on('state', S => { if (P.ch !== ch || !S || S.lid !== c.lid) return; const was = P.S && P.S.pl.some(p => p.id === ME); P.S = S;
    if (!S.pl.some(p => p.id === ME) && was) { out(WHY.kick); return }
    if (P.joinT && S.pl.some(p => p.id === ME)) { clearInterval(P.joinT); P.joinT = null; save() }
    draw(); if (S.st === 'play' && S.pl.some(p => p.id === ME)) launch() });
  ch.on('deny', x => { if (!mine(x)) return; if (x.why === 'team') { P.msg = WHY.team; draw(); return } out(WHY[x.why] || WHY.full) });
  ch.on('kick', x => { if (mine(x)) out(WHY.kick) });
  ch.on('close', () => { if (P.ch === ch) out(WHY.close) });
  ch.presence(o => { if (P.ch === ch) P.pres = o });
  ch.track({ id: ME });
  ch.ready.then(() => {
    let n = 0; const q = () => req({ op: 'join', nk: nk(), cls: myCls(), dev: DEV }); q();
    P.joinT = setInterval(() => { if (P.ch !== ch) { clearInterval(P.joinT); return } if (++n > (chn ? 10 : 6)) { clearInterval(P.joinT); P.joinT = null; out(chn ? WHY.gone : WHY.pw); return } q() }, 1000);
  }).catch(() => out(WHY.net));
  // el anfitrión se fue si falta de la presencia de la sala más de 8 s (en partida, el combate sigue sin él)
  P.timer = setInterval(() => { if (P.ch !== ch || !P.S) return; if (P.pres && P.pres[P.S.host]) P.hostSeen = Date.now(); else if (Date.now() - P.hostSeen > 8000 && !P.M) out(WHY.close) }, 1000);
  draw();
}
function req(q) { if (!P.ch) return; if (P.host) apply(ME, q); else P.ch.send('req', { from: ME, q }) }
function out(why) { leave(true); P.msg = why; draw() }
function leave(quiet) {
  if (P.ch) { if (P.host) apply(ME, { op: 'leave' }); else P.ch.send('req', { from: ME, q: { op: 'leave' } }); const c = P.ch; setTimeout(() => c.close(), 300) }
  clearInterval(P.timer); clearInterval(P.joinT); P.joinT = null;
  if (P.host) dirTrack({ id: ME });
  P.ch = null; P.S = null; P.host = false; P.lid = null; P.chn = null; P.msg = ''; P.gone = {}; P.M = null; P.F = {}; P.RQ = []; P.PQ = []; clearInterval(P.pump); ss.del(SAVE);
  const cb = X().cb && X().cb(); if (cb && cb.mp) cb.mp.gone = 1;
  if (!quiet) draw();
}

// ---------- empezar: combate por turnos entre los jugadores (combate/multi.js) ----------
// 1. Cada jugador manda su ficha (hechizos, características, resistencias e iniciativa de su equipamiento).
// 2. El anfitrión reúne todas, las coloca en las casillas de inicio de su equipo y manda «match» con la semilla.
// 3. Todos crean el mismo combate (DCX.create) y solo viajan las acciones: {n, k, a}. Quien está desincronizado pide
//    una copia («need») y el anfitrión le manda el combate entero («snap»).
const RES = { rp: [37, 33, 34, 35, 36], rf: [58, 54, 55, 56, 57] };
function fighter(seed, me) {
  const h = X(), sel = el('clase');
  if (me.cls && sel.value != me.cls) { sel.value = me.cls; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })) }
  h.starts(); const c = h.cCfg(seed), eq = h.eqT() || {}, a = c.hero.a0;
  const d0 = { rp: RES.rp.map(k => eq[k] || 0), rf: RES.rf.map(k => eq[k] || 0), rc: eq[87] || 0, rm: 0, pj: false, hp: 0, sh: 0, er: 10, ren: eq[50] || 0, eh: 0 };
  const ini = ['str', 'int', 'cha', 'agi'].reduce((t, k) => t + Math.max(0, a[k] || 0), 0) + (eq[44] || 0);
  return { pid: ME, cls: c.cls, sex: c.sex, ini, cfg: { L: c.L, lvl: c.lvl, hero: c.hero, d0, tackle: eq[79] || 0, pairOf: c.pairOf, maxInv: c.maxInv, ctl: c.ctl, states: c.states, cd: c.cd } };
}
// mensajes grandes (fichas con hechizos, combate entero): JSON comprimido con gzip en base64 (Realtime limita el tamaño)
async function pack(o) {
  const s = new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream('gzip')), b = new Uint8Array(await new Response(s).arrayBuffer());
  let t = ''; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return { z: btoa(t) };
}
async function unpack(x) {
  if (!x || !x.z) return x;
  const b = Uint8Array.from(atob(x.z), c => c.charCodeAt(0)), s = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(s).text());
}
const sig = x => JSON.stringify([x.k, x.a]);
function wireMatch(ch) {
  ch.on('fighter', async z => { if (!P.host || P.ch !== ch) return; if (P.M) { if (P.Mz) ch.send('match', P.Mz); return } const F = await unpack(z); if (!F || !F.pid) return; P.F[F.pid] = F; tryMatch() });
  ch.on('match', async z => { if (P.ch !== ch || P.M) return; const m = await unpack(z); if (m && m.lid === P.lid && !P.M) { startMatch(m); if (P.re) needSnap(true) } });
  ch.on('act', x => { if (P.ch !== ch || !P.M || !x) return; P.RQ.push(x); P.RQ.sort((a, b) => a.n - b.n) });
  // copia entera del combate: la da el anfitrión; si quien la pide es el anfitrión (volvió tras recargar), la dan los demás
  ch.on('need', async x => { if (P.ch === ch && P.M && x && x.from !== ME && (P.host || (P.S && x.from === P.S.host))) ch.send('snap', { to: x.from, n: P.M.C.n, C: await pack(P.M.C) }) });
  ch.on('snap', async x => { if (P.ch !== ch || !P.M || !x || x.to !== ME || x.n < P.M.C.n) return; const C = await unpack(x.C); if (!P.M || x.n < P.M.C.n) return;
    P.M.C = C; P.M.hist = {}; P.RQ = P.RQ.filter(q => q.n >= x.n); P.needAt = 0; save(); X().upd(P.M.mine() ? '' : P.M.wait()) });
}
function needSnap(force) { if (force || !P.needAt || Date.now() - P.needAt > 4000) { P.needAt = Date.now(); P.ch && P.ch.send('need', { from: ME }) } }
function launch() {
  if (P.launched || !P.S) return; P.launched = P.S.seed || 1;
  const S = P.S, me = S.pl.find(p => p.id === ME); if (!me) return;
  if (location.hash !== '#combate') location.hash = '#combate';
  const F = fighter(S.seed, me); P.myF = F; P.F = P.F || {};
  if (P.host) { P.F[ME] = F; tryMatch() }
  else pack(F).then(z => { const ch = P.ch, go = () => { if (P.ch === ch && !P.M) { ch.send('fighter', z); setTimeout(go, 2500) } }; go() })
}
function tryMatch() {
  const S = P.S; if (!S || P.M || !S.pl.every(p => P.F[p.id])) return;
  // sitio inicial (luego cada uno elige el suyo en la colocación): el azul arriba y el rojo en sus casillas más alejadas del azul
  const st = X().starts(), xy = k => k.split(',').map(Number), nb = S.pl.filter(p => p.tm === 'b').length;
  const B = st.B.map(xy).sort((p, q) => p[1] - q[1] || p[0] - q[0]), cB = B.slice(0, Math.max(1, nb)), mx = cB.reduce((t, p) => t + p[0], 0) / cB.length, my = cB.reduce((t, p) => t + p[1], 0) / cB.length;
  const Rr = st.R.map(xy).sort((p, q) => Math.hypot(q[0] - mx, q[1] - my) - Math.hypot(p[0] - mx, p[1] - my) || p[0] - q[0]), Q = { b: B.slice(), r: Rr.slice() }, cell = tm => Q[tm].shift();
  const ps = S.pl.map(p => { const [x, y] = cell(p.tm), F = P.F[p.id]; return { pid: p.id, tm: p.tm, nk: p.nk, cls: F.cls, sex: F.sex, ini: F.ini, x, y, cfg: F.cfg } });
  const m = { lid: S.lid, seed: S.seed, nm: S.nm, tt: S.tt || 0, starts: { b: st.B.map(xy), r: st.R.map(xy) }, ps }, ch = P.ch; startMatch(m);
  pack(m).then(z => { P.Mz = z; if (P.ch === ch) ch.send('match', z) });
}
// C0: combate guardado (el anfitrión que vuelve tras recargar)
function startMatch(m, C0) {
  if (P.M) return;
  const h = X(), env = h.env(), k = m.ps.findIndex(p => p.pid === ME) + 1; if (!k) return;
  if (window.DCO) DCO.multi = true;
  const { C, Es } = DCX.create(m.ps, { G: env.G, data: env.data, seed: m.seed, starts: m.starts }), me = m.ps[k - 1];
  const SC = new Set((m.starts ? m.starts[me.tm] : []).map(p => p.join(',')));
  const M = P.M = { C: C0 || C, Es, me: k, m, hist: {}, cfg: { cls: me.cls, sex: me.sex, L: m.ps.flatMap(p => p.cfg.L), hero: me.cfg.hero, foes: [], sub: `Partida online · ${m.nm} · ${TEAM[me.tm]}` },
    view: () => DCX.view(M.C, Es, k),
    live: () => P.M === M && !M.gone,
    mine: () => M.live() && !M.C.win && !M.C.prep && DCX.active(M.C) === k,
    prepOn: () => M.live() && !!M.C.prep,
    rdMe: () => !!(M.C.prep && M.C.prep.rd[k]),
    starts: () => SC,
    wait: () => M.C.win ? 'La partida ha terminado.' : !M.live() ? 'Saliste de la sala.' : M.C.prep ? (M.rdMe() ? 'Esperando a que los demás estén listos.' : `Colocación: toca una casilla ${me.tm === 'b' ? 'azul' : 'roja'} para elegir dónde empiezas y pulsa «Estoy listo».`) : 'Turno de ' + m.ps[DCX.active(M.C) - 1].nk + '.',
    place(x, y) { if (!SC.has(x + ',' + y)) { h.hint('Elige una de las casillas de inicio de tu equipo.'); return } if (M.rdMe()) { h.hint('Ya diste listo: pulsa «Preparado ✓» para cambiar de sitio.'); return } hostDo(k, { t: 'place', x, y }) },
    ready() { hostDo(k, { t: 'ready', rd: !M.rdMe() }) },
    run(a) { const n = M.C.n, r = DCX.act(M.C, Es, k, a); if (!r.ok) return r; M.hist[n] = sig({ k, a }); P.ch && P.ch.send('act', { n, k, a, h: P.host ? 1 : 0 }); const cb = h.cb(); cb.S = M.view(); save(); after(); return { ...r, ev: DCX.evTo(r.ev, M.C, k) } },
    tl() { const I = DCX.info(M.C); return `<li class="tn">${I.prep ? 'Colocación' : 'Turno ' + I.round} <span id="mpclk" class="mpclk"></span></li>` + I.ord.map(o => `<li class="mp${o.tm}${!I.prep && o.k === I.k ? ' on' : ''}${o.dead ? ' dead' : ''}${I.prep && I.rd[o.k] ? ' rdy' : ''}" title="${E(o.nk)}${I.prep ? (I.rd[o.k] ? ' · listo' : ' · colocándose') : ''}"><span class="pp">${window.DCF ? DCF.mini(o.cls) : ''}</span><span class="hb"><i style="width:${(100 * Math.max(0, o.hp) / Math.max(1, o.hpMax)).toFixed(1)}%"></i></span><span class="vh" data-noi18n>${E(o.nk)}</span></li>`).join('') } };
  P.RQ = []; P.PQ = []; h.startMP(M); h.arena(true); save();
  clearInterval(P.pump); P.pump = setInterval(pump, 120);
}
// acciones de la colocación (todos a la vez): las ordena el anfitrión, que les da número y las reparte
function hostDo(k, a) { if (P.host) P.PQ.push({ k, a }); else if (P.ch) P.ch.send('preq', { from: ME, k, a }) }
// muestra el resultado de una acción ya aplicada al combate compartido
function shown(r, a) {
  const M = P.M, h = X(), ev = DCX.evTo(r.ev, M.C, M.me);
  if (a.t === 'place' || a.t === 'ready' || a.t === 'go') {
    if (ev.some(e => e.k === 'fight')) { h.cLog('<span class="tn">¡Empieza el combate!</span>'); h.remote(ev.filter(e => e.k === 'turn' || e.k === 'buff' || e.k === 'dmg' || e.k === 'heal'), { t: 'end' }); h.hint(M.mine() ? '' : M.wait()) }
    else h.upd(M.wait());
  } else h.remote(ev, a);
  save(); after();
}
// reloj del turno (y de la colocación): quien juega pasa su turno al llegar a 0; el anfitrión lo hace por él si no responde
function tick(M) {
  const C = M.C, now = Date.now(), key = C.win ? 'w' : C.prep ? 'p' : C.round + ':' + C.cur;
  if (key !== M.tk) { M.tk = key; M.t0 = now; M.fired = M.warn = M.late = 0 }
  const lim = (C.prep ? PREP_S : M.m.tt) * 1000, ck = document.getElementById('mpclk');
  if (!M.m.tt || C.win) { if (ck) ck.textContent = ''; return }
  const left = lim - (now - M.t0);
  if (ck) { ck.textContent = Math.max(0, Math.ceil(left / 1000)) + ' s'; ck.classList.toggle('low', left < 10000) }
  if (!C.prep && M.mine() && left < 10000 && !M.warn) { M.warn = 1; X().hint('Te quedan 10 segundos de turno.') }
  if (left > 0) return;
  if (C.prep) { if (P.host && !M.fired) { M.fired = 1; P.PQ.push({ k: M.me, a: { t: 'go' } }) } return }
  if (M.mine() && !M.fired) { M.fired = 1; X().act({ t: 'end' }) }
  else if (P.host && !M.mine() && !M.late && left < -10000) { M.late = 1; P.PQ.push({ k: DCX.active(C), a: { t: 'end' } }) }
}
// aplica en orden las acciones de los demás cuando el tablero no está animando
function pump() {
  const M = P.M, h = X(); if (!M) return;
  const cb = h.cb(); if (!cb || cb.mp !== M) return;
  // una acción con un número ya usado: si la del anfitrión no coincide con la aplicada, manda la suya (se pide su copia)
  while (P.RQ.length && P.RQ[0].n < M.C.n) { const q = P.RQ.shift(); if (q.h && !P.host && M.hist[q.n] && M.hist[q.n] !== sig(q)) needSnap(true) }
  tick(M);
  if (cb.busy || (cb.Q && cb.Q.length)) return;
  const x = P.RQ[0];
  if (x && x.n > M.C.n) { needSnap(); return }
  if (x) { P.RQ.shift(); const r = DCX.act(M.C, M.Es, x.k, x.a); if (!r.ok) { needSnap(true); return } M.hist[x.n] = sig(x); shown(r, x.a); return }
  if (P.needAt && Date.now() - P.needAt > 4000) { needSnap(); return }
  if (P.host && P.PQ.length) {
    const q = P.PQ.shift(), C = M.C;
    if (q.a.t === 'end' ? (C.prep || C.win || DCX.active(C) !== q.k) : !C.prep) return; // ya no vale (el turno pasó o la colocación terminó)
    const n = C.n, r = DCX.act(C, M.Es, q.k, q.a); if (!r.ok) return;
    M.hist[n] = sig(q); P.ch && P.ch.send('act', { n, k: q.k, a: q.a, h: 1 }); shown(r, q.a);
  }
}
// fin de la partida
function after() {
  const M = P.M; if (!M) return;
  if (M.C.win && !M.shown) { M.shown = 1; const me = M.m.ps[M.me - 1], won = M.C.win === me.tm, a = el('carena'); if (!a) return;
    const d = document.createElement('div'); d.className = 'mpwin'; d.innerHTML = `<div><h2>${won ? '¡Victoria!' : 'Derrota'}</h2><p>${won ? 'Tu equipo ganó la partida.' : 'El otro equipo ganó la partida.'}</p><button class="go" type="button">Volver a las partidas</button></div>`;
    d.querySelector('button').onclick = () => { d.remove(); leave(true); location.hash = '#partidas' }; a.appendChild(d) }
}

// ---------- pintar ----------
function onClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  const a = b.dataset.a;
  if (a === 'new') { el('pcn').value = 'Sala de ' + nk(); el('pcp').value = ''; el('pcf').pca.value = '0'; el('pcpw').hidden = true; el('pcd').showModal(); el('pcn').select() }
  else if (a === 'mode') { P.mode = +b.dataset.m; draw() }
  else if (a === 'join') { const c = P.cards[b.dataset.lid]; if (!c) return; if (c.lock) { P.ask = c; el('pjp').value = ''; el('pjd').showModal() } else join(c) }
  else if (a === 'leave') leave();
  else if (a === 'team') req({ op: 'team', tm: b.dataset.tm });
  else if (a === 'ready') { const me = P.S && P.S.pl.find(p => p.id === ME); req({ op: 'ready', rd: !(me && me.rd) }) }
  else if (a === 'kick') req({ op: 'kick', who: b.dataset.id });
  else if (a === 'back') { location.hash = '#combate' }
  else if (a === 'ok') { P.msg = ''; draw() }
}
function status(S) {
  const miss = DCP.missing(S);
  if (S.st === 'play') return ['ok', 'La partida está en curso.'];
  if (S.st === 'count') return ['ok', 'Todos listos. La partida empieza en ' + Math.max(1, Math.ceil((S.t0 - Date.now()) / 1000)) + '…'];
  if (miss) return ['', miss === 1 ? 'Falta 1 jugador para llenar la sala.' : 'Faltan ' + miss + ' jugadores para llenar la sala.'];
  if (DCP.inTeam(S, 'b') !== S.mode) return ['', 'Los equipos deben tener ' + S.mode + (S.mode === 1 ? ' jugador' : ' jugadores') + ' cada uno.'];
  const n = S.pl.filter(p => !p.rd).length;
  return ['', n === 1 ? 'Falta que 1 jugador dé listo.' : 'Falta que ' + n + ' jugadores den listo.'];
}
function draw() {
  const b = el('pbody'); if (!b || el('vP').hidden) return;
  clsOptions();
  const msg = P.msg ? `<div class="pmsg" role="alert">${E(P.msg)} <button class="pkick" data-a="ok">Entendido</button></div>` : '';
  if (P.ch) {
    const S = P.S;
    if (!S) { b.innerHTML = `${msg}<div class="pstat">Entrando en la sala…</div><div class="pact"><button class="btn" data-a="leave">Cancelar</button></div>`; return }
    const me = S.pl.find(p => p.id === ME), [cl, tx] = status(S), lockd = S.st !== 'lobby';
    const col = tm => { const ps = S.pl.filter(p => p.tm === tm), room = ps.length < S.mode;
      return `<div class="pteam ${tm}"><h3><span>${TEAM[tm]}</span><span class="sub">${ps.length}/${S.mode}</span></h3>${ps.map(p => `<div class="pslot">${ico(p.cls, 40)}<div class="pwho"><b data-noi18n>${E(p.nk)}</b><small>${p.id === S.host ? '<span class="host">Anfitrión</span> · ' : ''}${E(clsName(p.cls))}${p.id === ME ? ' · tú' : ''}</small></div><span class="rd${p.rd ? ' on' : ''}">${p.rd ? 'Preparado' : 'Esperando'}</span>${P.host && p.id !== ME && !lockd ? `<button class="pkick" data-a="kick" data-id="${E(p.id)}" title="Expulsar a este jugador de la sala">Expulsar</button>` : ''}</div>`).join('')}${Array.from({ length: S.mode - ps.length }, () => `<div class="pslot empty">${me && me.tm !== tm && !lockd ? `<button class="pkick" data-a="team" data-tm="${tm}">Cambiarme a este equipo</button>` : 'Sitio libre'}</div>`).join('')}</div>` };
    b.innerHTML = `${msg}<div class="top" style="margin:0"><div><h2 style="font-size:20px"><span data-noi18n>${E(S.nm)}</span>${S.lock ? ' <span class="plock">Con clave</span>' : ''}</h2><div class="sub">${MN(S.mode)} · <span>${TTN(S.tt)}</span> · ${P.host ? 'Eres el anfitrión: puedes expulsar jugadores antes de empezar.' : 'La partida empieza cuando todos den listo.'}</div></div><button class="btn" data-a="leave">${P.host ? 'Cerrar sala' : 'Salir de la sala'}</button></div>
<div class="pteams">${col('b')}${col('r')}</div><div class="pstat ${cl}">${tx}</div>
<div class="pact">${S.st === 'play' ? `<button class="go" data-a="back">Ir a la partida</button>` : `<button class="btn pready" data-a="ready" aria-pressed="${!!(me && me.rd)}">${me && me.rd ? 'Preparado ✓' : 'Estoy listo'}</button>`}</div>`;
    if (S.st === 'count' && !P.cd) P.cd = setTimeout(() => { P.cd = null; draw() }, 250);
    return;
  }
  const all = DCP.list(Object.values(P.cards)), L = DCP.list(all, P.mode), cnt = m => all.filter(c => !m || c.mode === m).length;
  b.innerHTML = `${msg}<div class="pact" style="justify-content:space-between"><div class="chips" role="group" aria-label="Filtrar por modo"><button class="chip" data-a="mode" data-m="0" aria-pressed="${!P.mode}">Todas <span>(${cnt(0)})</span></button>${DCP.MODES.map(m => `<button class="chip" data-a="mode" data-m="${m}" aria-pressed="${P.mode === m}">${MN(m)} (${cnt(m)})</button>`).join('')}</div><button class="go" data-a="new">Crear sala</button></div>
${L.length ? `<ul class="plist" aria-label="Salas">${L.map(c => { const fullC = c.n >= 2 * c.mode, play = c.st === 'play';
    return `<li><span class="pmd">${MN(c.mode)}</span><div><div class="pn"><span data-noi18n>${E(c.nm)}</span>${c.lock ? '<span class="plock">Con clave</span>' : ''}</div><div class="ps">Anfitrión: <span data-noi18n>${E(c.hn)}</span> · <span>${TTN(c.tt == null ? 30 : c.tt)}</span> · ${play ? 'En partida' : fullC ? 'Llena' : 'Esperando jugadores'}</div></div><span class="pc">${c.n}/${2 * c.mode}</span><button class="btn" data-a="join" data-lid="${E(c.lid)}"${play || fullC ? ' disabled' : ''}>Entrar</button></li>` }).join('')}</ul>`
    : `<div class="pempty"><p style="margin:0 0 4px;font-weight:600">${P.mode ? 'No hay salas ' + MN(P.mode) + ' abiertas.' : 'No hay salas abiertas.'}</p><p style="margin:0">Crea una y comparte el enlace de la página con tus amigos.</p></div>`}`;
}
window.DCPUI = { show, P, me: ME };
resume();
if (location.hash === '#partidas' && el('vP') && !el('vP').hidden) show();
})();
