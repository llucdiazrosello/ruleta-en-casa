// Reglas de la mesa. Sin DOM ni red: lo ejecuta el móvil de la banca y se prueba con `npm test`.
// El 00 se guarda como 37.

export const REDS = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
export const show = n => n === 37 ? '00' : String(n);
export const color = n => n === 0 || n === 37 ? 'verde' : REDS.has(n) ? 'rojo' : 'negro';
export const sum = o => Object.values(o || {}).reduce((a, b) => a + b, 0);

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const all = range(1, 36);

// Cada apuesta: números que cubre, nombre y posición en el tapete.
// L = eje largo (0 cero, 1-13 números, 13-14 columnas); s = eje corto (0-3 números, negativo = docenas y sencillas).
export function buildBets(wheel) {
  const B = {};
  const inside = (nums, name, L, s) => {
    nums = [...nums].sort((a, b) => a - b);
    const label = nums.length > 4 ? `${name} ${show(nums[0])}–${show(nums.at(-1))}` : `${name} ${nums.map(show).join('/')}`;
    B['n' + nums.join('-')] = { nums, label, L, s, inside: true };
  };
  const c = n => Math.ceil(n / 3), r = n => (n - 1) % 3;
  for (const n of all) {
    const L = c(n) + .5, s = r(n) + .5;
    inside([n], 'Pleno', L, s);
    if (r(n) < 2) inside([n, n + 1], 'Caballo', L, s + .5);
    if (n < 34) inside([n, n + 3], 'Caballo', L + .5, s);
    if (r(n) < 2 && n < 33) inside([n, n + 1, n + 3, n + 4], 'Cuadro', L + .5, s + .5);
    if (r(n) === 0) inside([n, n + 1, n + 2], 'Transversal', L, 0);
    if (r(n) === 0 && n < 34) inside(range(n, n + 5), 'Seisena', L + .5, 0);
  }
  if (wheel === '00') {
    inside([0], 'Pleno', .5, .75); inside([37], 'Pleno', .5, 2.25);
    inside([0, 37], 'Caballo', .5, 1.5);
    inside([0, 1], 'Caballo', 1, .5); inside([0, 2], 'Caballo', 1, 1.25);
    inside([2, 37], 'Caballo', 1, 1.75); inside([3, 37], 'Caballo', 1, 2.5);
    inside([0, 1, 2], 'Transversal', 1, 1); inside([0, 2, 37], 'Transversal', 1, 1.5); inside([2, 3, 37], 'Transversal', 1, 2);
    inside([0, 1, 2, 3, 37], 'Cinco números', 1, 0);
    B['n0-1-2-3-37'].label = 'Cinco números 0/00/1/2/3';
  } else {
    inside([0], 'Pleno', .5, 1.5);
    for (const n of [1, 2, 3]) inside([0, n], 'Caballo', 1, n - .5);
    inside([0, 1, 2], 'Transversal', 1, 1); inside([0, 2, 3], 'Transversal', 1, 2);
    inside([0, 1, 2, 3], 'Cuadro', 1, 0);
  }
  const out = (key, label, nums, L, s) => { B[key] = { nums, label, L, s }; };
  for (const i of [0, 1, 2]) {
    out('d' + i, `${i + 1}ª docena`, range(1 + 12 * i, 12 + 12 * i), 3 + 4 * i, -.4);
    out('c' + i, `${i + 1}ª columna`, all.filter(n => r(n) === i), 13.5, i + .5);
  }
  [['e0', '1–18', n => n < 19], ['e1', 'Par', n => n % 2 === 0], ['e2', 'Rojo', n => REDS.has(n)],
   ['e3', 'Negro', n => !REDS.has(n)], ['e4', 'Impar', n => n % 2 === 1], ['e5', '19–36', n => n > 18]]
    .forEach(([k, l, f], i) => out(k, l, all.filter(f), 2 + 2 * i, -1.2));
  for (const b of Object.values(B)) b.pays = b.nums.length === 5 ? 6 : 36 / b.nums.length - 1;
  return B;
}
const cache = {};
export const betsFor = wheel => cache[wheel] ||= buildBets(wheel);

// Qué apuesta corresponde a un toque en (L, s).
export function betAt(wheel, L, s) {
  if (L < 0 || L >= 14 || s >= 3 || s < -1.6) return null;
  if (L >= 13) return s >= 0 ? 'c' + Math.floor(s) : null;
  if (s < -.12) return L < 1 ? null : s < -.8 ? 'e' + Math.floor((L - 1) / 2) : 'd' + Math.floor((L - 1) / 4);
  if (L < .78) return wheel === '00' ? (Math.abs(s - 1.5) < .2 ? 'n0-37' : s < 1.5 ? 'n0' : 'n37') : 'n0';
  let best = null, bd = 9;
  for (const [k, b] of Object.entries(betsFor(wheel))) {
    if (!b.inside || b.L < 1) continue;
    const d = Math.hypot(b.L - L, b.s - s) / (b.nums.length === 1 ? 1.6 : 1); // el centro de la casilla pesa más
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}

export const settle = (bets, n, wheel) => {
  const B = betsFor(wheel); let stake = 0, ret = 0;
  for (const [k, a] of Object.entries(bets || {})) { stake += a; if (B[k].nums.includes(n)) ret += a * (B[k].pays + 1); }
  return { stake, ret };
};

export const newRoom = (code, cfg, now) => ({
  v: 1, code, created: now, cfg, phase: 'lobby', round: 0, deadline: 0, players: {}, bets: {}, result: null, res: {}, hist: [],
});

const validBets = (S, pid, b) => {
  if (!b || typeof b !== 'object') return false;
  const B = betsFor(S.cfg.wheel), e = Object.entries(b);
  return e.length <= 160 && e.every(([k, a]) => Object.hasOwn(B, k) && Number.isInteger(a) && a > 0) && sum(b) <= S.players[pid].bal;
};
const validNumber = (S, n) => Number.isInteger(n) && n >= 0 && n <= (S.cfg.wheel === '00' ? 37 : 36);

function pay(S, log, n, now) {
  S.res = {}; S.result = n; S.phase = 'done';
  const p = [];
  for (const [pid, pl] of Object.entries(S.players)) {
    const r = settle(S.bets[pid]?.b, n, S.cfg.wheel);
    S.res[pid] = r; pl.bal += r.ret - r.stake;
    p.push([pl.name, r.stake, r.ret, pl.bal]);
  }
  log.push({ r: S.round, n, t: now, p });
  S.hist = log.slice(-14).map(x => x.n);
}

// Aplica una acción sobre S y log. Devuelve true si algo cambió.
export function act(S, log, a, now) {
  if (S.phase === 'end') return false;
  const P = S.players;
  switch (a.type) {
    case 'join': {
      const name = String(a.name || '').trim().slice(0, 14);
      if (!a.pid || !name) return false;
      if (P[a.pid]) return false;
      const same = Object.entries(P).find(([, p]) => p.name.toLowerCase() === name.toLowerCase());
      if (same && !same[1].on) { // vuelve desde otro móvil: recupera su sitio
        P[a.pid] = { ...same[1], on: true }; delete P[same[0]];
        for (const m of [S.bets, S.res]) if (m[same[0]]) { m[a.pid] = m[same[0]]; delete m[same[0]]; }
        return true;
      }
      let final = name, i = 2;
      while (Object.values(P).some(p => p.name.toLowerCase() === final.toLowerCase())) final = `${name} ${i++}`;
      P[a.pid] = { name: final, bal: S.cfg.start, on: true };
      return true;
    }
    case 'bet': {
      // Se acepta tras el cierre si se hizo antes de él y el mensaje llegó tarde.
      if (!P[a.pid] || a.round !== S.round || !['bets', 'wait'].includes(S.phase) || !(a.at <= S.deadline + 300)) return false;
      if (!(a.seq > (S.bets[a.pid]?.seq || 0)) || !validBets(S, a.pid, a.b)) return false;
      S.bets[a.pid] = { seq: a.seq, b: a.b };
      return true;
    }
    case 'open':
      if (!['lobby', 'done'].includes(S.phase)) return false;
      S.phase = 'bets'; S.round++; S.deadline = now + S.cfg.time * 1000; S.span = S.cfg.time * 1000;
      S.bets = {}; S.res = {}; S.result = null;
      return true;
    case 'extend':
      if (S.phase !== 'bets') return false;
      S.deadline += 15000; S.span = Math.max(S.span, S.deadline - now); return true;
    case 'close':
      if (S.phase !== 'bets') return false;
      S.phase = 'wait'; S.deadline = Math.min(S.deadline, now); return true;
    case 'tick':
      if (S.phase !== 'bets' || now < S.deadline) return false;
      S.phase = 'wait'; return true;
    case 'result':
      if (S.phase !== 'wait' || a.round !== S.round || !validNumber(S, a.n)) return false;
      if (!a.host && !(S.cfg.any && P[a.pid])) return false;
      pay(S, log, a.n, now); return true;
    case 'fix': // la banca se equivocó de número: deshace el pago y repite
      if (S.phase !== 'done' || !validNumber(S, a.n)) return false;
      for (const [pid, r] of Object.entries(S.res)) if (P[pid]) P[pid].bal -= r.ret - r.stake;
      log.pop(); pay(S, log, a.n, now); return true;
    case 'topup':
      if (!P[a.pid] || !Number.isInteger(a.amt) || a.amt <= 0) return false;
      P[a.pid].bal += a.amt; return true;
    case 'kick':
      if (!P[a.pid]) return false;
      delete P[a.pid]; delete S.bets[a.pid]; delete S.res[a.pid]; return true;
    case 'time':
      if (!(a.time >= 10 && a.time <= 300)) return false;
      S.cfg.time = a.time; return true;
    case 'end':
      if (S.phase === 'bets' || S.phase === 'wait') { S.bets = {}; }
      S.phase = 'end'; return true;
  }
  return false;
}
