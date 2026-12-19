import assert from 'node:assert/strict';
import { esperaReintento, textoGuardado, ESPERA_MAX_MS } from '../src/lib/reintento.ts';

// Espera exponencial: 1, 2, 4, 8, 16 s y tope de 30 s
assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 20].map(esperaReintento), [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
assert.equal(esperaReintento(1000), ESPERA_MAX_MS, 'un número enorme de fallos no desborda');

// Entradas raras no rompen nada
assert.equal(esperaReintento(0), 1000);
assert.equal(esperaReintento(-3), 1000);
assert.equal(esperaReintento(NaN), 1000);
assert.equal(esperaReintento(2.9), 2000);

// Indicador: sin conexión manda sobre todo lo demás
assert.equal(textoGuardado('ok', false), 'Sin conexión — reintentando');
assert.equal(textoGuardado('guardando', false), 'Sin conexión — reintentando');
assert.equal(textoGuardado('nada', true), '');
assert.equal(textoGuardado('guardando', true), 'Guardando…');
assert.equal(textoGuardado('ok', true), 'Guardado');
assert.equal(textoGuardado('error', true), 'Error al guardar — reintentando');

console.log('reintento: ok');
