import assert from 'node:assert/strict';
import { codigoSugerido, siglasDeNombre } from '../src/lib/codigoCurso.ts';

// Siglas
assert.equal(siglasDeNombre('Gerencia de Cómputo'), 'GEC');
assert.equal(siglasDeNombre('Modelado de Base de Datos'), 'MBD');
assert.equal(siglasDeNombre('Seguridad Informática'), 'SEI');
assert.equal(siglasDeNombre('Sistemas I'), 'SII');
assert.equal(siglasDeNombre('Álgebra'), 'ALG');
assert.equal(siglasDeNombre('Ingeniería del Software Avanzada y Pruebas'), 'ISAP');
assert.equal(siglasDeNombre('  la   de  '), '');
assert.equal(siglasDeNombre(''), '');
assert.equal(siglasDeNombre('Programación 2'), 'PR2');

// Código con período
assert.equal(codigoSugerido('Gerencia de Cómputo', '2026-2'), 'GEC-2026-2');
assert.equal(codigoSugerido('Modelado de Base de Datos', '2026-3'), 'MBD-2026-3');
assert.equal(codigoSugerido('Gerencia de Cómputo', ' 2026 - 2 '), 'GEC-2026-2');
assert.equal(codigoSugerido('Gerencia de Cómputo', ''), 'GEC');
assert.equal(codigoSugerido('', '2026-2'), '');

// Sin repetir
assert.equal(codigoSugerido('Gerencia de Cómputo', '2026-2', ['GEC-2026-2']), 'GEC-2026-2-2');
assert.equal(codigoSugerido('Gerencia de Cómputo', '2026-2', ['gec-2026-2', 'GEC-2026-2-2']), 'GEC-2026-2-3');
assert.equal(codigoSugerido('Gerencia de Cómputo', '2026-2', ['Gerencia2026-2']), 'GEC-2026-2');

// Largo máximo (el campo admite 40)
assert.ok(codigoSugerido('Gerencia de Cómputo', 'x'.repeat(80)).length <= 40);
assert.ok(codigoSugerido('Gerencia de Cómputo', 'x'.repeat(80), [codigoSugerido('Gerencia de Cómputo', 'x'.repeat(80))]).length <= 40);

console.log('codigoCurso: todas las pruebas pasaron');
