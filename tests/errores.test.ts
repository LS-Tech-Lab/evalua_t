import assert from 'node:assert/strict';
import { armarReporte, esRuido, estadoNuevo, limpiarPila, limpiarTexto, permitirEnvio, rutaGenerica, MAX_POR_SESION } from '../src/lib/errores.ts';
import { limpiarError, permitir, MAX_POR_IP_MIN, MAX_GLOBAL_MIN } from '../api/error-cliente.ts';

// --- limpieza de datos personales
assert.equal(limpiarTexto('falló para ana@correo.com'), 'falló para [correo]');
assert.equal(limpiarTexto('cédula 12345678 no válida'), 'cédula [número] no válida');
assert.equal(limpiarTexto('intento 3 de 10'), 'intento 3 de 10');
assert.equal(limpiarTexto('id 3f2b8c1e-1a2b-4c3d-9e8f-0123456789ab'), 'id :id');
assert.equal(limpiarTexto('token abcdefghijklmnopqrstuvwxyz0123'), 'token [clave]');
assert.equal(limpiarTexto('GET https://x.vercel.app/a/b?token=SECRETO falló'), 'GET https://x.vercel.app/a/b falló');
assert.equal(limpiarTexto('x'.repeat(1000)).length <= 300, true);
assert.equal(limpiarTexto(undefined), '');
assert.equal(limpiarPila('a\nb\nc\nd\ne\nf\ng').split('\n').length, 5);

// --- rutas sin identificadores
assert.equal(rutaGenerica('/rendir/3f2b8c1e-1a2b-4c3d-9e8f-0123456789ab'), '/rendir/:id');
assert.equal(rutaGenerica('/u/abcdefghijklmnop1234/auditoria?x=1'), '/u/:id/auditoria');
assert.equal(rutaGenerica('/u/uni/inicio'), '/u/uni/inicio');

// --- armado del reporte
const r = armarReporte('error', new Error('boom 123456789'), '/rendir/3f2b8c1e-1a2b-4c3d-9e8f-0123456789ab', 'abc1234');
assert.equal(r.mensaje, 'boom [número]');
assert.equal(r.ruta, '/rendir/:id');
assert.equal(armarReporte('promesa', 'texto suelto', '/x').mensaje, 'texto suelto');
assert.equal(armarReporte('error', null, '/x').mensaje, '');

// --- ruido y límites por sesión
assert.ok(esRuido('ResizeObserver loop completed', ''));
assert.ok(esRuido('x', 'at chrome-extension://abc/c.js:1'));
assert.ok(!esRuido('TypeError: x is undefined', 'at https://a/b.js:1'));
const est = estadoNuevo();
const uno = armarReporte('error', new Error('uno'), '/x');
assert.ok(permitirEnvio(est, uno));
assert.ok(!permitirEnvio(est, uno), 'no repite el mismo error');
let enviados = 1;
for (let i = 0; i < 20; i++) if (permitirEnvio(est, armarReporte('error', new Error('e' + i), '/x'))) enviados++;
assert.equal(enviados, MAX_POR_SESION);
assert.ok(!permitirEnvio(estadoNuevo(), armarReporte('error', 'ResizeObserver loop', '/x')));

// --- servidor: forma, limpieza y descarte de campos de más
const bueno = limpiarError({ tipo: 'error', mensaje: 'falló ana@correo.com', pila: 'a', ruta: '/rendir/abcdefghijklmnop1234?x=1', version: 'abc1234', cookie: 'NO', ip: 'NO' });
assert.ok(bueno);
assert.equal(bueno.mensaje, 'falló [correo]');
assert.equal(bueno.ruta, '/rendir/:id');
assert.ok(!('cookie' in bueno) && !('ip' in bueno));
for (const malo of [null, [], 'x', {}, { tipo: 'otro', mensaje: 'x' }, { tipo: 'error' }, { tipo: 'error', mensaje: 5 }]) assert.equal(limpiarError(malo), null, JSON.stringify(malo));

// --- límite por IP y global
let t = 1_000_000;
for (let i = 0; i < MAX_POR_IP_MIN; i++) assert.ok(permitir('1.1.1.1', t));
assert.ok(!permitir('1.1.1.1', t));
assert.ok(permitir('1.1.1.1', t + 61_000));
for (let i = 0; i < MAX_GLOBAL_MIN + 5; i++) permitir('ip' + i, t + 200_000);
assert.ok(!permitir('otra', t + 200_000));
console.log('errores: OK');
