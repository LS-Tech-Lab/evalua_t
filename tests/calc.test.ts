import assert from 'node:assert/strict';
import { calcular, cerrarParentesis, formatear } from '../src/lib/calc.ts';

assert.equal(calcular('2+3×4'), 14);
assert.equal(calcular('(2+3)×4'), 20);
assert.equal(calcular('10÷4'), 2.5);
assert.equal(calcular('1,5+1,5'), 3);
assert.equal(calcular('2−5'), -3);
assert.equal(calcular('-(2+3)'), -5);
assert.equal(calcular('2*-3'), -6);
assert.equal(calcular('.5+.5'), 1);
assert.equal(calcular(' 8 / 2 '), 4);
assert.equal(calcular(cerrarParentesis('2×(3+4')), 14);

for (const mala of ['', '2+', '(2+3', '2+3)', '1/0', '2**3', 'abc', '2;3', 'alert(1)', '1..2', '2 3']) {
  assert.throws(() => calcular(mala), undefined, `debía fallar: «${mala}»`);
}

assert.equal(formatear(12.5), '12,5');
assert.equal(formatear(2 / 3, 4), '0,6667');
assert.equal(formatear(100), '100');
console.log('calculadora: todas las pruebas pasaron');
