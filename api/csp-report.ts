// Recibe los reportes de violaciones de la política de seguridad (CSP) que mandan los navegadores: POST /api/csp-report
// Solo anota en los registros de Vercel una línea JSON con lo mínimo (sin IP, sin cookies, sin parámetros de la dirección).
// Límite por IP y global en memoria: sirve contra el abuso casual, no es un límite exacto (cada instancia lleva su propia cuenta).
import type { IncomingMessage, ServerResponse } from 'node:http';

const MAX_CUERPO = 10_000;
export const MAX_POR_IP_MIN = 20;
export const MAX_GLOBAL_MIN = 300;

const CAMPOS = ['document-uri', 'blocked-uri', 'violated-directive', 'effective-directive', 'source-file', 'disposition'] as const;
const EXTENSIONES = /^(chrome|moz|safari|edge)-extension:/i;

/** Quita parámetros y fragmento de una dirección. Lo que no sea una dirección (inline, eval, data:…) se recorta y se deja. */
export function limpiarUri(v: unknown): string {
  if (typeof v !== 'string') return '';
  const t = v.trim().slice(0, 300);
  try {
    const u = new URL(t);
    if (u.protocol === 'http:' || u.protocol === 'https:') return `${u.origin}${u.pathname}`.slice(0, 200);
    return `${u.protocol}`; // data:, blob:, chrome-extension:… sin el contenido
  } catch {
    return t.slice(0, 20);
  }
}

export type ReporteCsp = { documento: string; bloqueado: string; directiva: string; efectiva: string; archivo: string; linea: number | null; modo: string; ruido: boolean };

/** Devuelve el reporte limpio, o null si el cuerpo no tiene la forma de un reporte CSP. Acepta {"csp-report": {...}}. */
export function limpiarReporte(cuerpo: unknown): ReporteCsp | null {
  const raiz = cuerpo && typeof cuerpo === 'object' ? (cuerpo as Record<string, unknown>) : null;
  const r = raiz && typeof raiz['csp-report'] === 'object' && raiz['csp-report'] ? (raiz['csp-report'] as Record<string, unknown>) : null;
  if (!r) return null;
  const c: Record<string, unknown> = {};
  for (const k of CAMPOS) c[k] = r[k];
  if (typeof c['violated-directive'] !== 'string' && typeof c['effective-directive'] !== 'string') return null;
  const linea = Number(r['line-number']);
  const bloqueadoCrudo = typeof c['blocked-uri'] === 'string' ? c['blocked-uri'] : '';
  return {
    documento: limpiarUri(c['document-uri']),
    bloqueado: limpiarUri(bloqueadoCrudo),
    directiva: String(c['violated-directive'] ?? '').slice(0, 80),
    efectiva: String(c['effective-directive'] ?? '').slice(0, 40),
    archivo: limpiarUri(c['source-file']),
    linea: Number.isInteger(linea) && linea > 0 ? linea : null,
    modo: String(c['disposition'] ?? '').slice(0, 10),
    ruido: EXTENSIONES.test(bloqueadoCrudo) || EXTENSIONES.test(String(c['source-file'] ?? '')),
  };
}

const porIp = new Map<string, { n: number; desde: number }>();
let global = { n: 0, desde: Date.now() };

/** true si se puede aceptar este reporte. Ventana de 1 minuto. */
export function permitir(ip: string, ahora = Date.now()): boolean {
  if (ahora - global.desde >= 60_000) global = { n: 0, desde: ahora };
  if (global.n >= MAX_GLOBAL_MIN) return false;
  const e = porIp.get(ip);
  if (!e || ahora - e.desde >= 60_000) {
    if (porIp.size > 5000) porIp.clear();   // evita crecer sin límite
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
    // Si se pasa del tope se deja de guardar (no se corta la conexión, así el navegador recibe un 413 claro).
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
  let reporte: ReporteCsp | null = null;
  try { reporte = limpiarReporte(JSON.parse(texto)); } catch { /* cuerpo no JSON */ }
  if (!reporte) { res.statusCode = 400; return res.end(); }
  if (!reporte.ruido) console.warn(JSON.stringify({ tipo: 'csp-violacion', ...reporte }));
  res.statusCode = 204;
  res.end();
}
