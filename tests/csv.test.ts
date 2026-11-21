import assert from 'node:assert/strict';
import { decodificarCsv, generarCsv, parsearCsv } from '../src/lib/csv.ts';

// Coma, comillas y orden de columnas libre
let r = parsearCsv('Cédula,Nombre,Código\n"V-12.345.678","Pérez, Ana",ABCD2345\nE-81234567,Luis Gómez,\n');
assert.equal(r.error, undefined);
assert.deepEqual(r.filas, [
  { nombre: 'Pérez, Ana', cedula: 'V-12.345.678', codigo: 'ABCD2345' },
  { nombre: 'Luis Gómez', cedula: 'E-81234567', codigo: '' },
]);

// Punto y coma, BOM y finales de línea de Windows (Excel en español)
r = parsearCsv('﻿nombre;cedula\r\nAna;12345678\r\n\r\nLuis;87654321\r\n');
assert.equal(r.filas.length, 2);
assert.equal(r.filas[1].cedula, '87654321');

// Errores
assert.ok(parsearCsv('nombre\nAna').error);          // falta cédula
assert.ok(parsearCsv('solo encabezado').error);      // sin filas

// Protección contra fórmulas al abrir en Excel
const csv = generarCsv(['nombre', 'codigo'], [['=HYPERLINK("x")', 'AB-12'], ['Ana, M.', '+5']]);
assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
assert.ok(csv.includes(`"Ana, M."`));
assert.ok(csv.includes(`'+5`));

// Codificación: UTF-8 y Windows-1252 (archivo real de Excel con Ñ)
const w1252 = Uint8Array.from([...'nombre;cedula;codigo\r\nNU'].map((c) => c.charCodeAt(0)).concat([0xD1], [...'EZ LARA;31141430;'].map((c) => c.charCodeAt(0))));
r = parsearCsv(decodificarCsv(w1252.buffer));
assert.equal(r.filas[0].nombre, 'NUÑEZ LARA');
assert.equal(decodificarCsv(new TextEncoder().encode('Ñandú').buffer), 'Ñandú');

console.log('OK csv: lectura (coma y punto y coma), comillas, errores y protección de fórmulas');
