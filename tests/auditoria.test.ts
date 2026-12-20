import assert from 'node:assert/strict';
import { filasCsvAuditoria, limitesDia, ocultaPorDefecto, resumenDetalle, textoAccion, textoActor } from '../src/lib/auditoria.ts';

assert.equal(textoAccion('publicar_notas'), 'Notas publicadas');
assert.equal(textoAccion('accion_rara_nueva'), 'Accion rara nueva');
assert.equal(textoActor('docente'), 'Docente');
assert.equal(textoActor(null), '—');
assert.ok(ocultaPorDefecto('insert_evaluacion_pregunta'));
assert.ok(!ocultaPorDefecto('publicar_notas'));

// Nunca muestra claves ni contenido de preguntas
const r = resumenDetalle({ titulo: 'Examen 1', clave: 'B', calculo: 'x+1', opciones: ['a'], respuestas_aceptadas: ['7'], enunciado: 'Cuánto es', numero: 3 });
assert.equal(r, 'titulo: Examen 1 · numero: 3');
assert.ok(!/clave|calculo|opciones|enunciado/.test(r));
assert.equal(resumenDetalle(null), '');
assert.equal(resumenDetalle([1, 2]), '');
assert.equal(resumenDetalle({ a: { b: 1 } }), 'a: …');
assert.equal(resumenDetalle('{"x":1,"clave":"A"}'), 'x: 1');
assert.ok(resumenDetalle({ t: 'x'.repeat(500) }).length <= 140);

// Días en hora de Caracas
assert.equal(limitesDia('2026-12-20', false), '2026-12-20T04:00:00.000Z');
assert.equal(limitesDia('2026-12-20', true), '2026-12-21T04:00:00.000Z');
assert.equal(limitesDia('basura', false), null);

const csv = filasCsvAuditoria([{ id: 1, universidad_id: 'u', creado_en: '2026-12-20T15:00:00Z', actor_tipo: 'docente', actor_id: null, accion: 'publicar_notas', entidad: 'evaluacion', entidad_id: 'e', detalle: { clave: 'A', n: 2 } }]);
assert.equal(csv.length, 1);
assert.equal(csv[0][1], 'Docente');
assert.equal(csv[0][2], 'Notas publicadas');
assert.equal(csv[0][4], 'n: 2');
console.log('auditoria: OK');
