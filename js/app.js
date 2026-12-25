import { act, betAt, betsFor, color, newRoom, show, sum } from './engine.js';
import { connect } from './net.js';

const $ = (s, r = document) => r.querySelector(s);
const app = $('#app'), dlg = $('#dlg');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = n => n.toLocaleString('es-ES', { useGrouping: 'always' });
const store = {
  get(k, d = null) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
  keys(p) { try { return Object.keys(localStorage).filter(k => k.startsWith(p)); } catch { return []; } },
};
const rnd = (n, abc) => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => abc[x % abc.length]).join('');
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I/L
const pid = store.get('pid') || rnd(12, ABC); store.set('pid', pid);
const COINS = [[1, '#e9eef0', '#0b2429'], [5, '#c8102e'], [25, '#1f7a4a'], [100, '#1c2124'], [500, '#6b3fa0']];

let S = null, LOG = [], net = null, host = false, code = '', myName = '', online = false;
let mine = {}, stack = [], seq = 0, at = 0, prev = {}, myRound = -1, coin = 5;
let offset = 0, bestRtt = 1e9, lastPong = 0, seen = {}, entered = false, timers = [], lastTick = null, lock = null, pubT = 0;
const now = () => Date.now() + offset;
const canBet = () => S?.phase === 'bets' && now() < S.deadline && !!S.players[pid];
const free = () => S.players[pid].bal - (['bets', 'wait'].includes(S.phase) ? sum(mine) : 0);

let toastT;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 1700); }
function open(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); }
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

/* ---------- Inicio ---------- */
function home(tab) {
  const link = location.hash.slice(1).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  tab ||= link ? 'join' : 'new';
  const name = esc(store.get('name', ''));
  const mineRooms = store.keys('host:').map(k => store.get(k)).filter(h => h && h.S.phase !== 'end').sort((a, b) => b.S.created - a.S.created);
  const games = store.keys('game:').map(k => [k, store.get(k)]).filter(g => g[1]?.log?.length).sort((a, b) => b[1].created - a[1].created);
  app.innerHTML = `<div class="home">
   <header><div class="strip" aria-hidden="true">${[32, 15, 19, 4, 0, 26, 3, 35, 12].map(n => `<i class="${color(n)}">${n}</i>`).join('')}</div>
   <h1>Ruleta en casa</h1><p class="soft" style="margin-top:10px">Vosotros hacéis girar la ruleta. Aquí se apuesta con fichas ficticias, cada uno desde su móvil.</p></header>
   <section class="stack"><div class="tabs" role="tablist">
     <button role="tab" data-act="tab" data-t="new" aria-selected="${tab === 'new'}">Crear sala</button>
     <button role="tab" data-act="tab" data-t="join" aria-selected="${tab === 'join'}">Entrar con código</button></div>
   ${tab === 'join' ? `<form data-form="join">
     <label>Código de la sala<input class="code" type="text" name="code" value="${link}" maxlength="5" autocapitalize="characters" autocomplete="off" spellcheck="false" required></label>
     <label>Tu nombre<input type="text" name="name" value="${name}" maxlength="14" autocomplete="off" required></label>
     <button class="btn main">Entrar en la sala</button></form>` : `<form data-form="new">
     <label>Tu nombre<input type="text" name="name" value="${name}" maxlength="14" autocomplete="off" required></label>
     <div class="two"><label>Fichas por jugador<input type="number" name="start" value="1000" min="10" max="1000000" inputmode="numeric" required></label>
     <label>Tiempo para apostar<select name="time">${timeOpts(45)}</select></label></div>
     <label>Vuestra ruleta tiene<select name="wheel"><option value="0">Un cero (0)</option><option value="00">Doble cero (0 y 00)</option></select></label>
     <label class="check"><input type="checkbox" name="play" checked>Yo también apuesto</label>
     <label class="check"><input type="checkbox" name="any">Cualquiera puede poner el número que sale</label>
     <button class="btn main">Crear sala</button></form>`}</section>
   ${mineRooms.length ? `<section><h2>Tus salas abiertas</h2><ul class="list">${mineRooms.map(h => `<li><span class="grow"><b class="code">${h.S.code}</b> <span class="soft">${when(h.S.created)}</span></span><button class="btn" data-act="resume" data-c="${h.S.code}">Volver</button></li>`).join('')}</ul></section>` : ''}
   ${games.length ? `<section><h2>Partidas registradas</h2><ul class="list">${games.map(([k, g]) => `<li><span class="grow"><b class="code">${esc(g.code)}</b> <span class="soft">${when(g.created)}, ${g.log.length} ${g.log.length === 1 ? 'ronda' : 'rondas'}</span></span><button class="btn quiet" data-act="game" data-k="${esc(k)}">Ver</button></li>`).join('')}</ul></section>` : ''}
  </div>`;
}
const timeOpts = v => [15, 20, 30, 45, 60, 90, 120, 180].map(t => `<option value="${t}" ${t === v ? 'selected' : ''}>${t < 120 ? t + ' segundos' : t / 60 + ' minutos'}</option>`).join('');
const when = t => new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

document.addEventListener('submit', e => {
  e.preventDefault();
  const f = new FormData(e.target), name = String(f.get('name')).trim();
  if (!name) return toast('Escribe tu nombre');
  store.set('name', name);
  if (e.target.dataset.form === 'new') {
    const c = rnd(5, ABC);
    const s = newRoom(c, { time: +f.get('time'), start: Math.round(+f.get('start')), wheel: f.get('wheel'), any: !!f.get('any'), play: !!f.get('play') }, Date.now());
    if (s.cfg.play) act(s, [], { type: 'join', pid, name }, Date.now());
    store.set('host:' + c, { S: s, LOG: [] });
    enter(c, name); share();
  } else {
    const c = String(f.get('code')).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (c.length !== 5) return toast('El código tiene 5 caracteres');
    enter(c, name);
  }
});

/* ---------- Conexión ---------- */
function enter(c, name) {
  leave();
  code = c; myName = name;
  const h = store.get('host:' + c); host = !!h;
  S = h ? h.S : null; LOG = h ? h.LOG : [];
  entered = host; lastPong = Date.now();
  if (host) for (const id in S.players) if (S.players[id].on) seen[id] = Date.now();
  history.replaceState(null, '', '#' + c); try { sessionStorage.setItem('in', JSON.stringify({ c, name })); } catch {}
  if (S) syncMine();
  render();
  net = connect(c, { onMessage, onStatus: v => { online = v; paintStatus(); }, topics: host ? ['u'] : ['s', 'l', 'p'] });
  timers = [setInterval(beat, 2000), setInterval(tick, 200)];
  keepAwake();
}
function leave() {
  net?.close(); net = null; timers.forEach(clearInterval); timers = [];
  S = null; LOG = []; mine = {}; stack = []; prev = {}; seq = 0; myRound = -1; offset = 0; bestRtt = 1e9; seen = {}; entered = false; online = false; lastTick = null;
  lock?.release?.().catch(() => {}); lock = null;
}
function exit() { leave(); try { sessionStorage.removeItem('in'); } catch {} history.replaceState(null, '', location.pathname); home('new'); }
async function keepAwake() { try { lock = await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (!document.hidden && net) { keepAwake(); bestRtt = 1e9; beat(); } });

function onMessage(t, m) {
  if (t === 'up') { if (host) { publish(); net?.send('l', { created: S.created, log: LOG }, true); } else beat(); return; }
  if (host) {
    if (t !== 'u' || !m || typeof m.pid !== 'string' || m.pid.length > 20) return;
    seen[m.pid] = Date.now();
    if (m.type === 'ping') { net.send('p', { pid: m.pid, t: m.t, h: Date.now() }); return; }
    if (['join', 'bet', 'result'].includes(m.type)) { delete m.host; run(m); }
    return;
  }
  if (t === 'p') {
    if (m.pid !== pid) return;
    const rtt = Date.now() - m.t; lastPong = Date.now();
    if (rtt >= 0 && rtt < bestRtt) { bestRtt = rtt; offset = m.h + rtt / 2 - Date.now(); }
  } else if (t === 's') {
    if (S && (m.created < S.created || (m.created === S.created && m.v <= S.v))) return;
    S = m;
    if (S.players[pid]) entered = true;
    else if (entered && S.phase !== 'end') { exit(); toast('La banca te ha sacado de la sala'); return; }
    syncMine(); save(); render();
  } else if (t === 'l') {
    if (m.log.length || !LOG.length) { LOG = m.log; save(); paintSide(); }
  }
}

// Latido: los jugadores miden el reloj de la banca, piden sitio y reenvían su apuesta hasta que consta.
let beats = 0;
function beat() {
  if (!net) return;
  if (host) {
    let ch = false;
    for (const [id, p] of Object.entries(S.players)) { const on = id === pid || Date.now() - (seen[id] || 0) < 25000; if (p.on !== on) { p.on = on; ch = true; } }
    if (ch) commit();
    return;
  }
  if (beats++ % 3 === 0 || bestRtt > 1e6) net.send('u', { type: 'ping', pid, t: Date.now() });
  if (!entered && S?.phase !== 'end') net.send('u', { type: 'join', pid, name: myName });
  if (pending()) sendBet();
  paintStatus();
}
const pending = () => S && myRound === S.round && ['bets', 'wait'].includes(S.phase) && seq > (S.bets[pid]?.seq || 0);
const sendBet = () => send({ type: 'bet', pid, round: S.round, seq, at, b: mine });
const send = m => host ? run(m) : net?.send('u', m);

function run(a) { const n = LOG.length, last = LOG.at(-1); if (act(S, LOG, a, Date.now())) commit(n !== LOG.length || last !== LOG.at(-1)); }
function commit(logToo) {
  S.v++; store.set('host:' + code, { S, LOG }); save(); syncMine(); render();
  if (logToo) net?.send('l', { created: S.created, log: LOG }, true);
  clearTimeout(pubT); pubT = setTimeout(publish, 120);
}
function publish() { if (S && host) net?.send('s', S, true); }
function save() { if (LOG.length) store.set(`game:${code}:${S.created}`, { code, created: S.created, log: LOG }); }

function syncMine() {
  if (!S) return;
  if (S.round !== myRound) {
    if (sum(mine)) prev = mine;
    myRound = S.round; stack = [];
    mine = { ...(S.bets[pid]?.b || {}) }; seq = S.bets[pid]?.seq || 0;
  } else if ((S.bets[pid]?.seq || 0) > seq) { mine = { ...S.bets[pid].b }; seq = S.bets[pid].seq; }
}

/* ---------- Apostar ---------- */
function change(next) {
  if (!canBet()) return toast(S.phase === 'bets' || S.phase === 'wait' ? 'No va más' : 'Espera a que se abran las apuestas');
  if (sum(next) > S.players[pid].bal) return toast('No te quedan fichas para eso');
  stack.push(mine); mine = next; seq++; at = now(); sendBet(); paintChips(); paintTop(); paintTools();
}
function place(k) {
  if (!k) return;
  const B = betsFor(S.cfg.wheel)[k]; flash(B.nums, k);
  if (canBet() && free() < coin) return toast(free() ? `Solo te quedan ${fmt(free())}` : 'No te quedan fichas');
  const n = sum(mine);
  change({ ...mine, [k]: (mine[k] || 0) + coin });
  if (sum(mine) !== n) { toast(`${B.label}, paga ${B.pays} a 1`); navigator.vibrate?.(8); }
}
const tools = {
  undo() { if (canBet() && stack.length) { mine = stack.pop(); seq++; at = now(); sendBet(); paintChips(); paintTop(); paintTools(); } },
  clear() { if (sum(mine)) change({}); },
  repeat() { if (!sum(prev)) return; const n = { ...mine }; for (const k in prev) n[k] = (n[k] || 0) + prev[k]; change(n); },
  double() { if (sum(mine)) change(Object.fromEntries(Object.entries(mine).map(([k, v]) => [k, v * 2]))); },
};

/* ---------- Tapete ---------- */
let G = null, builtFor = '';
const wideTable = () => innerWidth >= 760;
function geo() {
  const h = wideTable();
  return h ? { h, W: 14 * 64, H: 4.6 * 76, xy: (L, s) => [L * 64, (3 - s) * 76], inv: (x, y) => [x / 64, 3 - y / 76] }
           : { h, W: 4.6 * 84, H: 14 * 48, xy: (L, s) => [(s + 1.6) * 84, L * 48], inv: (x, y) => [y / 48, x / 84 - 1.6] };
}
function buildTable() {
  const wh = S.cfg.wheel, key = wh + wideTable();
  if (builtFor === key && $('#table svg')) return;
  builtFor = key; G = geo();
  const cell = (k, L0, s0, L1, s1, txt, fill, cls, rot) => {
    const [xa, ya] = G.xy(L0, s0), [xb, yb] = G.xy(L1, s1), x = Math.min(xa, xb), y = Math.min(ya, yb), w = Math.abs(xa - xb), h = Math.abs(ya - yb);
    const cx = x + w / 2, cy = y + h / 2;
    return `<g data-k="${k}" tabindex="0" role="button" aria-label="${betsFor(wh)[k].label}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/><text class="${cls}" x="${cx}" y="${cy}" ${rot && !G.h ? `transform="rotate(-90 ${cx} ${cy})"` : ''}>${txt}</text></g>`;
  };
  const F = { rojo: 'var(--red)', negro: 'var(--black)', verde: 'var(--zero)' };
  let c = wh === '00' ? cell('n0', 0, 0, 1, 1.5, '0', F.verde, 'big') + cell('n37', 0, 1.5, 1, 3, '00', F.verde, 'big') : cell('n0', 0, 0, 1, 3, '0', F.verde, 'big');
  for (let n = 1; n <= 36; n++) { const L = Math.ceil(n / 3), s = (n - 1) % 3; c += cell('n' + n, L, s, L + 1, s + 1, n, F[color(n)], 'big'); }
  for (let i = 0; i < 3; i++) c += cell('c' + i, 13, i, 14, i + 1, '2 a 1', 'var(--felt)', 'mid') + cell('d' + i, 1 + 4 * i, -.8, 5 + 4 * i, 0, `${i + 1}ª docena`, 'var(--felt)', 'mid', 1);
  ['1–18', 'Par', 'Rojo', 'Negro', 'Impar', '19–36'].forEach((t, i) => { c += cell('e' + i, 1 + 2 * i, -1.6, 3 + 2 * i, -.8, t, i === 2 ? F.rojo : i === 3 ? F.negro : 'var(--felt)', 'mid', 1); });
  // El borde del tapete es el temporizador: se vacía hasta el «no va más».
  const p = 7, el = $('#table'); el.className = G.h ? 'h' : '';
  el.innerHTML = `<svg viewBox="${-p - 3} ${-p - 3} ${G.W + 2 * p + 6} ${G.H + 2 * p + 6}" aria-label="Tapete de apuestas">
    <rect id="base" x="${-p}" y="${-p}" width="${G.W + 2 * p}" height="${G.H + 2 * p}" rx="6"/><rect id="drain" x="${-p}" y="${-p}" width="${G.W + 2 * p}" height="${G.H + 2 * p}" rx="6" pathLength="1000" stroke-dasharray="1000 1000"/>
    <g class="cells">${c}</g><g id="chips"></g></svg>`;
  const svg = $('svg', el);
  svg.addEventListener('click', e => {
    const m = svg.getScreenCTM().inverse(), q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    place(betAt(wh, ...G.inv(q.x, q.y)));
  });
  svg.addEventListener('keydown', e => { const g = e.target.closest('[data-k]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); place(g.dataset.k); } });
}
let flashT;
function flash(nums, k) {
  document.querySelectorAll('.lit').forEach(e => e.classList.remove('lit')); clearTimeout(flashT);
  for (const n of nums) $(`.cells [data-k="n${n}"]`)?.classList.add('lit');
  $(`.cells [data-k="${k}"]`)?.classList.add('lit');
  flashT = setTimeout(() => document.querySelectorAll('.lit').forEach(e => e.classList.remove('lit')), 420);
}
function paintChips() {
  const g = $('#chips'); if (!g) return;
  const B = betsFor(S.cfg.wheel);
  g.innerHTML = Object.entries(S.phase === 'lobby' || S.phase === 'end' ? {} : mine).map(([k, a]) => {
    let [x, y] = G.xy(B[k].L, B[k].s); const [, bg, fg = '#fff'] = [...COINS].reverse().find(c => a >= c[0]);
    if (/^[de]/.test(k)) G.h ? x += k[0] === 'd' ? 56 : 46 : y -= k[0] === 'd' ? 62 : 31; // que la ficha no tape el nombre
    const t = a >= 10000 ? Math.floor(a / 1000) + 'k' : a;
    return `<g class="chip" transform="translate(${x} ${y})"><circle r="15" fill="${bg}" stroke="#04181d" stroke-width="1"/><circle r="12.6" fill="none" stroke="${fg}" stroke-width="3.4" stroke-dasharray="5 4.9"/><circle r="10.6" fill="${bg}"/><text fill="${fg}" ${String(t).length > 3 ? 'style="font-size:9.5px"' : ''}>${t}</text></g>`;
  }).join('');
}

/* ---------- Pintar sala ---------- */
function render() {
  if (!S) {
    app.innerHTML = `<div class="home"><h1 class="code">${esc(code)}</h1><p id="wait">Buscando la sala…</p><button class="btn quiet" data-act="exit">Volver al inicio</button></div>`;
    return;
  }
  if (S.phase === 'end') return finale();
  if (!$('.room')) {
    builtFor = '';
    app.innerHTML = `<div class="room"><header class="top"><button data-act="share" aria-label="Invitar a la sala"><span class="code">${code}</span><small>Invitar</small></button><div id="clock" role="timer"></div><div class="bal" id="bal"></div></header>
     <div class="off" id="off" hidden></div><p class="say" id="say" aria-live="polite"></p>
     <div class="wrap"><div class="main"><div id="panel"></div><div id="table"></div></div><div class="side stack" id="side"></div></div>
     <div class="dock" id="dock"><div class="chips">${COINS.map(([v, c, t]) => `<button class="coin" style="--c:${c};${t ? `--t:${t};border-color:#7d9298` : ''}" data-act="coin" data-v="${v}" aria-label="Ficha de ${v}">${v}</button>`).join('')}</div>
     <div class="tools"><button class="btn" data-act="undo">Deshacer</button><button class="btn" data-act="clear">Borrar</button><button class="btn" data-act="repeat">Repetir</button><button class="btn" data-act="double">Doblar</button></div></div></div>`;
  }
  buildTable(); paintTop(); paintPanel(); paintChips(); paintTools(); paintSide(); paintStatus(); tick();
  document.querySelectorAll('.won').forEach(e => e.classList.remove('won'));
  if (S.phase === 'done') $(`.cells [data-k="n${S.result}"]`)?.classList.add('won');
}
function paintTop() {
  const me = S.players[pid];
  $('#bal').innerHTML = me ? `${fmt(free())}<small>${sum(mine) && S.phase !== 'done' ? `Apostado ${fmt(sum(mine))}` : 'fichas'}</small>` : `Banca<small>Ronda ${S.round || 1}</small>`;
}
function paintTools() {
  const me = !!S.players[pid]; $('#dock').hidden = !me; if (!me) return;
  document.querySelectorAll('.coin').forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === coin));
  const ok = canBet(), dis = { undo: !stack.length, clear: !sum(mine), repeat: !sum(prev), double: !sum(mine) };
  for (const k in dis) $(`.tools [data-act=${k}]`).disabled = !ok || dis[k];
}
function paintPanel() {
  const p = $('#panel');
  if (!host) { p.innerHTML = S.cfg.any && S.phase === 'wait' && S.players[pid] ? `<div class="host"><button class="btn main wide" data-act="pick">Poner el número que ha salido</button></div>` : ''; return; }
  const n = Object.keys(S.players).length;
  p.innerHTML = `<div class="host">${{
    lobby: `<button class="btn main wide" data-act="open" ${n ? '' : 'disabled'}>Abrir apuestas</button>`,
    bets: `<div class="row"><button class="btn grow" data-act="extend">Dar 15 s más</button><button class="btn grow" data-act="close">Cerrar ya</button></div>`,
    wait: `<button class="btn main wide" data-act="pick">Poner el número que ha salido</button>`,
    done: `<button class="btn main wide" data-act="open">Abrir apuestas de la ronda ${S.round + 1}</button>`,
  }[S.phase]}${S.phase === 'lobby' || S.phase === 'done' ? `<div class="row"><select data-act="time" aria-label="Tiempo para apostar">${timeOpts(S.cfg.time)}</select>${S.phase === 'done' ? '<button class="btn grow" data-act="fix">Corregir número</button>' : ''}</div>` : ''}</div>`;
}
function paintSide() {
  const el = $('#side'); if (!el) return;
  const rows = Object.entries(S.players).sort((a, b) => b[1].bal - a[1].bal);
  el.innerHTML = `${S.hist.length ? `<section><h2>Últimos números</h2><div class="last" style="margin-top:8px">${[...S.hist].reverse().map(n => `<i class="${color(n)}">${show(n)}</i>`).join('')}</div></section>` : ''}
   <section><h2>Jugadores</h2><ul class="list">${rows.map(([id, p]) => {
     const b = sum(S.bets[id]?.b), r = S.res[id], d = r && r.ret - r.stake;
     const st = S.phase === 'done' ? (r?.stake ? (d > 0 ? `Gana ${fmt(d)}` : d < 0 ? `Pierde ${fmt(-d)}` : 'Se queda igual') : 'No apostó') : b ? `Apuesta ${fmt(b)}` : S.phase === 'bets' ? 'Sin apuestas' : '';
     return `<li><span class="grow"><b>${esc(p.name)}</b>${id === pid ? ' (tú)' : ''}${p.on ? '' : ' <span class="soft">desconectado</span>'}<br><small class="soft">${st}</small></span><b>${fmt(p.bal)}</b>${host ? `<button class="btn quiet" data-act="player" data-p="${esc(id)}" aria-label="Opciones de ${esc(p.name)}">⋯</button>` : ''}</li>`; }).join('') || '<li class="soft">Aún no ha entrado nadie. Comparte el código.</li>'}</ul></section>
   <div class="row"><button class="btn quiet" data-act="log" ${LOG.length ? '' : 'disabled'}>Registro de la partida</button>${host ? '<button class="btn quiet" data-act="end">Terminar partida</button>' : ''}<button class="btn quiet" data-act="exit">Salir</button></div>`;
}
function paintStatus() {
  const o = $('#off'); 
  if (!S) { const w = $('#wait'); if (w && Date.now() - lastPong > 9000) w.textContent = online ? 'No encuentro esta sala. Comprueba el código y que quien la creó tenga la página abierta.' : 'Sin conexión. Reintentando…'; return; }
  if (!o) return;
  const t = !online ? 'Sin conexión. Reintentando…' : !host && Date.now() - lastPong > 20000 ? 'La banca no responde. Pídele que abra la página en su móvil.' : '';
  o.hidden = !t; o.textContent = t;
}
let wasOpen = null;
function tick() {
  if (!S || !$('.room')) return;
  if (host && S.phase === 'bets' && Date.now() >= S.deadline) return run({ type: 'tick' });
  const c = $('#clock'), left = S.phase === 'bets' ? Math.max(0, S.deadline - now()) : 0, sec = Math.ceil(left / 1000);
  c.className = left && sec <= 10 ? 'hot' : '';
  const html = S.phase === 'done' ? `<span class="n ${color(S.result)}">${show(S.result)}</span>` : S.phase === 'bets' && left ? (sec >= 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : String(sec)) : S.phase === 'lobby' ? '–' : '0';
  if (c.innerHTML !== html) { c.innerHTML = html; if (left && sec <= 5) navigator.vibrate?.(40); }
  $('#drain').setAttribute('stroke-dashoffset', S.phase === 'bets' ? 1000 * (1 - Math.min(1, left / S.span)) : 1000);
  $('#drain').style.visibility = left ? '' : 'hidden';
  const isOpen = left > 0;
  $('#table').classList.toggle('locked', !isOpen && S.phase !== 'done');
  if (wasOpen !== isOpen) { if (wasOpen && S.phase !== 'done') navigator.vibrate?.([120, 60, 120]); wasOpen = isOpen; paintTools(); }
  const say = $('#say'), r = S.res[pid], d = r ? r.ret - r.stake : 0;
  const txt = S.phase === 'lobby' ? (host ? 'Cuando estéis todos, abre las apuestas' : 'Esperando a que la banca abra las apuestas')
    : isOpen ? 'Hagan sus apuestas' : S.phase !== 'done' ? 'No va más. Girad la ruleta'
    : !r?.stake ? `Sale ${show(S.result)} ${color(S.result)}` : d > 0 ? `Sale ${show(S.result)} ${color(S.result)}. Ganas ${fmt(d)}` : d < 0 ? `Sale ${show(S.result)} ${color(S.result)}. Pierdes ${fmt(-d)}` : `Sale ${show(S.result)} ${color(S.result)}. Te quedas igual`;
  if (say.textContent !== txt) { say.textContent = txt; say.className = 'say' + (S.phase === 'done' && d > 0 ? ' win' : ''); }
}
function finale() {
  dlg.close();
  const rows = Object.values(S.players).sort((a, b) => b.bal - a.bal);
  app.innerHTML = `<div class="home"><h1>Fin de la partida</h1><p class="soft">Sala ${code}, ${LOG.length || S.round} rondas</p>
   <ol class="list">${rows.map((p, i) => `<li><span class="num" style="font-size:26px;width:34px">${i + 1}</span><b class="grow">${esc(p.name)}</b><b>${fmt(p.bal)}</b></li>`).join('')}</ol>
   <div class="stack"><button class="btn main" data-act="exit">Volver al inicio</button><button class="btn quiet" data-act="log" ${LOG.length ? '' : 'disabled'}>Registro de la partida</button></div></div>`;
}

/* ---------- Diálogos ---------- */
const link = () => location.origin + location.pathname + '#' + code;
function share() {
  const q = qrcode(0, 'M'); q.addData(link()); q.make();
  open(`<div class="stack"><p style="text-align:center">Código de la sala</p><p class="code" style="font-size:52px;line-height:1;text-align:center">${code}</p><div class="qr">${q.createSvgTag({ cellSize: 4, margin: 0, scalable: true })}</div>
   <button class="btn main" data-act="send">Compartir enlace</button><button class="btn quiet" data-act="shut">Ir a la mesa</button></div>`);
}
let picked = null, fixing = false;
function pick(fix) {
  picked = null; fixing = fix; const dz = S.cfg.wheel === '00';
  const b = (n, z) => `<button class="${color(n)} ${z ? 'z' : ''}" data-act="n" data-n="${n}" aria-pressed="false">${show(n)}</button>`;
  open(`<div class="stack"><h2>${fix ? 'Número correcto' : '¿Qué número ha salido?'}</h2>${fix ? '<p class="soft">Se deshace el pago anterior y se vuelve a calcular.</p>' : ''}
   <div class="pick ${dz ? 'dz' : ''}">${b(0, 1)}${dz ? b(37, 1) : ''}${Array.from({ length: 36 }, (_, i) => b(i + 1)).join('')}</div>
   <button class="btn main" id="ok" data-act="ok" disabled>Elige un número</button></div>`);
}
function showLog(g, back) {
  const names = [...new Set(g.log.flatMap(r => r.p.map(p => p[0])))];
  open(`<div class="stack"><h2>Partida ${esc(g.code)}, ${when(g.created)}</h2><div class="scroll"><table><thead><tr><th>Ronda</th><th>Sale</th>${names.map(n => `<th>${esc(n)}</th>`).join('')}</tr></thead><tbody>
   ${[...g.log].reverse().map(r => `<tr><td>${r.r}</td><td><span class="pill ${color(r.n)}" style="margin-left:auto">${show(r.n)}</span></td>${names.map(n => { const p = r.p.find(p => p[0] === n), d = p && p[2] - p[1]; return `<td>${!p || !p[1] ? '–' : (d > 0 ? '+' : d < 0 ? '−' : '') + fmt(Math.abs(d))}</td>`; }).join('')}</tr>`).join('')}</tbody>
   <tfoot><tr><th>Saldo</th><th></th>${names.map(n => { const p = g.log.findLast(r => r.p.some(p => p[0] === n)).p.find(p => p[0] === n); return `<th>${fmt(p[3])}</th>`; }).join('')}</tr></tfoot></table></div>
   <button class="btn main" data-act="csv">Descargar CSV</button>${back ? `<button class="btn quiet" data-act="del" data-k="${esc(back)}">Borrar esta partida</button>` : ''}<button class="btn quiet" data-act="shut">Cerrar</button></div>`);
  shown = g;
}
let shown = null;
function csv(g) {
  const q = s => { s = String(s); if (/^[=+\-@]/.test(s) && isNaN(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const L = [['Ronda', 'Hora', 'Número', 'Color', 'Jugador', 'Apostado', 'Cobrado', 'Resultado', 'Saldo'], ...g.log.flatMap(r => r.p.map(p => [r.r, new Date(r.t).toLocaleString('es-ES'), show(r.n), color(r.n), p[0], p[1], p[2], p[2] - p[1], p[3]]))];
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + L.map(r => r.map(q).join(';')).join('\r\n')], { type: 'text/csv' })); a.download = `ruleta-${g.code}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const sure = (t, label, a, data = '') => open(`<div class="stack"><h2>${t}</h2><button class="btn main" data-act="${a}" ${data}>${label}</button><button class="btn quiet" data-act="shut">Cancelar</button></div>`);

const acts = {
  tab: d => home(d.t), resume: d => enter(d.c, store.get('name', '')), game: d => showLog(store.get(d.k), d.k),
  del: d => { store.del(d.k); dlg.close(); home(); },
  exit, share, shut: () => dlg.close(),
  async send() {
    const m = { title: 'Ruleta en casa', text: `Entra en la mesa de ruleta, código ${code}`, url: link() };
    try { if (navigator.share) await navigator.share(m); else { await navigator.clipboard.writeText(m.url); $('#dlg [data-act=send]').textContent = 'Enlace copiado'; } } catch {}
  },
  coin: d => { coin = +d.v; paintTools(); }, ...tools,
  open: () => run({ type: 'open' }), extend: () => run({ type: 'extend' }), close: () => run({ type: 'close' }),
  pick: () => pick(false), fix: () => pick(true),
  n: (d, el) => { picked = +d.n; document.querySelectorAll('.pick button').forEach(b => b.setAttribute('aria-pressed', b === el)); $('#ok').disabled = false; $('#ok').textContent = `Confirmar ${show(picked)} ${color(picked)}`; },
  ok: () => { send(fixing ? { type: 'fix', n: picked } : { type: 'result', pid, host, round: S.round, n: picked }); dlg.close(); },
  log: () => showLog({ code, created: S.created, log: LOG }),
  player: d => { const p = S.players[d.p]; open(`<div class="stack"><h2>${esc(p.name)}</h2><p class="soft">Tiene ${fmt(p.bal)} fichas</p><button class="btn main" data-act="topup" data-p="${esc(d.p)}">Darle ${fmt(S.cfg.start)} fichas</button><button class="btn quiet" data-act="kick" data-p="${esc(d.p)}">Sacar de la sala</button><button class="btn quiet" data-act="shut">Cancelar</button></div>`); },
  topup: d => { run({ type: 'topup', pid: d.p, amt: S.cfg.start }); dlg.close(); },
  kick: d => { run({ type: 'kick', pid: d.p }); dlg.close(); },
  end: () => sure('¿Terminar la partida?', 'Terminar y ver clasificación', 'end2'),
  end2: () => { dlg.close(); run({ type: 'end' }); },
  csv: () => csv(shown),
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled && b.tagName !== 'SELECT') acts[b.dataset.act]?.(b.dataset, b); });
document.addEventListener('change', e => { if (e.target.dataset.act === 'time') run({ type: 'time', time: +e.target.value }); });
let rs; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => { if (S && $('.room')) render(); }, 150); });
addEventListener('hashchange', () => { if (!net) home(); });

let inRoom = null; try { inRoom = JSON.parse(sessionStorage.getItem('in')); } catch {}
const hash = location.hash.slice(1).toUpperCase();
if (inRoom && (!hash || hash === inRoom.c)) enter(inRoom.c, inRoom.name); else home();
