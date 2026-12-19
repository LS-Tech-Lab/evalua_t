import assert from 'node:assert/strict';
import { limpiarReporte, limpiarUri, permitir, MAX_POR_IP_MIN, MAX_GLOBAL_MIN } from '../api/csp-report.ts';
import { evaluarEdge } from '../api/health.ts';

// --- salud: solo un 405 de la función cuenta como «viva»
assert.equal(evaluarEdge(405), 'ok');
for (const e of [null, 200, 401, 404, 500, 502, 503]) assert.equal(evaluarEdge(e), 'caido', String(e));

// --- direcciones: se quitan parámetros y fragmentos (pueden traer datos del usuario)
assert.equal(limpiarUri('https://evalua-t.vercel.app/rendir/abc?token=SECRETO#x'), 'https://evalua-t.vercel.app/rendir/abc');
assert.equal(limpiarUri('inline'), 'inline');
assert.equal(limpiarUri('eval'), 'eval');
assert.equal(limpiarUri('data:text/html;base64,AAAA'), 'data:');
assert.equal(limpiarUri('chrome-extension://abc/x.js'), 'chrome-extension:');
assert.equal(limpiarUri(123), '');
assert.equal(limpiarUri('x'.repeat(500)).length, 20);

// --- reporte válido
const ok = limpiarReporte({ 'csp-report': {
  'document-uri': 'https://evalua-t.vercel.app/rendir/1?a=b', 'blocked-uri': 'https://malo.example/x.js?k=1', 'violated-directive': "script-src 'self'",
  'effective-directive': 'script-src', 'source-file': 'https://evalua-t.vercel.app/assets/i.js', 'line-number': 12, disposition: 'enforce', 'original-policy': 'NO DEBE SALIR', cookie: 'NO' } });
assert.ok(ok);
assert.equal(ok.documento, 'https://evalua-t.vercel.app/rendir/1');
assert.equal(ok.bloqueado, 'https://malo.example/x.js');
assert.equal(ok.linea, 12);
assert.equal(ok.ruido, false);
assert.ok(!('original-policy' in ok) && !('cookie' in ok), 'solo salen los campos permitidos');

// --- ruido de extensiones del navegador
assert.equal(limpiarReporte({ 'csp-report': { 'blocked-uri': 'chrome-extension://abc/a.js', 'violated-directive': 'script-src' } })?.ruido, true);

// --- cuerpos inválidos
for (const malo of [null, undefined, 'texto', 5, [], {}, { 'csp-report': null }, { 'csp-report': {} }, { 'csp-report': 'x' }]) {
  assert.equal(limpiarReporte(malo), null, JSON.stringify(malo));
}
assert.equal(limpiarReporte({ 'csp-report': { 'violated-directive': 'x'.repeat(500) } })?.directiva.length, 80, 'recorta');
assert.equal(limpiarReporte({ 'csp-report': { 'violated-directive': 'a', 'line-number': -4 } })?.linea, null);

// --- límite por IP y global (ventana de 1 minuto)
const t0 = 1_000_000;
for (let i = 0; i < MAX_POR_IP_MIN; i++) assert.equal(permitir('1.1.1.1', t0 + i), true);
assert.equal(permitir('1.1.1.1', t0 + 100), false, 'la IP que se pasa queda limitada');
assert.equal(permitir('2.2.2.2', t0 + 100), true, 'otra IP no se ve afectada');
assert.equal(permitir('1.1.1.1', t0 + 61_000), true, 'pasado el minuto se libera');
let aceptadas = 0;
for (let i = 0; i < MAX_GLOBAL_MIN + 50; i++) if (permitir(`9.9.${i % 250}.${Math.floor(i / 250)}`, t0 + 200_000)) aceptadas++;
assert.ok(aceptadas <= MAX_GLOBAL_MIN, 'el tope global se respeta');
assert.equal(permitir('8.8.8.8', t0 + 200_001), false, 'con el tope global lleno nadie pasa');

console.log('csp_salud: ok');
