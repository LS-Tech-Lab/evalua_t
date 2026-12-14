// Cliente de servicio, respuestas JSON, CORS y verificación del docente.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

export function clienteAdmin(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export class ErrorHttp extends Error {
  constructor(public estado: number, mensaje: string, public codigo?: string) {
    super(mensaje);
  }
}

/** ORIGENES_PERMITIDOS = lista separada por comas (por ejemplo https://tu-app.vercel.app). */
function origenPermitido(req: Request): string {
  const origen = req.headers.get('origin') ?? '';
  const lista = (Deno.env.get('ORIGENES_PERMITIDOS') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return lista.includes(origen) ? origen : '';
}

export function cabecerasCors(req: Request): HeadersInit {
  const origen = origenPermitido(req);
  return origen
    ? {
        'Access-Control-Allow-Origin': origen,
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        Vary: 'Origin',
      }
    : {};
}

export function json(req: Request, cuerpo: unknown, estado = 200, extra: HeadersInit = {}): Response {
  const h = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cabecerasCors(req), ...extra });
  // Una respuesta 204 (la consulta previa OPTIONS del navegador) no puede llevar cuerpo.
  if (estado === 204 || estado === 304) return new Response(null, { status: estado, headers: h });
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: h });
}

// IP del estudiante. Detrás del proxy de Vercel, cf-connecting-ip es la salida de Vercel (AWS), no el
// estudiante; Vercel pone la IP real como primer valor de x-forwarded-for. Quien llame directo a la
// función puede inventar ese encabezado: por eso el ingreso tiene además un tope general por estudiante.
export function ipDe(req: Request): string {
  return (
    (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() ||
    req.headers.get('x-real-ip') ||
    req.headers.get('cf-connecting-ip') ||
    'desconocida'
  );
}

const MAX_CUERPO = 300_000; // bytes; un examen con ensayos largos cabe de sobra

/** Lee el cuerpo contando bytes de verdad (un envío por trozos no trae Content-Length): se corta al pasar el tope. */
async function leerTextoLimitado(req: Request): Promise<string> {
  if (!req.body) return '';
  const lector = req.body.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_CUERPO) {
      await lector.cancel().catch(() => {});
      throw new ErrorHttp(413, 'Contenido demasiado grande');
    }
    trozos.push(value);
  }
  const todo = new Uint8Array(total);
  let pos = 0;
  for (const t of trozos) { todo.set(t, pos); pos += t.byteLength; }
  return new TextDecoder().decode(todo);
}

export async function leerJson(req: Request): Promise<Record<string, unknown>> {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_CUERPO) throw new ErrorHttp(413, 'Contenido demasiado grande');
  const texto = await leerTextoLimitado(req);
  try {
    const v = JSON.parse(texto);
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch { /* cae al error de abajo */ }
  throw new ErrorHttp(400, 'Cuerpo inválido');
}

export function esUuid(v: unknown): v is string {
  return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

/**
 * Verifica que quien llama es un docente con segundo factor (aal2) y que tiene
 * asignada la universidad pedida. Sin esto, ninguna acción se ejecuta.
 */
export async function exigirDocente(req: Request, admin: SupabaseClient, universidadId: unknown) {
  if (!esUuid(universidadId)) throw new ErrorHttp(400, 'Falta la universidad');
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) throw new ErrorHttp(401, 'No autenticado');

  const { data, error } = await admin.auth.getUser(jwt); // valida la firma y la vigencia
  if (error || !data.user) throw new ErrorHttp(401, 'Sesión inválida');

  let aal = '';
  try {
    const payload = JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    aal = payload.aal ?? '';
  } catch { /* aal queda vacío */ }
  if (aal !== 'aal2') throw new ErrorHttp(403, 'Se requiere el segundo factor');

  const { data: vinculo } = await admin
    .from('docente_universidad')
    .select('rol')
    .eq('docente_id', data.user.id)
    .eq('universidad_id', universidadId)
    .maybeSingle();
  if (!vinculo) throw new ErrorHttp(403, 'No tienes acceso a esta universidad');

  return { docenteId: data.user.id, universidadId };
}

export async function auditar(
  admin: SupabaseClient,
  f: { universidad_id: string | null; actor_tipo: 'docente' | 'estudiante' | 'sistema'; actor_id?: string | null; accion: string; entidad?: string; entidad_id?: string | null; detalle?: unknown; ip?: string },
) {
  await admin.from('registro_auditoria').insert({ detalle: {}, ...f });
}

/** Convierte cualquier error en una respuesta sin filtrar detalles internos. */
export function responderError(req: Request, e: unknown): Response {
  if (e instanceof ErrorHttp) return json(req, e.codigo ? { error: e.message, codigo: e.codigo } : { error: e.message }, e.estado);
  console.error(e);
  return json(req, { error: 'Error interno' }, 500);
}
