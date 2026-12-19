// Chequeo de salud público y mínimo: GET /api/health
// Dice si el sitio responde, si las funciones de Supabase responden y qué versión está publicada.
// A propósito NO consulta la base ni muestra datos internos (estado de RLS, migraciones): eso es para el dueño, ver scripts/salud.sql.
import type { IncomingMessage, ServerResponse } from 'node:http';

const BASE_FUNCIONES = 'https://eoaezfwbsofxqccckkmd.supabase.co/functions/v1';

/**
 * `verificar-publico` responde 405 a un GET antes de tocar la base: si contesta eso, el servicio de funciones está vivo.
 * Cualquier otra cosa (error de red, 5xx, 401/404 por una mala publicación) cuenta como caído.
 */
export function evaluarEdge(estado: number | null): 'ok' | 'caido' {
  return estado === 405 ? 'ok' : 'caido';
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const metodo = req.method ?? 'GET';
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (metodo !== 'GET' && metodo !== 'HEAD') {
    res.statusCode = 405;
    return res.end(JSON.stringify({ error: 'Método no permitido' }));
  }

  let estado: number | null = null;
  try {
    const r = await fetch(`${BASE_FUNCIONES}/verificar-publico`, { method: 'GET', signal: AbortSignal.timeout(5000), redirect: 'manual' });
    estado = r.status;
  } catch { /* sin respuesta: queda null */ }

  const funciones = evaluarEdge(estado);
  const ok = funciones === 'ok';
  res.statusCode = ok ? 200 : 503;
  const cuerpo = {
    ok,
    sitio: 'ok',
    funciones,
    version: process.env.VERCEL_GIT_COMMIT_SHA ? process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7) : 'desconocida',
    entorno: process.env.VERCEL_ENV ?? 'local',
    hora: new Date().toISOString(),
  };
  res.end(metodo === 'HEAD' ? undefined : JSON.stringify(cuerpo));
}
