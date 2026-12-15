import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { firmarPase, verificarPase, VIDA_PASE_S } from '../supabase/functions/_shared/pase.ts';
import handler, { ALMACEN, PUENTE } from '../api/clase.ts';

// 1. El bloque de verificación de api/clase.ts es idéntico al de las funciones de Supabase.
const bloque = (t: string) => t.slice(t.indexOf('// ---- inicio pase'), t.indexOf('// ---- fin pase'));
assert.ok(bloque(readFileSync(new URL('../api/clase.ts', import.meta.url), 'utf8')).length > 500);
assert.equal(
  bloque(readFileSync(new URL('../supabase/functions/_shared/pase.ts', import.meta.url), 'utf8')),
  bloque(readFileSync(new URL('../api/clase.ts', import.meta.url), 'utf8')),
  'el bloque «pase» de supabase/functions/_shared/pase.ts y el de api/clase.ts deben ser iguales',
);

const S = 'secreto-de-prueba-con-mas-de-32-caracteres!';
const base = { c: 'c1a00000-0000-0000-0000-000000000001', u: 'aaaaaaaa-0000-0000-0000-000000000001', a: 'clase-uno', r: 'e' as const };
const t0 = 1_800_000_000;

// 2. Ida y vuelta.
const token = await firmarPase(S, base, t0);
const p = await verificarPase(S, token, t0 + 10);
assert.deepEqual(p, { ...base, e: t0 + VIDA_PASE_S });
assert.equal((await verificarPase(S, await firmarPase(S, { ...base, r: 'd' }, t0), t0 + 1))?.r, 'd');

// 3. Vence.
assert.equal(await verificarPase(S, token, t0 + VIDA_PASE_S), null);
assert.ok(await verificarPase(S, token, t0 + VIDA_PASE_S - 1));

// 4. Otra clave, cuerpo cambiado o firma cambiada: no vale.
assert.equal(await verificarPase('otro-secreto-con-mas-de-32-caracteres-xx', token, t0 + 1), null);
const [cuerpo, firma] = token.split('.');
const otro = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(cuerpo, 'base64url').toString()), a: 'otra-clase' })).toString('base64url');
assert.equal(await verificarPase(S, `${otro}.${firma}`, t0 + 1), null);
assert.equal(await verificarPase(S, `${cuerpo}.${firma.slice(0, -2)}AA`, t0 + 1), null);
assert.equal(await verificarPase(S, `${cuerpo}.`, t0 + 1), null);
assert.equal(await verificarPase(S, cuerpo, t0 + 1), null);

// 5. Basura.
for (const x of [undefined, null, 42, '', '.', 'a.b.c', 'x'.repeat(700), '%%%.%%%']) assert.equal(await verificarPase(S, x, t0), null);

// 6. Datos con forma inválida aunque estén bien firmados (p. ej. un archivo con ruta).
const firmarCrudo = async (obj: unknown) => {
  const cuerpoMalo = Buffer.from(JSON.stringify(obj)).toString('base64url');
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(S), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const f = Buffer.from(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(cuerpoMalo))).toString('base64url');
  return `${cuerpoMalo}.${f}`;
};
const bueno = { c: base.c, u: base.u, a: 'clase-uno', r: 'e', e: t0 + 100 };
assert.ok(await verificarPase(S, await firmarCrudo(bueno), t0));
for (const malo of [{ ...bueno, a: '../secreto' }, { ...bueno, a: 'a/b' }, { ...bueno, a: 'Mayus' }, { ...bueno, c: 'no-es-uuid' }, { ...bueno, u: 5 }, { ...bueno, r: 'x' }, { ...bueno, e: 'mañana' }]) {
  assert.equal(await verificarPase(S, await firmarCrudo(malo), t0), null);
}

// 7. Secreto corto: se rechaza al firmar y al verificar.
await assert.rejects(() => firmarPase('corto', base, t0));
await assert.rejects(() => verificarPase('corto', token, t0));

// 8. La función de Vercel: sin secreto, sin pase, pase malo, archivo inexistente y caso feliz.
const dir = mkdtempSync(join(tmpdir(), 'clases-'));
mkdirSync(join(dir, 'clases'));
writeFileSync(join(dir, 'clases', 'demo.html'), '<!doctype html><html><head><title>Demo</title></head><body><p>Hola</p></body></html>');
writeFileSync(join(dir, 'clases', 'sin-etiquetas.html'), '<p>Fragmento</p>');
process.chdir(dir);

async function llamar(url: string, metodo = 'GET') {
  const cab = new Map<string, string>();
  let cuerpo: string | undefined;
  const res = { statusCode: 0, setHeader: (k: string, v: string) => cab.set(k.toLowerCase(), v), end: (c?: string) => { cuerpo = c; } };
  await handler({ url, method: metodo } as never, res as never);
  return { estado: res.statusCode, cab, cuerpo };
}

// Las clases que no están en el repositorio se piden a Supabase (función clase-archivo): aquí se simula esa respuesta.
let llamadasFetch: { url: string; init: RequestInit }[] = [];
let respuestaStorage: () => Response | Promise<Response> = () => new Response('{"error":"No se encontró esta clase."}', { status: 404 });
globalThis.fetch = (async (url: string, init: RequestInit) => {
  llamadasFetch.push({ url, init });
  return await respuestaStorage();
}) as never;

delete process.env.CLASES_SECRETO;
assert.equal((await llamar('/api/clase?p=x')).estado, 503);
process.env.CLASES_SECRETO = S;
assert.equal((await llamar('/api/clase')).estado, 403);
assert.equal((await llamar('/api/clase?p=basura')).estado, 403);
assert.equal((await llamar('/api/clase?p=' + (await firmarPase('otro-secreto-con-mas-de-32-caracteres-xx', { ...base, a: 'demo' })))).estado, 403);
assert.equal((await llamar('/api/clase?p=' + (await firmarPase(S, { ...base, a: 'no-existe' })))).estado, 404);
assert.equal((await llamar('/api/clase', 'POST')).estado, 405);

const ok = await llamar('/api/clase?p=' + (await firmarPase(S, { ...base, a: 'demo' })));
assert.equal(ok.estado, 200);
assert.match(ok.cab.get('content-type') ?? '', /^text\/html/);
assert.match(ok.cab.get('content-security-policy') ?? '', /sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox/);
assert.match(ok.cab.get('content-security-policy') ?? '', /connect-src 'none'/);
assert.match(ok.cab.get('content-security-policy') ?? '', /frame-ancestors 'self'/);
assert.equal(ok.cab.get('x-frame-options'), 'SAMEORIGIN');
assert.equal(ok.cab.get('cache-control'), 'private, no-store');
assert.ok(ok.cuerpo!.includes('<p>Hola</p>'));
assert.ok(ok.cuerpo!.indexOf(ALMACEN) > ok.cuerpo!.indexOf('<head>') && ok.cuerpo!.indexOf(ALMACEN) < ok.cuerpo!.indexOf('<title>'), 'el almacén va al inicio del head');
assert.ok(ok.cuerpo!.indexOf(PUENTE) > ok.cuerpo!.indexOf('<p>Hola</p>') && ok.cuerpo!.indexOf(PUENTE) < ok.cuerpo!.indexOf('</body>'), 'el puente va al final del body');

const frag = await llamar('/api/clase?p=' + (await firmarPase(S, { ...base, a: 'sin-etiquetas' })));
assert.ok(frag.cuerpo!.startsWith(ALMACEN) && frag.cuerpo!.endsWith(PUENTE), 'un archivo sin head ni body igual recibe los dos scripts');

const cabeza = await llamar('/api/clase?p=' + (await firmarPase(S, { ...base, a: 'demo' })), 'HEAD');
assert.equal(cabeza.estado, 200);
assert.equal(cabeza.cuerpo, undefined);

// 8b. Clase subida desde el panel: no está en el repositorio, se pide a Supabase con el mismo pase.
{
  const tk = await firmarPase(S, { ...base, a: 'subida-ab12cd' });
  llamadasFetch = [];
  respuestaStorage = () => new Response('<!doctype html><html><head><title>Subida</title></head><body><p>Desde el panel</p></body></html>', { status: 200, headers: { 'content-type': 'text/plain' } });
  const r = await llamar('/api/clase?p=' + tk);
  assert.equal(r.estado, 200);
  assert.equal(llamadasFetch.length, 1);
  assert.equal(llamadasFetch[0].url, 'https://eoaezfwbsofxqccckkmd.supabase.co/functions/v1/clase-archivo');
  assert.equal(llamadasFetch[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(String(llamadasFetch[0].init.body)), { p: tk });
  assert.match(r.cab.get('content-type') ?? '', /^text\/html/, 'se entrega como HTML aunque Supabase lo devuelva como texto');
  assert.match(r.cab.get('content-security-policy') ?? '', /connect-src 'none'/, 'con las mismas reglas de seguridad');
  assert.match(r.cab.get('content-security-policy') ?? '', /sandbox allow-scripts/);
  assert.ok(r.cuerpo!.includes('<p>Desde el panel</p>'));
  assert.ok(r.cuerpo!.includes(ALMACEN) && r.cuerpo!.includes(PUENTE), 'también recibe almacén y puente');

  // La clase del repositorio tiene prioridad y no consulta a Supabase.
  llamadasFetch = [];
  assert.equal((await llamar('/api/clase?p=' + (await firmarPase(S, { ...base, a: 'demo' })))).estado, 200);
  assert.equal(llamadasFetch.length, 0);

  // Supabase dice que no existe -> 404; Supabase caído o con error -> 502 (no se confunde con «no existe»).
  respuestaStorage = () => new Response('{"error":"x"}', { status: 404 });
  assert.equal((await llamar('/api/clase?p=' + tk)).estado, 404);
  respuestaStorage = () => new Response('boom', { status: 500 });
  assert.equal((await llamar('/api/clase?p=' + tk)).estado, 502);
  respuestaStorage = () => { throw new Error('sin red'); };
  assert.equal((await llamar('/api/clase?p=' + tk)).estado, 502);
  // Un pase malo ni siquiera llega a Supabase.
  llamadasFetch = [];
  assert.equal((await llamar('/api/clase?p=basura')).estado, 403);
  assert.equal(llamadasFetch.length, 0);
  respuestaStorage = () => new Response('{"error":"x"}', { status: 404 });
}

// 9. Una ruta en el archivo del pase no puede salir de /clases (ya el pase lo prohíbe, y la función lo reconfirma).
assert.equal((await llamar('/api/clase?p=' + (await firmarCrudo({ ...bueno, a: '../package' })))).estado, 403);

console.log('pase: OK');
