/* DoCombo · pantalla de partidas online (#partidas). Usa DCP (salas.js) y, de index.html, $, H, esc, clsIc y el simulador.
   Los textos de jugadores (apodos, nombres de sala) llevan data-noi18n para que el traductor no los toque. */
(function () {
'use strict';
const qs = new URLSearchParams(location.search);
const NET = DCP.net[qs.get('net') === 'local' ? 'local' : 'supabase'];
const ls = { get(k) { try { return localStorage.getItem(k) } catch (e) { return null } }, set(k, v) { try { localStorage.setItem(k, v) } catch (e) {} } };
const ME = DCP.uid(); // una identidad por carga de página: dos pestañas = dos jugadores
const P = { dir: null, cards: {}, mode: 0, ch: null, S: null, host: false, lid: null, gone: {}, hostSeen: 0, launched: 0, msg: '', timer: null, joinT: null };
const el = id => document.getElementById(id);
const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const MN = m => m + 'v' + m;
const TEAM = { b: 'Equipo azul', r: 'Equipo rojo' };
const WHY = { ban: 'El anfitrión te expulsó de esta sala.', play: 'La partida ya empezó.', full: 'La sala está llena.', team: 'Ese equipo ya está completo.', pw: 'Clave incorrecta o la sala ya no existe.', close: 'El anfitrión cerró la sala.', kick: 'El anfitrión te expulsó de la sala.', net: 'No se pudo conectar con el servidor de partidas. Prueba de nuevo en un momento.' };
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
<fieldset><legend>Acceso</legend><div class="seg"><label><input type="radio" name="pca" value="0" checked>Abierta</label><label><input type="radio" name="pca" value="1">Con clave</label></div></fieldset>
<div class="f pme" id="pcpw" hidden><label for="pcp">Clave</label><input id="pcp" type="password" maxlength="40" autocomplete="new-password"></div>
<div class="row"><button class="btn" type="button" id="pcx">Cancelar</button><button class="go" type="submit" id="pcok">Crear sala</button></div></form></dialog>
<dialog id="pjd" aria-labelledby="pjdt"><form method="dialog" id="pjf" style="display:flex;flex-direction:column;gap:14px;padding:20px"><h2 id="pjdt">Sala con clave</h2>
<div class="f pme"><label for="pjp">Clave de la sala</label><input id="pjp" type="password" maxlength="40" required autocomplete="off"></div>
<div class="row" style="display:flex;justify-content:flex-end;gap:8px"><button class="btn" type="button" id="pjx">Cancelar</button><button class="go" type="submit">Entrar</button></div></form></dialog>`;
  el('pnick').value = ls.get('docombo-nick') || '';
  el('pnick').addEventListener('change', () => { ls.set('docombo-nick', nk()); el('pnick').value = nk(); if (P.ch) req({ op: 'join', nk: nk(), cls: myCls() }) });
  el('pcls').addEventListener('change', () => { ls.set('docombo-pcls', el('pcls').value); if (P.ch) req({ op: 'cls', cls: myCls() }) });
  el('pcf').addEventListener('submit', e => { e.preventDefault(); const lock = el('pcf').pca.value === '1', pw = el('pcp').value; if (lock && !pw) { el('pcp').focus(); return } el('pcd').close(); host(el('pcn').value.trim() || ('Sala de ' + nk()), +el('pcf').pcm.value, lock, pw) });
  el('pcf').addEventListener('change', () => { el('pcpw').hidden = el('pcf').pca.value !== '1' });
  el('pcx').onclick = () => el('pcd').close();
  el('pjx').onclick = () => el('pjd').close();
  el('pjf').addEventListener('submit', e => { e.preventDefault(); const c = P.ask; el('pjd').close(); if (c) join(c, el('pjp').value) });
  el('pbody').addEventListener('click', onClick);
  window.addEventListener('pagehide', () => { if (P.ch) leave(true) });
}
function clsOptions() {
  const s = el('pcls'), H = HD(); if (!s || s.options.length || !H) return;
  s.innerHTML = H.clases.map(c => `<option value="${c.id}">${E(c.n)}</option>`).join('');
  s.value = ls.get('docombo-pcls') || (el('clase') && el('clase').value) || H.clases[0].id;
}
// se llama cada vez que se abre #partidas
function show() {
  mount(); clsOptions();
  if (!P.dir) {
    P.dir = NET.open(DCP.DIR, ME);
    P.dir.presence(o => { P.cards = {}; for (const k in o) if (o[k] && o[k].lid) P.cards[o[k].lid] = o[k]; if (!P.ch) draw(); else if (!P.host && P.lid && P.S && !P.cards[P.lid] && P.S.st !== 'play') { /* el anuncio puede tardar: el abandono real lo detecta la presencia de la sala */ } });
    P.dir.ready.catch(() => { P.msg = WHY.net; draw() });
    if (P.host && P.S) dirTrack(DCP.card(P.S));
  }
  draw();
}

// ---------- anfitrión ----------
async function host(nm, mode, lock, pw) {
  if (P.ch) leave();
  const lid = DCP.uid();
  P.S = DCP.create({ lid, nm, mode, lock, host: ME, nk: nk(), cls: myCls() }); P.host = true; P.lid = lid; P.msg = ''; P.gone = {}; P.launched = 0;
  const ch = P.ch = NET.open(await DCP.chan(lid, lock, pw), ME);
  ch.on('req', x => { if (x && x.from && x.q && x.from !== ME) apply(x.from, x.q) });
  ch.presence(o => { if (P.ch !== ch) return; const now = Date.now(); for (const p of P.S.pl) if (p.id !== ME) { if (o[p.id]) delete P.gone[p.id]; else if (!P.gone[p.id]) P.gone[p.id] = now } });
  ch.track({ id: ME });
  ch.ready.catch(() => { P.msg = WHY.net; leave() });
  P.timer = setInterval(() => { if (P.ch !== ch) return; const now = Date.now();
    for (const id in P.gone) if (now - P.gone[id] > 4000) { delete P.gone[id]; apply(id, { op: 'leave' }) } // se fue sin avisar
    apply(ME, { op: 'tick' }); if (now % 3000 < 500) ch.send('state', P.S) }, 500);
  dirTrack(DCP.card(P.S));
  draw();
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
  if (r.out.length) { dirTrack(DCP.card(P.S)); draw(); if (P.S.st === 'play') launch() }
}

// ---------- invitado ----------
async function join(c, pw) {
  if (P.ch) leave();
  P.host = false; P.lid = c.lid; P.S = null; P.msg = ''; P.launched = 0; P.hostSeen = Date.now();
  const ch = P.ch = NET.open(await DCP.chan(c.lid, c.lock, pw), ME);
  const mine = x => x && x.to === ME && P.ch === ch;
  ch.on('state', S => { if (P.ch !== ch || !S || S.lid !== c.lid) return; const was = P.S && P.S.pl.some(p => p.id === ME); P.S = S;
    if (!S.pl.some(p => p.id === ME) && was) { out(WHY.kick); return }
    if (P.joinT && S.pl.some(p => p.id === ME)) { clearInterval(P.joinT); P.joinT = null }
    draw(); if (S.st === 'play' && S.pl.some(p => p.id === ME)) launch() });
  ch.on('deny', x => { if (!mine(x)) return; if (x.why === 'team') { P.msg = WHY.team; draw(); return } out(WHY[x.why] || WHY.full) });
  ch.on('kick', x => { if (mine(x)) out(WHY.kick) });
  ch.on('close', () => { if (P.ch === ch) out(WHY.close) });
  ch.presence(o => { if (P.ch !== ch) return; if (P.S && o[P.S.host]) P.hostSeen = Date.now() });
  ch.track({ id: ME });
  ch.ready.then(() => {
    let n = 0; req({ op: 'join', nk: nk(), cls: myCls() });
    P.joinT = setInterval(() => { if (P.ch !== ch) { clearInterval(P.joinT); return } if (++n > 6) { clearInterval(P.joinT); P.joinT = null; out(WHY.pw); return } req({ op: 'join', nk: nk(), cls: myCls() }) }, 1000);
  }).catch(() => out(WHY.net));
  P.timer = setInterval(() => { if (P.ch === ch && P.S && Date.now() - P.hostSeen > 8000) out(WHY.close) }, 1000);
  draw();
}
function req(q) { if (!P.ch) return; if (P.host) apply(ME, q); else P.ch.send('req', { from: ME, q }) }
function out(why) { leave(true); P.msg = why; draw() }
function leave(quiet) {
  if (P.ch) { if (P.host) apply(ME, { op: 'leave' }); else P.ch.send('req', { from: ME, q: { op: 'leave' } }); const c = P.ch; setTimeout(() => c.close(), 300) }
  clearInterval(P.timer); clearInterval(P.joinT); P.joinT = null;
  if (P.host) dirTrack({ id: ME });
  P.ch = null; P.S = null; P.host = false; P.lid = null; P.msg = ''; P.gone = {};
  if (!quiet) draw();
}

// ---------- empezar ----------
// La partida abre el simulador con la clase elegida y la misma semilla para todos. Los rivales aparecen como muñecos
// hasta que el motor tenga turnos con varios personajes (fase 1 del plan de combate).
function launch() {
  if (P.launched || !P.S) return; P.launched = P.S.seed || 1;
  const S = P.S, me = S.pl.find(p => p.id === ME); if (!me) return;
  const sel = el('clase'); if (me.cls && sel.value != me.cls) { sel.value = me.cls; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })) }
  el('cmap').value = 'kano'; el('cn').value = S.mode; el('ctg').value = 'd';
  const sub = `Partida online · ${S.nm} · ${TEAM[me.tm]}`;
  window.DCP_MATCH = { lid: S.lid, seed: S.seed, me: ME, tm: me.tm, pl: S.pl, mode: S.mode, sub };
  if (location.hash !== '#combate') location.hash = '#combate';
  setTimeout(() => { const h = X(); if (!h.cStart) return; const cfg = h.cCfg(S.seed); cfg.sub = sub; h.cStart(cfg); h.arena(true) }, 60);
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
    b.innerHTML = `${msg}<div class="top" style="margin:0"><div><h2 style="font-size:20px"><span data-noi18n>${E(S.nm)}</span>${S.lock ? ' <span class="plock">Con clave</span>' : ''}</h2><div class="sub">${MN(S.mode)} · ${P.host ? 'Eres el anfitrión: puedes expulsar jugadores antes de empezar.' : 'La partida empieza cuando todos den listo.'}</div></div><button class="btn" data-a="leave">${P.host ? 'Cerrar sala' : 'Salir de la sala'}</button></div>
<div class="pteams">${col('b')}${col('r')}</div><div class="pstat ${cl}">${tx}</div>
<div class="pact">${S.st === 'play' ? `<button class="go" data-a="back">Ir a la partida</button>` : `<button class="btn pready" data-a="ready" aria-pressed="${!!(me && me.rd)}">${me && me.rd ? 'Preparado ✓' : 'Estoy listo'}</button>`}</div>`;
    if (S.st === 'count' && !P.cd) P.cd = setTimeout(() => { P.cd = null; draw() }, 250);
    return;
  }
  const all = DCP.list(Object.values(P.cards)), L = DCP.list(all, P.mode), cnt = m => all.filter(c => !m || c.mode === m).length;
  b.innerHTML = `${msg}<div class="pact" style="justify-content:space-between"><div class="chips" role="group" aria-label="Filtrar por modo"><button class="chip" data-a="mode" data-m="0" aria-pressed="${!P.mode}">Todas <span>(${cnt(0)})</span></button>${DCP.MODES.map(m => `<button class="chip" data-a="mode" data-m="${m}" aria-pressed="${P.mode === m}">${MN(m)} (${cnt(m)})</button>`).join('')}</div><button class="go" data-a="new">Crear sala</button></div>
${L.length ? `<ul class="plist" aria-label="Salas">${L.map(c => { const fullC = c.n >= 2 * c.mode, play = c.st === 'play';
    return `<li><span class="pmd">${MN(c.mode)}</span><div><div class="pn"><span data-noi18n>${E(c.nm)}</span>${c.lock ? '<span class="plock">Con clave</span>' : ''}</div><div class="ps">Anfitrión: <span data-noi18n>${E(c.hn)}</span> · ${play ? 'En partida' : fullC ? 'Llena' : 'Esperando jugadores'}</div></div><span class="pc">${c.n}/${2 * c.mode}</span><button class="btn" data-a="join" data-lid="${E(c.lid)}"${play || fullC ? ' disabled' : ''}>Entrar</button></li>` }).join('')}</ul>`
    : `<div class="pempty"><p style="margin:0 0 4px;font-weight:600">${P.mode ? 'No hay salas ' + MN(P.mode) + ' abiertas.' : 'No hay salas abiertas.'}</p><p style="margin:0">Crea una y comparte el enlace de la página con tus amigos.</p></div>`}`;
}
window.DCPUI = { show, P, me: ME };
if (location.hash === '#partidas' && el('vP') && !el('vP').hidden) show();
})();
