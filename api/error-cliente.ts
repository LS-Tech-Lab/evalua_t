// Recibe errores del navegador: POST /api/error-cliente
// Solo anota en los registros de Vercel una línea JSON mínima (sin IP, sin cookies, sin parámetros). Ver docs/operacion/errores.md.
// Límite por IP y global en memoria: sirve contra el abuso casual, no es un límite exacto.
import type { IncomingMessage, ServerResponse } from 'node:http';

const MAX_CUERPO = 4_000;
export const MAX_POR_IP_MIN = 10;
export const MAX_GLOBAL_MIN = 200;
const TIPOS = ['error', 'promesa', 'pantalla'] as const;

/** Segunda limpieza en el servidor (no se confía en el navegador). Copia de la lógica de src/lib/errores.ts. */
export function limpiar(s: unknown, max: number): string {
  if (typeof s !== 'string') return '';
  return s
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[correo]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, ':id')
    .replace(/\b\d{6,}\b/g, '[número]')
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '[clave]')
    .replace(/(https?:\/\/[^\s)?#]+)[?#][^\s)]*/g, '$1')
    .slice(0, max);
}

export type ErrorLimpio = { tipoError: string; mensaje: string; pila: string; ruta: string; version: string };

/** Devuelve el reporte limpio, o null si no tiene la forma esperada. Los campos que sobren se descartan. */
export function limpiarError(cuerpo: unknown): ErrorLimpio | null {
  const c = cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo) ? (cuerpo as Record<string, unknown>) : null;
  if (!c || !TIPOS.includes(c.tipo as (typeof TIPOS)[number])) return null;
  const mensaje = limpiar(c.mensaje, 300);
  if (!mensaje) return null;
  const ruta = typeof c.ruta === 'string' ? c.ruta.split(/[?#]/)[0].replace(/\/[A-Za-z0-9_-]{16,}/g, '/:id').slice(0, 120) : '';
  return { tipoError: c.tipo as string, mensaje, pila: limpiar(c.pila, 600), ruta, version: limpiar(c.version, 20) };
}

const porIp = new Map<string, { n: number; desde: number }>();
let global = { n: 0, desde: Date.now() };

/** true si se puede aceptar este reporte. Ventana de 1 minuto. */
export function permitir(ip: string, ahora = Date.now()): boolean {
  if (ahora - global.desde >= 60_000) global = { n: 0, desde: ahora };
  if (global.n >= MAX_GLOBAL_MIN) return false;
  const e = porIp.get(ip);
  if (!e || ahora - e.desde >= 60_000) {
    if (porIp.size > 5000) porIp.clear();
    porIp.set(ip, { n: 1, desde: ahora });
  } else if (e.n >= MAX_POR_IP_MIN) return false;
  else e.n += 1;
  global.n += 1;
  return true;
}

function leerCuerpo(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolver) => {
    const trozos: Buffer[] = [];
    let total = 0;
    req.on('data', (t: Buffer) => { total += t.length; if (total <= MAX_CUERPO) trozos.push(t); });
    req.on('end', () => resolver(total > MAX_CUERPO ? null : Buffer.concat(trozos).toString('utf8')));
    req.on('error', () => resolver(null));
  });
}

function ipDe(req: IncomingMessage): string {
  const v = req.headers['x-real-ip'] ?? req.headers['x-forwarded-for'];
  const s = (Array.isArray(v) ? v[0] : v) ?? '';
  return s.split(',')[0].trim().slice(0, 45) || 'desconocida';
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
  if (!permitir(ipDe(req))) { res.statusCode = 429; return res.end(); }
  const texto = await leerCuerpo(req);
  if (texto === null) { res.statusCode = 413; return res.end(); }
  let r: ErrorLimpio | null = null;
  try { r = limpiarError(JSON.parse(texto)); } catch { /* no es JSON */ }
  if (!r) { res.statusCode = 400; return res.end(); }
  console.error(JSON.stringify({ tipo: 'error-cliente', ...r }));
  res.statusCode = 204;
  res.end();
}
