// Entrega el HTML de una clase solo a quien trae un pase firmado válido (lo emiten las funciones
// `estudiante-examen` y `admin-evaluaciones` tras comprobar matrícula o rol de docente).
// GET /api/clase?p=<pase>   ->   el HTML de /clases/<archivo>.html con reglas de seguridad propias:
//   · se muestra en un recuadro aislado (sandbox, sin la cookie ni el almacenamiento de la plataforma),
//   · puede ejecutar los scripts de la clase, pero no conectarse a ningún servidor.
// Se inyectan dos scripts: un almacenamiento en memoria (el recuadro aislado no tiene localStorage) y un
// «puente» que avisa a la plataforma en qué diapositiva va el estudiante.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

// ---- inicio pase
export type Pase = { c: string; u: string; a: string; r: 'e' | 'd'; e: number };

export const VIDA_PASE_S = 4 * 3600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ARCHIVO = /^[a-z0-9][a-z0-9-]{0,60}$/;
const enc = new TextEncoder();

function aB64u(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function deB64u(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return null;
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  try {
    return Uint8Array.from(atob(t + '='.repeat((4 - (t.length % 4)) % 4)), (ch) => ch.charCodeAt(0));
  } catch {
    return null;
  }
}

function llave(secreto: string): Promise<CryptoKey> {
  if (typeof secreto !== 'string' || secreto.length < 32) throw new Error('CLASES_SECRETO falta o es muy corto (mínimo 32 caracteres)');
  return crypto.subtle.importKey('raw', enc.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function firmarPase(secreto: string, p: Omit<Pase, 'e'>, ahoraS = Math.floor(Date.now() / 1000)): Promise<string> {
  const cuerpo = aB64u(enc.encode(JSON.stringify({ c: p.c, u: p.u, a: p.a, r: p.r, e: ahoraS + VIDA_PASE_S })));
  const firma = new Uint8Array(await crypto.subtle.sign('HMAC', await llave(secreto), enc.encode(cuerpo)));
  return `${cuerpo}.${aB64u(firma)}`;
}

/** Devuelve el pase si la firma es válida, no venció y sus datos tienen la forma esperada; si no, null. */
export async function verificarPase(secreto: string, token: unknown, ahoraS = Math.floor(Date.now() / 1000)): Promise<Pase | null> {
  if (typeof token !== 'string' || token.length > 600) return null;
  const partes = token.split('.');
  if (partes.length !== 2) return null;
  const firma = deB64u(partes[1]);
  const crudo = deB64u(partes[0]);
  if (!firma || !crudo) return null;
  // verify compara en tiempo constante
  if (!(await crypto.subtle.verify('HMAC', await llave(secreto), firma, enc.encode(partes[0])))) return null;
  let p: Partial<Pase>;
  try {
    p = JSON.parse(new TextDecoder().decode(crudo));
  } catch {
    return null;
  }
  if (!p || typeof p.c !== 'string' || !UUID.test(p.c) || typeof p.u !== 'string' || !UUID.test(p.u)) return null;
  if (typeof p.a !== 'string' || !ARCHIVO.test(p.a) || (p.r !== 'e' && p.r !== 'd')) return null;
  if (typeof p.e !== 'number' || !Number.isFinite(p.e) || p.e <= ahoraS) return null;
  return { c: p.c, u: p.u, a: p.a, r: p.r, e: p.e };
}
// ---- fin pase

const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",   // algunas clases llevan sus fuentes dentro del archivo (data:)
  "img-src 'self' data:",
  "connect-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
  'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox',
].join('; ');

const CABECERAS: Record<string, string> = {
  'Content-Security-Policy': CSP,
  'X-Frame-Options': 'SAMEORIGIN',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'X-Robots-Tag': 'noindex',
  'Cache-Control': 'private, no-store',
};

// Dentro del recuadro aislado, tocar localStorage lanza un error: se reemplaza por uno en memoria.
export const ALMACEN = `<script>(function(){try{window.localStorage.getItem('x');return}catch(e){}var m={};var s={getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}},key:function(i){return Object.keys(m)[i]||null}};Object.defineProperty(s,'length',{get:function(){return Object.keys(m).length}});try{Object.defineProperty(window,'localStorage',{value:s,configurable:true})}catch(e){}})()</script>`;

// Cada clase guarda su diapositiva en la dirección (#N o #sN). El puente la lee y se la avisa a la plataforma.
export const PUENTE = `<script>(function(){var u=0;function d(){var m=/^#s?(\\d+)$/.exec(location.hash||'');return m?parseInt(m[1],10):1}function av(t,n){try{parent.postMessage({plataforma:'clase',tipo:t,d:n},'*')}catch(e){}}av('lista',d());addEventListener('message',function(e){var m=e.data;if(e.source===parent&&m&&m.plataforma==='tema'&&(m.valor==='dark'||m.valor==='light'))document.documentElement.setAttribute('data-theme',m.valor)});setInterval(function(){var n=d();if(n!==u){u=n;av('avance',n)}},700)})()</script>`;

export function inyectar(html: string): string {
  const conAlmacen = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + ALMACEN) : ALMACEN + html;
  const i = conAlmacen.toLowerCase().lastIndexOf('</body>');
  return i >= 0 ? conAlmacen.slice(0, i) + PUENTE + conAlmacen.slice(i) : conAlmacen + PUENTE;
}

function responder(res: ServerResponse, estado: number, tipo: string, cuerpo: string, extra: Record<string, string> = {}, sinCuerpo = false) {
  res.statusCode = estado;
  for (const [k, v] of Object.entries({ ...CABECERAS, 'Content-Type': tipo, ...extra })) res.setHeader(k, v);
  res.end(sinCuerpo ? undefined : cuerpo);
}

const TEXTO = 'text/plain; charset=utf-8';

/** Clases subidas desde el panel: viven en un bucket privado de Supabase y las entrega esta función (el pase es la autorización). */
export const URL_CLASE_ARCHIVO = 'https://eoaezfwbsofxqccckkmd.supabase.co/functions/v1/clase-archivo';

/** HTML de la clase guardada en Supabase; null si no existe; lanza si el servidor no responde. */
export async function htmlDeStorage(token: string): Promise<string | null> {
  const r = await fetch(URL_CLASE_ARCHIVO, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ p: token }),
    signal: AbortSignal.timeout(8_000),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`clase-archivo respondió ${r.status}`);
  return await r.text();
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const sinCuerpo = req.method === 'HEAD';
  if (req.method !== 'GET' && !sinCuerpo) return responder(res, 405, TEXTO, 'Método no permitido', { Allow: 'GET, HEAD' });

  const secreto = process.env.CLASES_SECRETO ?? '';
  if (secreto.length < 32) return responder(res, 503, TEXTO, 'Las clases todavía no están activadas.', {}, sinCuerpo);

  let pase: Pase | null = null;
  const token = new URL(req.url ?? '/', 'http://x').searchParams.get('p');
  try {
    pase = await verificarPase(secreto, token);
  } catch {
    pase = null;
  }
  if (!pase) return responder(res, 403, TEXTO, 'Este enlace ya no sirve. Vuelve a abrir la clase desde tu unidad curricular.', {}, sinCuerpo);

  // 1) Clases del repositorio (carpeta clases/). 2) Si no está ahí, la clase fue subida desde el panel: se pide a Supabase.
  let html: string | null = null;
  try {
    html = await readFile(join(process.cwd(), 'clases', `${pase.a}.html`), 'utf8');
  } catch {
    try {
      html = await htmlDeStorage(token as string);
    } catch {
      return responder(res, 502, TEXTO, 'No se pudo cargar la clase en este momento. Intenta de nuevo.', {}, sinCuerpo);
    }
  }
  if (html === null) return responder(res, 404, TEXTO, 'No se encontró el archivo de esta clase.', {}, sinCuerpo);
  return responder(res, 200, 'text/html; charset=utf-8', inyectar(html), {}, sinCuerpo);
}
