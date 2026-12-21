import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanAnswers, cleanConfig, mutualExclusions, solve } from '../src/lib.js';

const people = ids => ids.map(id => ({ id, exclude: [] }));

test('nadie se regala a sí mismo y cada quien recibe exactamente un regalo', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  for (let i = 0; i < 500; i++) {
    const r = solve(ids, mutualExclusions(people(ids)), { noRecip: true });
    assert.equal(new Set(Object.values(r)).size, ids.length);
    for (const a of ids) { assert.notEqual(r[a], a); assert.notEqual(r[r[a]], a); }
  }
});

test('las exclusiones valen en ambos sentidos', () => {
  const ps = people(['a', 'b', 'c', 'd']); ps[0].exclude = ['b'];
  for (let i = 0; i < 300; i++) {
    const r = solve(ps.map(p => p.id), mutualExclusions(ps), { noRecip: false });
    assert.notEqual(r.a, 'b'); assert.notEqual(r.b, 'a');
  }
});

test('una sola cadena recorre a todos', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const r = solve(ids, mutualExclusions(people(ids)), { oneChain: true });
  let x = 'a', n = 0; do { x = r[x]; n++; } while (x !== 'a');
  assert.equal(n, ids.length);
});

test('devuelve null cuando es imposible', () => {
  const ps = people(['a', 'b', 'c']); ps[0].exclude = ['b', 'c'];
  assert.equal(solve(ps.map(p => p.id), mutualExclusions(ps), {}), null);
});

test('limpia respuestas según el tipo de campo', () => {
  const c = cleanConfig({ name: 'X' });
  const a = cleanAnswers({ ideas: ['Libro', '', 3], colores: ['#FF0000', 'rojo'], talla: 'M', notas: '  hola ', ajeno: 'x' }, c.fields);
  assert.deepEqual(a, { ideas: ['Libro'], colores: ['#ff0000'], talla: 'M', notas: 'hola' });
  assert.deepEqual(cleanAnswers({ talla: 'XXXL' }, c.fields), {});
});

test('config con valores por defecto seguros', () => {
  const c = cleanConfig({ name: '  Fiesta  ', currency: 'pesos', bmin: -5, date: 'mañana', palette: 'x' });
  assert.equal(c.name, 'Fiesta'); assert.equal(c.currency, 'MXN'); assert.equal(c.bmin, '');
  assert.equal(c.date, ''); assert.equal(c.palette, 'clasico'); assert.equal(c.noRecip, true);
  assert.ok(c.fields.length > 0);
});

import { getCookie, readGoogleIdToken, safeNext } from '../src/lib.js';
const jwt = claims => ['e30', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'firma'].join('.');

test('lee claims válidos de Google', () => {
  const now = 1_800_000_000;
  const u = readGoogleIdToken(jwt({ iss: 'https://accounts.google.com', aud: 'cid', exp: now + 300, sub: '123', email: 'a@b.com', email_verified: true, name: 'José Ñandú' }), 'cid', now);
  assert.deepEqual(u, { sub: '123', email: 'a@b.com', name: 'José Ñandú' });
});

test('rechaza id_token de otra app, vencido o sin verificar', () => {
  const now = 1_800_000_000, base = { iss: 'accounts.google.com', aud: 'cid', exp: now + 300, sub: '1', email: 'a@b.com' };
  assert.throws(() => readGoogleIdToken(jwt({ ...base, aud: 'otra' }), 'cid', now));
  assert.throws(() => readGoogleIdToken(jwt({ ...base, exp: now - 600 }), 'cid', now));
  assert.throws(() => readGoogleIdToken(jwt({ ...base, iss: 'evil.com' }), 'cid', now));
  assert.throws(() => readGoogleIdToken(jwt({ ...base, email_verified: false }), 'cid', now));
  assert.throws(() => readGoogleIdToken('basura', 'cid', now));
});

test('destino tras login solo interno', () => {
  assert.equal(safeNext('/panel/abc'), '/panel/abc');
  for (const bad of ['//evil.com', 'https://evil.com', '/\\evil.com', 'javascript:alert(1)', undefined]) assert.equal(safeNext(bad), '/');
});

test('lee cookies', () => {
  assert.equal(getCookie('a=1; ss_session=xyz; b=2', 'ss_session'), 'xyz');
  assert.equal(getCookie('', 'ss_session'), '');
});
