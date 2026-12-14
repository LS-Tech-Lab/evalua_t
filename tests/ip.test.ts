import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { firmarIp, verificarIp, resolverIp, CAB_IP, CAB_FIRMA, VENTANA_IP_S } from '../supabase/functions/_shared/ip.ts';
import handler, { ipDelVisitante } from '../api/proxy.ts';

// 1. El bloque de firma de api/proxy.ts es idéntico al de supabase/functions/_shared/ip.ts.
const bloque = (t: string) => t.slice(t.indexOf('// ---- inicio ip'), t.indexOf('// ---- fin ip'));
const a = bloque(readFileSync(new URL('../api/proxy.ts', import.meta.url), 'utf8'));
const b = bloque(readFileSync(new URL('../supabase/functions/_shared/ip.ts', import.meta.url), 'utf8'));
assert.ok(a.length > 800);
assert.equal(a, b, 'el bloque «ip» de api/proxy.ts y el de _shared/ip.ts deben ser iguales');

const S = 'secreto-de-ip-de-prueba-con-mas-de-32-caracteres';
const T = 1_800_000_000;

// 2. Firma: ida y vuelta, y todo lo que debe fallar.
const f = await firmarIp(S, '203.0.113.7', T);
assert.equal(await verificarIp(S, '203.0.113.7', f, T + 5), true);
assert.equal(await verificarIp(S, '203.0.113.8', f, T), false, 'otra IP');
assert.equal(await verificarIp(S + 'x', '203.0.113.7', f, T), false, 'otro secreto');
assert.equal(await verificarIp(S, '203.0.113.7', f, T + VENTANA_IP_S + 1), false, 'vencida');
assert.equal(await verificarIp(S, '203.0.113.7', f, T - VENTANA_IP_S - 1), false, 'del futuro');
assert.equal(await verificarIp(S, '203.0.113.7', f, T + VENTANA_IP_S), true);
assert.equal(await verificarIp(S, '203.0.113.7', f.replace(/^\d+/, String(T + 1)), T), false, 'hora cambiada');
for (const mala of [null, '', 'abc', '1.2', f + 'x', f.slice(0, -1)]) assert.equal(await verificarIp(S, '203.0.113.7', mala, T), false);
assert.equal(await verificarIp(S, '', f, T), false);
await assert.rejects(() => firmarIp('corto', '1.2.3.4'));

// 3. resolverIp.
const H = (o: Record<string, string>) => new Headers(o);
// sin secreto: como antes
assert.equal(await resolverIp(H({ 'x-forwarded-for': '198.51.100.1, 10.0.0.1' }), undefined, T), '198.51.100.1');
assert.equal(await resolverIp(H({}), '', T), 'desconocida');
// con secreto: firma buena
assert.equal(await resolverIp(H({ [CAB_IP]: '203.0.113.7', [CAB_FIRMA]: f }), S, T), '203.0.113.7');
// con secreto: x-forwarded-for inventado no sirve
assert.equal(await resolverIp(H({ 'x-forwarded-for': '1.2.3.4' }), S, T), 'directa');
// con secreto: IP firmada para otra persona, IP cambiada, firma vencida, secreto corto
assert.equal(await resolverIp(H({ [CAB_IP]: '9.9.9.9', [CAB_FIRMA]: f }), S, T), 'directa');
assert.equal(await resolverIp(H({ [CAB_IP]: '203.0.113.7', [CAB_FIRMA]: f }), S, T + 1000), 'directa');
assert.equal(await resolverIp(H({ [CAB_IP]: '203.0.113.7', [CAB_FIRMA]: f }), 'corto', T), 'directa');
// IPv6
const f6 = await firmarIp(S, '2001:db8::1', T);
assert.equal(await resolverIp(H({ [CAB_IP]: '2001:db8::1', [CAB_FIRMA]: f6 }), S, T), '2001:db8::1');

// 4. ipDelVisitante.
const rq = (headers: Record<string, string>) => ({ headers }) as never;
assert.equal(ipDelVisitante(rq({ 'x-real-ip': '203.0.113.7' })), '203.0.113.7');
assert.equal(ipDelVisitante(rq({ 'x-forwarded-for': '203.0.113.7, 10.1.1.1' })), '203.0.113.7');
assert.equal(ipDelVisitante(rq({ 'x-real-ip': 'no es una ip; drop' })), 'desconocida');
assert.equal(ipDelVisitante(rq({})), 'desconocida');

// 5. El proxy, con fetch y respuesta simulados.
type Llamada = { url: string; init: RequestInit };
let llamadas: Llamada[] = [];
let respuesta: () => Response = () => new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } });
globalThis.fetch = (async (url: string, init: RequestInit) => {
  llamadas.push({ url, init });
  return respuesta();
}) as never;

function pedir(metodo: string, url: string, headers: Record<string, string> = {}, cuerpo?: string) {
  const req = Object.assign(Readable.from(cuerpo ? [Buffer.from(cuerpo)] : []), { method: metodo, url, headers }) as never;
  const res = { statusCode: 0, cab: {} as Record<string, unknown>, cuerpo: undefined as unknown, setHeader(k: string, v: unknown) { this.cab[k.toLowerCase()] = v; }, end(c?: unknown) { this.cuerpo = c; } };
  return { req, res };
}
async function correr(metodo: string, url: string, headers: Record<string, string> = {}, cuerpo?: string) {
  const { req, res } = pedir(metodo, url, headers, cuerpo);
  await handler(req, res as never);
  return res;
}

process.env.IP_SECRETO = S;
const navegador = { 'x-real-ip': '203.0.113.7', 'x-forwarded-for': '203.0.113.7', 'content-type': 'application/json', cookie: 'est_sess=abc', 'x-requested-with': 'plataforma', origin: 'https://app.test', authorization: 'Bearer secreto', 'x-ip-cliente': '6.6.6.6', 'x-ip-firma': 'falsa' };

let r = await correr('POST', '/api/proxy?f=estudiante-auth&r=login', navegador, '{"cedula":"x"}');
assert.equal(r.statusCode, 200);
assert.equal(llamadas.length, 1);
assert.equal(llamadas[0].url, 'https://eoaezfwbsofxqccckkmd.supabase.co/functions/v1/estudiante-auth/login');
let cab = llamadas[0].init.headers as Record<string, string>;
assert.equal(cab[CAB_IP], '203.0.113.7', 'la IP la pone el proxy, no el navegador');
assert.equal(await verificarIp(S, cab[CAB_IP], cab[CAB_FIRMA]), true);
assert.equal(cab.cookie, 'est_sess=abc');
assert.equal(cab['x-requested-with'], 'plataforma');
assert.equal(cab.authorization, undefined, 'no se reenvían cabeceras ajenas');
assert.equal(new TextDecoder().decode(llamadas[0].init.body as Uint8Array), '{"cedula":"x"}');
assert.equal(r.cab['cache-control'], 'no-store');

// rutas con varios tramos y función de examen
llamadas = [];
await correr('POST', '/api/proxy?f=estudiante-examen&r=resultado-intento', navegador, '{}');
assert.ok(llamadas[0].url.endsWith('/estudiante-examen/resultado-intento'));
await correr('GET', '/api/proxy?f=verificar-publico&r=', navegador);
assert.ok(llamadas[1].url.endsWith('/verificar-publico'));

// funciones o rutas no permitidas: no se llama a nadie
llamadas = [];
for (const u of ['/api/proxy?f=admin-estudiantes&r=x', '/api/proxy?f=ia-preguntas', '/api/proxy', '/api/proxy?f=estudiante-auth&r=../x', '/api/proxy?f=estudiante-auth&r=a%2F..%2Fb', '/api/proxy?f=estudiante-auth&r=LOGIN', '/api/proxy?f=estudiante-auth&r=a/b/c/d/e']) {
  assert.equal((await correr('POST', u, navegador, '{}')).statusCode, 404, u);
}
assert.equal(llamadas.length, 0);
assert.equal((await correr('DELETE', '/api/proxy?f=estudiante-auth&r=login', navegador)).statusCode, 405);
assert.equal((await correr('PUT', '/api/proxy?f=estudiante-auth&r=login', navegador)).statusCode, 405);

// cuerpo demasiado grande
assert.equal((await correr('POST', '/api/proxy?f=estudiante-auth&r=login', navegador, 'x'.repeat(400_001))).statusCode, 413);
assert.equal(llamadas.length, 0);

// cookies de vuelta (varias), estado y tipo se conservan; sin cuerpo en 204
respuesta = () => {
  const h = new Headers({ 'content-type': 'application/json', 'retry-after': '30' });
  h.append('set-cookie', 'est_sess=nuevo; HttpOnly; Secure; Path=/');
  h.append('set-cookie', 'otra=1; Path=/');
  return new Response('{"error":"x"}', { status: 429, headers: h });
};
r = await correr('POST', '/api/proxy?f=estudiante-auth&r=login', navegador, '{}');
assert.equal(r.statusCode, 429);
assert.deepEqual(r.cab['set-cookie'], ['est_sess=nuevo; HttpOnly; Secure; Path=/', 'otra=1; Path=/']);
assert.equal(r.cab['retry-after'], '30');
assert.equal(r.cab['content-type'], 'application/json');
respuesta = () => new Response(null, { status: 204 });
r = await correr('POST', '/api/proxy?f=estudiante-auth&r=logout', navegador, '{}');
assert.equal(r.statusCode, 204);
assert.equal(r.cuerpo, undefined);

// Supabase caído: 502 claro
globalThis.fetch = (async () => { throw new Error('red'); }) as never;
assert.equal((await correr('POST', '/api/proxy?f=estudiante-auth&r=login', navegador, '{}')).statusCode, 502);

// sin IP_SECRETO en Vercel: no firma, pero manda x-forwarded-for con la IP real
globalThis.fetch = (async (url: string, init: RequestInit) => { llamadas.push({ url, init }); return new Response('{}'); }) as never;
llamadas = [];
delete process.env.IP_SECRETO;
await correr('POST', '/api/proxy?f=estudiante-auth&r=login', navegador, '{}');
cab = llamadas[0].init.headers as Record<string, string>;
assert.equal(cab['x-forwarded-for'], '203.0.113.7');
assert.equal(cab[CAB_IP], undefined);
assert.equal(cab[CAB_FIRMA], undefined);

console.log('ip: todo bien');
