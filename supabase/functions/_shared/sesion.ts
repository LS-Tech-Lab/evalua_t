// Sesión del estudiante: cookie HttpOnly con un token; en la base solo vive su SHA-256.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { ErrorHttp } from './comun.ts';
import { sha256Hex } from './seguridad.ts';

export const COOKIE = 'est_sess';
export const cookieBorrada = `${COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;

export function leerCookie(req: Request): string | null {
  const m = (req.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? m[1] : null;
}

/**
 * Devuelve la membresía y la universidad de la sesión (nunca de lo que mande el navegador).
 * Renueva la actividad. Si la sesión no vale, responde 401 y borra la cookie.
 */
export async function exigirEstudiante(req: Request, admin: SupabaseClient): Promise<{ membresiaId: string; universidadId: string }> {
  const token = leerCookie(req);
  if (!token) throw new ErrorHttp(401, 'Sin sesión');
  const { data } = await admin.rpc('validar_sesion_estudiante', { p_token_hash: await sha256Hex(token) });
  const s = Array.isArray(data) ? data[0] : data;
  if (!s) throw new ErrorHttp(401, 'Sesión vencida');
  // Entró con la clave temporal: hasta que cree la suya, el servidor no le entrega nada más.
  if (s.debe_cambiar_clave) throw new ErrorHttp(403, 'Primero crea tu clave nueva.', 'cambiar_clave');
  return { membresiaId: s.membresia_id as string, universidadId: s.universidad_id as string };
}
