import assert from 'node:assert/strict';
import { createCipheriv, randomBytes } from 'node:crypto';
import { busquedaCedula, cifrar, descifrar, descifrarConClave, planRecifrado } from '../supabase/functions/_shared/cedula.ts';

// Deno falso: el módulo solo lee secretos con Deno.env.get() cuando se llama a sus funciones.
const env: Record<string, string | undefined> = {};
(globalThis as unknown as { Deno: unknown }).Deno = { env: { get: (k: string) => env[k] } };
const clave = () => randomBytes(32).toString('base64');
const A = clave(), B = clave(), C = clave();
const poner = (actual: string | undefined, anterior?: string, pepper = 'pepper-de-prueba') => {
  env.CEDULA_KEY = actual; env.CEDULA_KEY_ANTERIOR = anterior; env.PEPPER = pepper;
};
const falla = async (f: () => Promise<unknown>) => { try { await f(); } catch { return true; } return false; };

// 1. Ida y vuelta con una sola clave; el IV es aleatorio; formato `iv.texto` en base64.
poner(A);
const v1 = await cifrar('V12345678');
assert.match(v1, /^[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/);
assert.notEqual(v1, await cifrar('V12345678'));
assert.equal(await descifrar(v1), 'V12345678');
assert.deepEqual(await descifrarConClave(v1), { texto: 'V12345678', clave: 'actual' });

// 2. Compatibilidad: un valor cifrado por fuera con AES-256-GCM (iv.texto+etiqueta) se abre igual que los ya guardados.
{
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', Buffer.from(A, 'base64'), iv);
  const ct = Buffer.concat([c.update('E87654321', 'utf8'), c.final(), c.getAuthTag()]);
  assert.equal(await descifrar(`${iv.toString('base64')}.${ct.toString('base64')}`), 'E87654321');
}

// 3. Sin CEDULA_KEY_ANTERIOR, una clave distinta no abre nada (y falla en vez de devolver basura).
poner(B);
assert.ok(await falla(() => descifrar(v1)));
assert.equal(await planRecifrado(v1).then((p) => p.estado), 'ilegible');

// 4. Rotación A -> B: con la anterior puesta, lo viejo se sigue leyendo y lo nuevo se cifra con B.
poner(B, A);
assert.deepEqual(await descifrarConClave(v1), { texto: 'V12345678', clave: 'anterior' });
assert.equal(await descifrar(v1), 'V12345678');
const vB = await cifrar('V99999999');
assert.equal((await descifrarConClave(vB)).clave, 'actual');

// 5. planRecifrado: 'actual' no cambia nada; 'anterior' devuelve un valor nuevo que ya se abre con B.
{
  const p0 = await planRecifrado(vB);
  assert.equal(p0.estado, 'actual');
  const p1 = await planRecifrado(v1);
  assert.equal(p1.estado, 'anterior');
  if (p1.estado !== 'anterior') throw new Error('no debería pasar');
  assert.equal(p1.texto, 'V12345678');
  assert.notEqual(p1.nuevo, v1);
  // tras recifrar ya no hace falta la clave anterior
  poner(B);
  assert.equal(await descifrar(p1.nuevo), 'V12345678');
  assert.equal((await descifrarConClave(p1.nuevo)).clave, 'actual');
  // y es idempotente: volver a planear lo recifrado da 'actual'
  assert.equal((await planRecifrado(p1.nuevo)).estado, 'actual');
}

// 6. Una fila que ninguna de las dos claves abre es 'ilegible' (no se toca) y no tumba el resto.
poner(B, C);
assert.equal((await planRecifrado(v1)).estado, 'ilegible');
assert.equal((await planRecifrado('esto-no-es-un-valor-cifrado')).estado, 'ilegible');
assert.equal((await planRecifrado('')).estado, 'ilegible');

// 7. Configuración mala: una CEDULA_KEY_ANTERIOR de largo incorrecto da un error claro; vacía se ignora.
poner(B, Buffer.from('corta').toString('base64'));
await assert.rejects(() => descifrar(v1), /CEDULA_KEY_ANTERIOR debe ser de 32 bytes/);
poner(B, '   ');
assert.ok(await falla(() => descifrar(v1)));
poner(undefined);
await assert.rejects(() => cifrar('x'), /Falta el secreto CEDULA_KEY/);
poner('corta');
await assert.rejects(() => cifrar('x'), /CEDULA_KEY debe ser de 32 bytes/);

// 8. busquedaCedula: estable y dependiente del PEPPER (por eso el PEPPER no se puede cambiar a la ligera).
poner(A, undefined, 'pepper-1');
const h1 = await busquedaCedula('V12345678');
assert.equal(h1, await busquedaCedula('V12345678'));
assert.match(h1, /^[0-9a-f]{64}$/);
poner(A, undefined, 'pepper-2');
assert.notEqual(h1, await busquedaCedula('V12345678'));
poner(A);
env.PEPPER = undefined;
await assert.rejects(() => busquedaCedula('V1'), /Falta el secreto PEPPER/);

console.log('cedula: todas las pruebas pasaron');
