// Exámenes del estudiante. Rutas (POST): /listar, /iniciar, /intento, /guardar, /enviar
// La identidad sale de la cookie de sesión; el estudiante nunca elige universidad ni membresía.
// Las respuestas correctas no pasan por aquí: la base solo entrega preguntas sin marcas.
import { clienteAdmin, ErrorHttp, esUuid, json, leerJson, responderError } from '../_shared/comun.ts';
import { cookieBorrada, exigirEstudiante } from '../_shared/sesion.ts';

// Errores de negocio que lanza la base -> respuesta HTTP con mensaje en español.
const ERRORES: Record<string, [number, string]> = {
  no_disponible: [404, 'Esta evaluación no está disponible para ti.'],
  fuera_de_ventana: [403, 'Esta evaluación no está abierta en este momento.'],
  sin_intentos: [403, 'Ya usaste todos tus intentos.'],
  intento_invalido: [404, 'No se encontró ese intento.'],
  intento_cerrado: [409, 'Este examen ya fue enviado.'],
  datos_invalidos: [400, 'Las respuestas no tienen un formato válido.'],
};

function traducir(e: { message?: string } | null): never {
  const clave = Object.keys(ERRORES).find((k) => e?.message?.includes(k));
  if (clave) throw new ErrorHttp(ERRORES[clave][0], ERRORES[clave][1]);
  throw new Error(e?.message ?? 'Error desconocido');
}

/** Respuestas enviadas por el navegador: se acota el tamaño antes de pasarlas a la base. */
function respuestasValidas(v: unknown): unknown[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 200) throw new ErrorHttp(400, ERRORES.datos_invalidos[1]);
  for (const x of v) {
    const r = x as { pregunta?: unknown; valor?: unknown };
    if (!esUuid(r?.pregunta) || !r.valor || typeof r.valor !== 'object' || Array.isArray(r.valor)) {
      throw new ErrorHttp(400, ERRORES.datos_invalidos[1]);
    }
    for (const dato of Object.values(r.valor as Record<string, unknown>)) {
      if (typeof dato !== 'string' || dato.length > 20000) throw new ErrorHttp(400, ERRORES.datos_invalidos[1]);
    }
  }
  return v;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json(req, {}, 204);
  if (req.method !== 'POST') return json(req, { error: 'Método no permitido' }, 405);

  try {
    // Defensa extra contra peticiones desde otros sitios (la cookie ya es SameSite=Lax).
    if (req.headers.get('x-requested-with') !== 'plataforma') throw new ErrorHttp(400, 'Petición no válida');

    const admin = clienteAdmin();
    const ruta = new URL(req.url).pathname.split('/').filter(Boolean).pop();

    let sesion;
    try {
      sesion = await exigirEstudiante(req, admin);
    } catch (e) {
      if (e instanceof ErrorHttp && e.estado === 401) return json(req, { error: e.message }, 401, { 'Set-Cookie': cookieBorrada });
      throw e;
    }
    const { membresiaId, universidadId } = sesion;
    const cuerpo = ruta === 'listar' ? {} : await leerJson(req);

    // ---------------------------------------------------------------- listar
    if (ruta === 'listar') {
      const { data, error } = await admin.rpc('listar_evaluaciones_estudiante', { p_membresia: membresiaId, p_universidad: universidadId });
      if (error) traducir(error);
      return json(req, { evaluaciones: data ?? [] });
    }

    // --------------------------------------------------------------- iniciar
    if (ruta === 'iniciar') {
      if (!esUuid(cuerpo.evaluacion_id)) throw new ErrorHttp(400, 'Falta la evaluación');
      const { data: id, error } = await admin.rpc('iniciar_intento', {
        p_membresia: membresiaId, p_universidad: universidadId, p_evaluacion: cuerpo.evaluacion_id,
      });
      if (error) traducir(error);
      return json(req, { intento_id: id });
    }

    // ---------------------------------------------------------------- intento
    if (ruta === 'intento') {
      if (!esUuid(cuerpo.intento_id)) throw new ErrorHttp(400, 'Falta el intento');
      const { data, error } = await admin.rpc('datos_intento', {
        p_membresia: membresiaId, p_universidad: universidadId, p_intento: cuerpo.intento_id,
      });
      if (error) traducir(error);
      return json(req, data);
    }

    // ---------------------------------------------------------------- guardar
    if (ruta === 'guardar') {
      if (!esUuid(cuerpo.intento_id)) throw new ErrorHttp(400, 'Falta el intento');
      const { data, error } = await admin.rpc('guardar_respuestas', {
        p_membresia: membresiaId, p_universidad: universidadId, p_intento: cuerpo.intento_id,
        p_respuestas: respuestasValidas(cuerpo.respuestas),
      });
      if (error) traducir(error);
      // null = se acabó el tiempo y la base cerró el intento
      if (data === null) return json(req, { error: 'Se acabó el tiempo. Tu examen fue enviado con lo que tenías guardado.', tiempo_agotado: true }, 409);
      return json(req, { ok: true, vence_en: data, ahora: new Date().toISOString() });
    }

    // ----------------------------------------------------------------- enviar
    if (ruta === 'enviar') {
      if (!esUuid(cuerpo.intento_id)) throw new ErrorHttp(400, 'Falta el intento');
      const { error } = await admin.rpc('enviar_intento', {
        p_membresia: membresiaId, p_universidad: universidadId, p_intento: cuerpo.intento_id,
        p_respuestas: respuestasValidas(cuerpo.respuestas),
      });
      if (error) traducir(error);
      return json(req, { ok: true });
    }

    throw new ErrorHttp(404, 'No encontrado');
  } catch (e) {
    return responderError(req, e);
  }
});
