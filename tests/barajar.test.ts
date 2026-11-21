import assert from 'node:assert/strict';
import { barajar, semillaDe } from '../src/lib/barajar.ts';

const base = Array.from({ length: 20 }, (_, i) => i);

// Estable: misma semilla, mismo orden (retomar el examen no cambia nada)
assert.deepEqual(barajar(base, 12345), barajar(base, 12345));
// Cambia con otra semilla
assert.notDeepEqual(barajar(base, 12345), barajar(base, 54321));
// Es una permutación: no pierde ni repite elementos
assert.deepEqual([...barajar(base, 7)].sort((a, b) => a - b), base);
// No modifica el original
const copia = [...base]; barajar(base, 99); assert.deepEqual(base, copia);
// Realmente mezcla (con 20 elementos es casi imposible que quede igual)
assert.notDeepEqual(barajar(base, 1), base);
// Casos borde
assert.deepEqual(barajar([], 1), []);
assert.deepEqual(barajar(['x'], 1), ['x']);
// Distribución razonable: el primer elemento no es siempre el mismo
const primeros = new Set(Array.from({ length: 200 }, (_, s) => barajar(base, s)[0]));
assert.ok(primeros.size > 10, `solo ${primeros.size} primeros distintos`);
// Semilla por pregunta distinta entre preguntas, igual para la misma
assert.equal(semillaDe(5, 'a'), semillaDe(5, 'a'));
assert.notEqual(semillaDe(5, 'a'), semillaDe(5, 'b'));

console.log('OK barajar: estable, permutación, sin mutar y bien repartido');
