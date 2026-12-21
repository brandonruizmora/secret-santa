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
