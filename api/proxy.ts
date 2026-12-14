// Proxy de las llamadas del estudiante hacia las Edge Functions de Supabase. Existe para una sola cosa: poner la IP real
// del visitante, firmada con IP_SECRETO, y así poder confiar en ella para los límites de ingreso (ver supabase/functions/_shared/ip.ts).
// /api/estudiante/*  -> estudiante-auth · /api/examen/* -> estudiante-examen · /api/verificar/* -> verificar-publico (ver vercel.json).
// Sin IP_SECRETO en Vercel no firma y manda la IP en x-forwarded-for, como hacía el reenvío simple.
import type { IncomingMessage, ServerResponse } from 'node:http';

// ---- inicio ip
export const CAB_IP = 'x-ip-cliente';
export const CAB_FIRMA = 'x-ip-firma';
/** Tolerancia entre el reloj de Vercel y el de Supabase, en segundos. */
export const VENTANA_IP_S = 120;
const encIp = new TextEncoder();

function b64uIp(b: ArrayBuffer): string {
  let s = '';
  for (const x of new Uint8Array(b)) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function llaveIp(secreto: string): Promise<CryptoKey> {
  if (typeof secreto !== 'string' || secreto.length < 32) throw new Error('IP_SECRETO falta o es muy corto (mínimo 32 caracteres)');
  return crypto.subtle.importKey('raw', encIp.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

async function marcaIp(secreto: string, ip: string, ts: number): Promise<string> {
  return b64uIp(await crypto.subtle.sign('HMAC', await llaveIp(secreto), encIp.encode(`ip1|${ts}|${ip}`)));
}

/** Devuelve «<segundos>.<firma>» para mandar en la cabecera x-ip-firma. */
export async function firmarIp(secreto: string, ip: string, ahoraS = Math.floor(Date.now() / 1000)): Promise<string> {
  return `${ahoraS}.${await marcaIp(secreto, ip, ahoraS)}`;
}

function igualesIp(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function verificarIp(secreto: string, ip: unknown, firma: unknown, ahoraS = Math.floor(Date.now() / 1000)): Promise<boolean> {
  if (typeof ip !== 'string' || typeof firma !== 'string' || !ip || ip.length > 64) return false;
  const m = /^(\d{1,12})\.([A-Za-z0-9_-]{43})$/.exec(firma);
  if (!m) return false;
  const ts = Number(m[1]);
  if (Math.abs(ahoraS - ts) > VENTANA_IP_S) return false;
  return igualesIp(await marcaIp(secreto, ip, ts), m[2]);
}
// ---- fin ip

export const BASE_FUNCIONES = 'https://eoaezfwbsofxqccckkmd.supabase.co/functions/v1';
export const FUNCIONES = new Set(['estudiante-auth', 'estudiante-examen', 'verificar-publico']);
const RUTA = /^[a-z0-9][a-z0-9_-]{0,40}(\/[a-z0-9][a-z0-9_-]{0,40}){0,3}$/;
const MAX_CUERPO = 400_000;
/** Solo estas cabeceras del navegador viajan a Supabase (nada de x-forwarded-for ni de x-ip-* propios). */
const REENVIAR = ['content-type', 'cookie', 'x-requested-with', 'origin', 'user-agent', 'accept', 'accept-language'];
const DEVOLVER = ['content-type', 'retry-after'];

export function ipDelVisitante(req: IncomingMessage): string {
  const h = (n: string) => {
    const v = req.headers[n];
    return (Array.isArray(v) ? v[0] : v) ?? '';
  };
  const ip = h('x-real-ip').trim() || h('x-forwarded-for').split(',')[0].trim();
  return /^[0-9a-fA-F:.]{3,45}$/.test(ip) ? ip : 'desconocida';
}

function leerCuerpo(req: IncomingMessage): Promise<Buffer | null> {
  return new Promise((resolver, rechazar) => {
    const trozos: Buffer[] = [];
    let total = 0;
    req.on('data', (t: Buffer) => {
      total += t.length;
      if (total > MAX_CUERPO) {
        resolver(null);
        req.destroy();
      } else trozos.push(t);
    });
    req.on('end', () => resolver(Buffer.concat(trozos)));
    req.on('error', rechazar);
  });
}

function texto(res: ServerResponse, estado: number, mensaje: string) {
  res.statusCode = estado;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ error: mensaje }));
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const metodo = req.method ?? 'GET';
  if (metodo !== 'GET' && metodo !== 'POST' && metodo !== 'OPTIONS') return texto(res, 405, 'Método no permitido');

  const q = new URL(req.url ?? '/', 'http://x').searchParams;
  const funcion = q.get('f') ?? '';
  const ruta = (q.get('r') ?? '').replace(/^\/+|\/+$/g, '');
  if (!FUNCIONES.has(funcion) || (ruta && !RUTA.test(ruta))) return texto(res, 404, 'No encontrado');

  let cuerpo: Buffer | undefined;
  if (metodo === 'POST') {
    const c = await leerCuerpo(req);
    if (!c) return texto(res, 413, 'Petición demasiado grande');
    cuerpo = c;
  }

  const ip = ipDelVisitante(req);
  const cab: Record<string, string> = {};
  for (const n of REENVIAR) {
    const v = req.headers[n];
    if (typeof v === 'string' && v) cab[n] = v;
  }
  cab['x-forwarded-for'] = ip; // modo sin firma (IP_SECRETO aún no activado)
  const secreto = process.env.IP_SECRETO ?? '';
  if (secreto.length >= 32) {
    cab[CAB_IP] = ip;
    cab[CAB_FIRMA] = await firmarIp(secreto, ip);
  }

  let r: Response;
  try {
    r = await fetch(`${BASE_FUNCIONES}/${funcion}${ruta ? '/' + ruta : ''}`, {
      method: metodo,
      headers: cab,
      body: cuerpo && cuerpo.length ? new Uint8Array(cuerpo) : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    return texto(res, 502, 'No se pudo conectar con el servidor. Intenta de nuevo.');
  }

  res.statusCode = r.status;
  for (const n of DEVOLVER) {
    const v = r.headers.get(n);
    if (v) res.setHeader(n, v);
  }
  const cookies = r.headers.getSetCookie?.() ?? [];
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.setHeader('Cache-Control', 'no-store');
  const salida = Buffer.from(await r.arrayBuffer());
  res.end(r.status === 204 || r.status === 304 ? undefined : salida);
}
