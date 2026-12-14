// Verificación pública de códigos (sin sesión). Ruta: /consultar
// Cuerpo: { codigo, huella? }. Responde solo lo mínimo (ver verificar_codigo_publico en la migración 0012 y 0013: incluye los sellos y códigos de eval3).
// Se despliega con --no-verify-jwt. Límite: 30 consultas por IP cada 10 minutos.
import { clienteAdmin, ErrorHttp, ipDe, json, leerJson, responderError } from '../_shared/comun.ts';

const MAX_POR_IP = 30;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json(req, {}, 204);
  if (req.method !== 'POST') return json(req, { error: 'Método no permitido' }, 405);

  try {
    const admin = clienteAdmin();
    const ruta = new URL(req.url).pathname.split('/').filter(Boolean).pop();
    if (ruta !== 'consultar') throw new ErrorHttp(404, 'No encontrado');

    const cuerpo = await leerJson(req);
    const codigo = typeof cuerpo.codigo === 'string' ? cuerpo.codigo.slice(0, 80) : '';
    const huella = typeof cuerpo.huella === 'string' && /^[0-9a-fA-F]{16,128}$/.test(cuerpo.huella) ? cuerpo.huella : null;
    if (!codigo.trim()) throw new ErrorHttp(400, 'Escribe el código.');

    // Límite por IP (misma tabla del ingreso, con prefijo para no mezclarlos).
    const ip = 'v:' + (await ipDe(req));
    const desde = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { count } = await admin.from('intento_ingreso').select('id', { count: 'exact', head: true }).eq('ip', ip).gte('creado_en', desde);
    if ((count ?? 0) >= MAX_POR_IP) throw new ErrorHttp(429, 'Demasiadas consultas. Espera unos minutos.');
    await admin.from('intento_ingreso').insert({ ip });

    const { data, error } = await admin.rpc('verificar_codigo_publico', { p_codigo: codigo, p_huella: huella });
    if (error) throw error;
    return json(req, data ?? { valido: false });
  } catch (e) {
    return responderError(req, e);
  }
});
