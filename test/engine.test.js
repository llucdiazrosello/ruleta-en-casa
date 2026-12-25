import test from 'node:test';
import assert from 'node:assert/strict';
import { betsFor, betAt, settle, newRoom, act } from '../js/engine.js';

const room = (cfg = {}) => {
  const S = newRoom('TEST1', { time: 30, start: 1000, wheel: '0', any: false, ...cfg }, 0), log = [];
  const go = (a, now = 1000) => act(S, log, a, now);
  go({ type: 'join', pid: 'a', name: 'Ana' }); go({ type: 'join', pid: 'b', name: 'Biel' });
  return { S, log, go };
};

test('están todas las apuestas de una mesa europea', () => {
  const n = {}; for (const b of Object.values(betsFor('0'))) if (b.inside) n[b.nums.length] = (n[b.nums.length] || 0) + 1;
  assert.deepEqual(n, { 1: 37, 2: 60, 3: 14, 4: 23, 6: 11 });
});

test('todas las apuestas dejan la misma ventaja: 36/37', () => {
  for (const [k, b] of Object.entries(betsFor('0'))) assert.equal(b.nums.length * (b.pays + 1), 36, k);
});

test('tocar el centro de la posición de cada apuesta la selecciona', () => {
  for (const w of ['0', '00']) for (const [k, b] of Object.entries(betsFor(w))) assert.equal(betAt(w, b.L, b.s), k, `${w} ${k}`);
});

test('pagos', () => {
  const w = (b, n) => settle(b, n, '0').ret;
  assert.equal(w({ n17: 10 }, 17), 360); assert.equal(w({ 'n14-17': 10 }, 14), 180);
  assert.equal(w({ d1: 10 }, 17), 30); assert.equal(w({ e2: 10 }, 0), 0); assert.equal(w({ e3: 10 }, 17), 20);
  assert.equal(settle({ 'n0-1-2-3-37': 10 }, 37, '00').ret, 70);
});

test('ronda completa y registro', () => {
  const { S, log, go } = room();
  assert.ok(go({ type: 'open' }));
  assert.ok(go({ type: 'bet', pid: 'a', round: 1, seq: 1, at: 2000, b: { n17: 100 } }));
  assert.ok(go({ type: 'bet', pid: 'b', round: 1, seq: 1, at: 2000, b: { e2: 50 } }));
  assert.ok(!go({ type: 'tick' }, 30999)); assert.ok(go({ type: 'tick' }, 31000));
  assert.ok(!go({ type: 'result', pid: 'a', round: 1, n: 17 }), 'un jugador no puede poner el número');
  assert.ok(go({ type: 'result', host: true, round: 1, n: 17 }));
  assert.equal(S.players.a.bal, 4500); assert.equal(S.players.b.bal, 950);
  assert.deepEqual(log[0].p, [['Ana', 100, 3600, 4500], ['Biel', 50, 0, 950]]);
  assert.ok(!go({ type: 'result', host: true, round: 1, n: 17 }), 'no paga dos veces');
  assert.ok(go({ type: 'fix', n: 18 }));
  assert.equal(S.players.a.bal, 900); assert.equal(S.players.b.bal, 1050); assert.equal(log.length, 1);
});

test('rechaza apuestas inválidas y tardías, acepta las que llegan con retraso', () => {
  const { S, go } = room(); go({ type: 'open' });
  const bet = (x, now) => go({ type: 'bet', pid: 'a', round: 1, seq: 1, at: 2000, b: { n1: 10 }, ...x }, now);
  assert.ok(!bet({ b: { n1: 1001 } })); assert.ok(!bet({ b: { n1: -5 } })); assert.ok(!bet({ b: { n99: 5 } }));
  assert.ok(!bet({ b: { constructor: 5 } }));
  go({ type: 'tick' }, 31000);
  assert.ok(!bet({ at: 32000 }, 32000)); assert.ok(bet({ at: 30900 }, 33000));
  assert.ok(!bet({ at: 30950 }, 33000), 'secuencia repetida'); assert.equal(S.bets.a.b.n1, 10);
});

test('nombres repetidos y vuelta desde otro móvil', () => {
  const { S, go } = room();
  go({ type: 'join', pid: 'c', name: 'ana' }); assert.equal(S.players.c.name, 'ana 2');
  S.players.b.on = false; S.players.b.bal = 77;
  go({ type: 'join', pid: 'z', name: 'Biel' }); assert.equal(S.players.z.bal, 77); assert.ok(!S.players.b);
});
