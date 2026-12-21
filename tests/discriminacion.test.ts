import assert from 'node:assert/strict';
import { ENCABEZADOS_CSV_ESTADISTICAS, etiquetaIndice, filasCsvEstadisticas, motivoSinIndice, type Discriminacion } from '../src/lib/discriminacion.ts';

assert.equal(etiquetaIndice(null), '—');
assert.equal(etiquetaIndice(0.55), 'Excelente');
assert.equal(etiquetaIndice(0.4), 'Excelente');
assert.equal(etiquetaIndice(0.35), 'Buena');
assert.equal(etiquetaIndice(0.2), 'Aceptable');
assert.equal(etiquetaIndice(0.1), 'Débil');
assert.equal(etiquetaIndice(0), 'Débil');
assert.match(etiquetaIndice(-0.2), /Revisar/);
assert.equal(etiquetaIndice('0.45' as unknown as number), 'Excelente'); // Postgres devuelve numeric como texto

const d = (p: Partial<Discriminacion>): Discriminacion => ({ orden: 1, tipo: 'opcion_multiple', intentos: 12, grupo: 3, pct_alto: 100, pct_bajo: 0, indice: 1, ...p });
assert.equal(motivoSinIndice(d({ tipo: 'ensayo', indice: null })), 'No aplica a ensayos');
assert.match(motivoSinIndice(d({ intentos: 4, indice: null })), /10 intentos enviados \(hay 4\)/);
assert.equal(motivoSinIndice(d({})), '');
assert.equal(motivoSinIndice(undefined), '');

const stats = [
  { orden: 1, enunciado: 'P1', tipo: 'opcion_multiple', puntaje: '5.00', respondieron: 12, correctas: 6, promedio: '2.50', pct_correcto: '50.0' },
  { orden: 2, enunciado: 'Ensayo', tipo: 'ensayo', puntaje: 15, respondieron: 3, correctas: 0, promedio: null, pct_correcto: null },
];
const filas = filasCsvEstadisticas(stats, [d({}), d({ orden: 2, tipo: 'ensayo', pct_alto: null, pct_bajo: null, indice: null })], { opcion_multiple: 'Opción múltiple', ensayo: 'Ensayo' });
assert.equal(filas.length, 2);
assert.equal(filas[0].length, ENCABEZADOS_CSV_ESTADISTICAS.length);
assert.deepEqual(filas[0], ['1', 'P1', 'Opción múltiple', '5', '12', '6', '50', '2.5', '100', '0', '1', 'Excelente']);
assert.equal(filas[1][10], '');
assert.equal(filas[1][11], 'No aplica a ensayos');
// Sin índice calculado para esa pregunta: no falla
assert.equal(filasCsvEstadisticas(stats, [])[0][10], '');
console.log('discriminacion: OK');
