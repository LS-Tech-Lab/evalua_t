import assert from 'node:assert/strict';
import { estadoEfectivo } from '../src/lib/estadoEvaluacion.ts';

const H = 3600e3;
const ahora = Date.parse('2026-12-11T12:00:00Z');
const iso = (h: number) => new Date(ahora + h * H).toISOString();

assert.equal(estadoEfectivo({ estado: 'borrador', cierra_en: iso(-5) }, ahora), 'borrador');
assert.equal(estadoEfectivo({ estado: 'borrador', cierra_en: null }, ahora), 'borrador');
assert.equal(estadoEfectivo({ estado: 'publicada', cierra_en: iso(2) }, ahora), 'publicada');   // aún abierta
assert.equal(estadoEfectivo({ estado: 'publicada', cierra_en: null }, ahora), 'publicada');     // sin hora de cierre
assert.equal(estadoEfectivo({ estado: 'publicada', cierra_en: iso(-1) }, ahora), 'cerrada');    // se pasó la hora
assert.equal(estadoEfectivo({ estado: 'publicada', cierra_en: iso(0) }, ahora), 'cerrada');     // justo en la hora
assert.equal(estadoEfectivo({ estado: 'cerrada', cierra_en: iso(-1) }, ahora), 'cerrada');
assert.equal(estadoEfectivo({ estado: 'cerrada', cierra_en: iso(5) }, ahora), 'cerrada');       // archivada: nunca vuelve a publicada
console.log('estadoEvaluacion: ok');
