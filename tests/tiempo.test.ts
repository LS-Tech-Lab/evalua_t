import assert from 'node:assert/strict';
import { duracion, faltan, iniciales, nombrePropio, saludo } from '../src/lib/tiempo.ts';

const MIN = 60000, H = 60 * MIN, D = 24 * H;
assert.equal(duracion(0), 'menos de 1 min');
assert.equal(duracion(-5000), 'menos de 1 min');
assert.equal(duracion(30000), 'menos de 1 min');
assert.equal(duracion(35 * MIN), '35 min');
assert.equal(duracion(H), '1 h');
assert.equal(duracion(4 * H + 59 * MIN), '4 h 59 min');
assert.equal(duracion(47 * H + 59 * MIN), '47 h 59 min');
assert.equal(duracion(2 * D), '2 d');
assert.equal(duracion(2 * D + 5 * H + 20 * MIN), '2 d 5 h');
assert.equal(duracion(NaN), 'menos de 1 min');

assert.equal(faltan('2026-12-02T18:30:00Z', '2026-12-02T14:30:00Z'), 4 * H);

assert.equal(saludo(6), 'Buenos días');
assert.equal(saludo(12), 'Buenas tardes');
assert.equal(saludo(18), 'Buenas tardes');
assert.equal(saludo(19), 'Buenas noches');

assert.equal(nombrePropio('BARRIOS OQUENDO JOSE ANDRES'), 'Barrios Oquendo Jose Andres');
assert.equal(nombrePropio("o'brien-pérez ñandú"), "O'Brien-Pérez Ñandú");
assert.equal(iniciales('BARRIOS OQUENDO JOSE'), 'BO');
assert.equal(iniciales('  ana  '), 'A');
assert.equal(iniciales(''), '');
console.log('tiempo: ok');
