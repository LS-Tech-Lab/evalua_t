import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canonico, codigoSelloNuevo, huellaDe, ordenar } from '../src/lib/sello.ts';

// 1. El archivo del servidor es idéntico al del navegador.
assert.equal(
  readFileSync(new URL('../src/lib/sello.ts', import.meta.url), 'utf8'),
  readFileSync(new URL('../supabase/functions/_shared/sello.ts', import.meta.url), 'utf8'),
  'src/lib/sello.ts y supabase/functions/_shared/sello.ts deben ser iguales',
);

const filas = [
  { nombre: 'Beto B', cedula: 'V222', estado: 'Calificado', nota: 15.5 },
  { nombre: 'Ana A', cedula: 'V111', estado: 'No presentó', nota: null },
  { nombre: 'Ana A', cedula: 'V100', estado: 'Calificado', nota: '20.00' },
];

// 2. Canónico estable: orden fijo, notas normalizadas.
assert.equal(canonico(filas), 'v1\nAna A|V100|Calificado|20\nAna A|V111|No presentó|\nBeto B|V222|Calificado|15.5');
assert.deepEqual(ordenar(filas).map((f) => f.cedula), ['V100', 'V111', 'V222']);

// 3. Mismo contenido en otro orden = misma huella; cualquier cambio = otra huella.
const h = await huellaDe(filas);
assert.match(h, /^[0-9a-f]{64}$/);
assert.equal(await huellaDe([...filas].reverse()), h);
assert.notEqual(await huellaDe(filas.map((f, i) => (i === 0 ? { ...f, nota: 16 } : f))), h);
assert.notEqual(await huellaDe(filas.map((f, i) => (i === 1 ? { ...f, nombre: 'Ana B' } : f))), h);
assert.notEqual(await huellaDe(filas.slice(1)), h);

// 4. Los separadores en un nombre no pueden fabricar otra fila.
assert.notEqual(await huellaDe([{ nombre: 'X|V1|Calificado|5\nY', cedula: 'V9', estado: 'Calificado', nota: 1 }]),
                await huellaDe([{ nombre: 'X', cedula: 'V1', estado: 'Calificado', nota: 5 }, { nombre: 'Y', cedula: 'V9', estado: 'Calificado', nota: 1 }]));

// 5. Código del sello.
for (let i = 0; i < 50; i++) assert.match(codigoSelloNuevo(), /^R-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);

console.log('sello: OK');
