import assert from 'node:assert/strict';
import { grupoDe } from '../src/lib/inicioDocente.ts';

const H = 3600e3;
const ahora = Date.parse('2026-12-02T18:00:00Z');
const iso = (h: number) => new Date(ahora + h * H).toISOString();
const ev = (estado: 'borrador' | 'publicada' | 'cerrada', abre: number | null, cierra: number | null, notas = false) =>
  ({ estado, abre_en: abre == null ? null : iso(abre), cierra_en: cierra == null ? null : iso(cierra), notas_publicadas: notas });

assert.equal(grupoDe(ev('borrador', null, null), ahora), 'borradores');
assert.equal(grupoDe(ev('borrador', -5, 5), ahora), 'borradores');
assert.equal(grupoDe(ev('publicada', -1, 2), ahora), 'ahora');
assert.equal(grupoDe(ev('publicada', null, null), ahora), 'ahora');
assert.equal(grupoDe(ev('publicada', 3, 6), ahora), 'proximas');
assert.equal(grupoDe(ev('publicada', -6, -1), ahora), 'cierre');   // se pasó la hora y sigue publicada
assert.equal(grupoDe(ev('publicada', -6, 0), ahora), 'cierre');    // justo en la hora de cierre
assert.equal(grupoDe(ev('publicada', -6, -1, true), ahora), null); // cerró por hora y ya publicó las notas: no está pendiente
assert.equal(grupoDe(ev('cerrada', -6, -1, false), ahora), 'cierre');
assert.equal(grupoDe(ev('cerrada', -6, -1, true), ahora), null);
console.log('inicioDocente: ok');
