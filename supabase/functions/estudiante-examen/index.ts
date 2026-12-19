// Exámenes, talleres, notas y avisos del estudiante. Rutas (POST):
//   /listar, /iniciar, /intento, /guardar, /enviar, /resultado-intento, /salida, /justificar, /integridad, /evento   (exámenes)
//   /talleres, /archivo-preparar, /archivo-confirmar, /archivo-quitar, /rubrica   (talleres)
//   /resultados, /detalle, /avisos, /avisos-leidos            (notas y avisos)
//   /clases, /clase-pase, /clase-avance                       (clases interactivas del curso)
//   /practica-opciones, /practica-iniciar, /practica-ver, /practica-responder, /practica-resumen   (modo práctica)
//   /clases-vivo   (clases en vivo con enlace de videollamada)
// La identidad sale de la cookie de sesión; el estudiante nunca elige universidad ni membresía.
// Se despliega con --no-verify-jwt: el estudiante no usa Supabase Auth. Toda ruta pasa primero por exigirEstudiante()
// (_shared/sesion.ts), que valida la cookie est_sess contra la base antes de tocar nada.
// Las respuestas correctas no pasan por aquí: la base solo entrega preguntas sin marcas.
import { clienteAdmin, ErrorHttp, esUuid, json, leerJson, responderError } from '../_shared/comun.ts';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { cookieBorrada, exigirEstudiante } from '../_shared/sesion.ts';
import { firmarPase } from '../_shared/pase.ts';

// Errores de negocio que lanza la base -> respuesta HTTP con mensaje en español.
const ERRORES: Record<string, [number, string]> = {
  no_disponible: [404, 'Esta evaluación no está disponible para ti.'],
  fuera_de_ventana: [403, 'Esta evaluación no está abierta en este momento.'],
  sin_intentos: [403, 'Ya usaste todos tus intentos.'],
  intento_invalido: [404, 'No se encontró ese intento.'],
  intento_cerrado: [409, 'Este examen ya fue enviado.'],
  intento_en_curso: [409, 'Este examen todavía no se ha enviado.'],
  intento_bloqueado: [423, 'Tu examen está bloqueado porque saliste de la página. Avisa a tu profesor para que lo desbloquee.'],
  justificacion_pendiente: [428, 'Escribe por qué saliste de la página para poder continuar.'],
  justificacion_invalida: [400, 'Escribe una explicación de entre 10 y 500 caracteres.'],
  datos_invalidos: [400, 'Las respuestas no tienen un formato válido.'],
  tipo_no_permitido: [400, 'Ese tipo de archivo no está permitido.'],
  archivo_grande: [400, 'El archivo está vacío o supera el tamaño máximo del taller.'],
  demasiados_archivos: [400, 'Ya subiste el máximo de archivos permitido.'],
  entrega_calificada: [409, 'Tu entrega ya fue calificada y no se puede cambiar.'],
  archivo_invalido: [404, 'No se encontró ese archivo.'],
  clase_no_disponible: [404, 'Esta clase no está disponible para ti.'],
  practica_cerrada: [404, 'La práctica no está disponible en esta unidad curricular.'],
  practica_sin_preguntas: [404, 'No hay preguntas para practicar con esas opciones. Prueba con otro tema o dificultad.'],
  practica_sesion_invalida: [404, 'No se encontró esa sesión de práctica.'],
  practica_ya_respondida: [409, 'Ya respondiste esta pregunta.'],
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

const BUCKET = 'entregas';

/** Tamaño real de un objeto ya subido (null si no existe). */
async function tamanoReal(admin: SupabaseClient, ruta: string): Promise<number | null> {
  const i = ruta.lastIndexOf('/');
  const { data } = await admin.storage.from(BUCKET).list(ruta.slice(0, i), { search: ruta.slice(i + 1), limit: 5 });
  const o = (data ?? []).find((x) => x.name === ruta.slice(i + 1));
  const t = Number((o?.metadata as { size?: number } | null)?.size);
  return o && Number.isFinite(t) ? t : null;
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
    const SIN_CUERPO = ['listar', 'talleres', 'resultados', 'avisos', 'avisos-leidos'];
    const cuerpo = SIN_CUERPO.includes(ruta ?? '') ? {} : await leerJson(req);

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

      // Estado de salidas y bloqueo: lo decide la base, así que recargar la página no lo salta.
      const { data: bloqueo, error: e2 } = await admin.rpc('estado_bloqueo', {
        p_membresia: membresiaId, p_universidad: universidadId, p_intento: cuerpo.intento_id,
      });
      if (e2) traducir(e2);
      return json(req, { ...(data as Record<string, unknown>), bloqueo });
    }

    // ------------------------------------------------- resultado de un intento enviado
    // La base decide qué se muestra (nota, partes, respuestas correctas) según lo que permitió el docente.
    if (ruta === 'resultado-intento') {
      if (!esUuid(cuerpo.intento_id)) throw new ErrorHttp(400, 'Falta el intento');
      const { data, error } = await admin.rpc('resultado_intento', {
        p_membresia: membresiaId, p_universidad: universidadId, p_intento: cuerpo.intento_id,
      });
      if (error) traducir(error);
      return json(req, data);
    }

    // ----------------------------------------------- salida de la página y justificación
    if (ruta === 'salida') {
      if (!esUuid(cuerpo.intento_id)) throw new ErrorHttp(400, 'Falta el intento');
      const { data, error } = await admin.rpc('registrar_salida', {
        p_membresia: membresiaId, p_universidad: universidadId, p_intento: cuerpo.intento_id,
      });
      if (error) traducir(error);
      return json(req, data);
    }

    // ------------------------------------- bloqueo de copiar/pegar (opcional por examen)
    if (ruta === 'integridad') {
      if (!esUuid(cuerpo.intento_id)) throw new ErrorHttp(400, 'Falta el intento');
      const { data, error } = await admin.rpc('integridad_intento', {
        p_membresia: membresiaId, p_universidad: universidadId, p_intento: cuerpo.intento_id,
      });
      if (error) traducir(error);
      return json(req, data);
    }

    if (ruta === 'evento') {
      if (!esUuid(cuerpo.intento_id)) throw new ErrorHttp(400, 'Falta el intento');
      if (cuerpo.tipo !== 'copia' && cuerpo.tipo !== 'pegado' && cuerpo.tipo !== 'corte') throw new ErrorHttp(400, 'Evento no válido');
      const { data, error } = await admin.rpc('registrar_evento_integridad', {
        p_membresia: membresiaId, p_universidad: universidadId, p_intento: cuerpo.intento_id, p_tipo: cuerpo.tipo,
      });
      if (error) traducir(error);
      return json(req, data);
    }

    if (ruta === 'justificar') {
      if (!esUuid(cuerpo.intento_id)) throw new ErrorHttp(400, 'Falta el intento');
      if (typeof cuerpo.texto !== 'string' || cuerpo.texto.length > 2000) throw new ErrorHttp(400, ERRORES.justificacion_invalida[1]);
      const { error } = await admin.rpc('justificar_salida', {
        p_membresia: membresiaId, p_universidad: universidadId, p_intento: cuerpo.intento_id, p_texto: cuerpo.texto,
      });
      if (error) traducir(error);
      return json(req, { ok: true });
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

    // --------------------------------------------------------------- talleres
    if (ruta === 'talleres') {
      const { data, error } = await admin.rpc('listar_talleres_estudiante', { p_membresia: membresiaId, p_universidad: universidadId });
      if (error) traducir(error);
      return json(req, { talleres: data ?? [] });
    }

    // Rúbrica del taller: la estructura siempre; los puntajes solo con las notas publicadas (lo decide la base).
    if (ruta === 'rubrica') {
      if (!esUuid(cuerpo.evaluacion_id)) throw new ErrorHttp(400, 'Falta el taller');
      const { data, error } = await admin.rpc('rubrica_estudiante', { p_membresia: membresiaId, p_universidad: universidadId, p_evaluacion: cuerpo.evaluacion_id });
      if (error) traducir(error);
      return json(req, { rubrica: data ?? null });
    }

    // La base reserva el lugar (valida ventana, cantidad, tipo y tamaño) y el navegador sube directo al almacenamiento.
    if (ruta === 'archivo-preparar') {
      if (!esUuid(cuerpo.evaluacion_id)) throw new ErrorHttp(400, 'Falta el taller');
      const tam = Number(cuerpo.tam_bytes);
      if (typeof cuerpo.nombre !== 'string' || !Number.isFinite(tam)) throw new ErrorHttp(400, 'Datos inválidos');
      const { data, error } = await admin.rpc('preparar_archivo_entrega', {
        p_membresia: membresiaId, p_universidad: universidadId, p_evaluacion: cuerpo.evaluacion_id,
        p_nombre: cuerpo.nombre, p_tam: Math.floor(tam),
      });
      if (error) traducir(error);
      const f = Array.isArray(data) ? data[0] : data;
      const { data: firmada, error: e2 } = await admin.storage.from(BUCKET).createSignedUploadUrl(f.ruta);
      if (e2 || !firmada) {
        await admin.rpc('quitar_archivo_entrega', { p_membresia: membresiaId, p_universidad: universidadId, p_archivo: f.archivo_id, p_forzar: true });
        throw new Error(e2?.message ?? 'No se pudo preparar la subida');
      }
      return json(req, { archivo_id: f.archivo_id, url: firmada.signedUrl });
    }

    if (ruta === 'archivo-confirmar') {
      if (!esUuid(cuerpo.archivo_id)) throw new ErrorHttp(400, 'Falta el archivo');
      const { data: fila } = await admin.from('entrega_archivo').select('ruta, entrega_id').eq('id', cuerpo.archivo_id).eq('universidad_id', universidadId).maybeSingle();
      const { data: dueno } = fila
        ? await admin.from('entrega').select('id').eq('id', fila.entrega_id).eq('membresia_id', membresiaId).eq('universidad_id', universidadId).maybeSingle()
        : { data: null };
      if (!fila || !dueno) throw new ErrorHttp(404, ERRORES.archivo_invalido[1]);

      const real = await tamanoReal(admin, fila.ruta);
      if (real === null) throw new ErrorHttp(400, 'El archivo no llegó completo. Intenta subirlo de nuevo.');
      const { error } = await admin.rpc('confirmar_archivo_entrega', {
        p_membresia: membresiaId, p_universidad: universidadId, p_archivo: cuerpo.archivo_id, p_tam_real: real,
      });
      if (error) {
        // Si no se acepta (muy grande, fuera de hora, calificada), no se deja basura en el almacenamiento.
        if (/archivo_grande|fuera_de_ventana|entrega_calificada/.test(error.message ?? '')) {
          await admin.storage.from(BUCKET).remove([fila.ruta]);
          await admin.rpc('quitar_archivo_entrega', { p_membresia: membresiaId, p_universidad: universidadId, p_archivo: cuerpo.archivo_id, p_forzar: true });
        }
        traducir(error);
      }
      return json(req, { ok: true });
    }

    if (ruta === 'archivo-quitar') {
      if (!esUuid(cuerpo.archivo_id)) throw new ErrorHttp(400, 'Falta el archivo');
      const { data: rutaBorrada, error } = await admin.rpc('quitar_archivo_entrega', {
        p_membresia: membresiaId, p_universidad: universidadId, p_archivo: cuerpo.archivo_id,
      });
      if (error) traducir(error);
      if (rutaBorrada) await admin.storage.from(BUCKET).remove([rutaBorrada as string]);
      return json(req, { ok: true });
    }

    // ------------------------------------------------------------ notas y avisos
    if (ruta === 'resultados') {
      const { data, error } = await admin.rpc('resultados_estudiante', { p_membresia: membresiaId, p_universidad: universidadId });
      if (error) traducir(error);
      return json(req, { resultados: data ?? [] });
    }

    if (ruta === 'detalle') {
      if (!esUuid(cuerpo.evaluacion_id)) throw new ErrorHttp(400, 'Falta la evaluación');
      const { data, error } = await admin.rpc('detalle_resultado', {
        p_membresia: membresiaId, p_universidad: universidadId, p_evaluacion: cuerpo.evaluacion_id,
      });
      if (error) traducir(error);
      return json(req, data);
    }

    if (ruta === 'avisos') {
      const { data, error } = await admin.rpc('listar_avisos', { p_membresia: membresiaId, p_universidad: universidadId });
      if (error) traducir(error);
      return json(req, { avisos: data ?? [] });
    }

    if (ruta === 'avisos-leidos') {
      const { error } = await admin.rpc('marcar_avisos_leidos', { p_membresia: membresiaId, p_universidad: universidadId });
      if (error) traducir(error);
      return json(req, { ok: true });
    }

    // ------------------------------------------------------------ clases interactivas
    // El estudiante solo ve clases publicadas de cursos donde tiene matrícula activa (lo decide la base).
    if (ruta === 'clases') {
      if (!esUuid(cuerpo.curso_id)) throw new ErrorHttp(400, 'Falta la unidad curricular');
      const { data, error } = await admin.rpc('listar_clases_estudiante', {
        p_membresia: membresiaId, p_universidad: universidadId, p_curso: cuerpo.curso_id,
      });
      if (error) traducir(error);
      return json(req, { clases: data ?? [] });
    }

    // Pase firmado de 4 h para que /api/clase entregue el HTML de esa clase (y de ninguna otra).
    if (ruta === 'clase-pase') {
      if (!esUuid(cuerpo.clase_id)) throw new ErrorHttp(400, 'Falta la clase');
      const { data, error } = await admin.rpc('acceso_clase_estudiante', {
        p_membresia: membresiaId, p_universidad: universidadId, p_clase: cuerpo.clase_id,
      });
      if (error) traducir(error);
      const c = Array.isArray(data) ? data[0] : data;
      if (!c) throw new ErrorHttp(404, ERRORES.clase_no_disponible[1]);
      const secreto = Deno.env.get('CLASES_SECRETO') ?? '';
      if (secreto.length < 32) throw new ErrorHttp(503, 'Las clases todavía no están activadas. Avisa a tu profesor.');
      const pase = await firmarPase(secreto, { c: c.id, u: universidadId, a: c.archivo, r: 'e' });
      return json(req, { pase, clase: { id: c.id, curso_id: c.curso_id, titulo: c.titulo, color: c.color, total_diapositivas: c.total_diapositivas, diapositiva: c.diapositiva } });
    }

    if (ruta === 'clase-avance') {
      const d = Number(cuerpo.diapositiva);
      if (!esUuid(cuerpo.clase_id) || !Number.isInteger(d) || d < 1 || d > 500) throw new ErrorHttp(400, 'Datos inválidos');
      const { error } = await admin.rpc('guardar_avance_clase', {
        p_membresia: membresiaId, p_universidad: universidadId, p_clase: cuerpo.clase_id, p_diapositiva: d,
      });
      if (error) traducir(error);
      return json(req, { ok: true });
    }

    // ------------------------------------------------------------ modo práctica
    // Preguntas del banco que el docente marcó para practicar: sin nota ni tiempo. La respuesta correcta y las
    // explicaciones se entregan solo DESPUÉS de responder cada pregunta (lo decide la base, no esta función).
    if (ruta === 'practica-opciones') {
      if (!esUuid(cuerpo.curso_id)) throw new ErrorHttp(400, 'Falta la unidad curricular');
      const { data, error } = await admin.rpc('practica_opciones', {
        p_membresia: membresiaId, p_universidad: universidadId, p_curso: cuerpo.curso_id,
      });
      if (error) traducir(error);
      return json(req, data);
    }

    if (ruta === 'practica-iniciar') {
      if (!esUuid(cuerpo.curso_id)) throw new ErrorHttp(400, 'Falta la unidad curricular');
      const cantidad = cuerpo.cantidad === undefined ? 10 : Number(cuerpo.cantidad);
      if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 30) throw new ErrorHttp(400, ERRORES.datos_invalidos[1]);
      const tema = typeof cuerpo.tema === 'string' && cuerpo.tema.trim() ? cuerpo.tema.trim() : null;
      if (tema !== null && tema.length > 80) throw new ErrorHttp(400, ERRORES.datos_invalidos[1]);
      const dificultad = typeof cuerpo.dificultad === 'string' && cuerpo.dificultad ? cuerpo.dificultad : null;
      if (dificultad !== null && !['facil', 'media', 'dificil'].includes(dificultad)) throw new ErrorHttp(400, ERRORES.datos_invalidos[1]);
      const repasar = cuerpo.repasar_de === undefined || cuerpo.repasar_de === null ? null : cuerpo.repasar_de;
      if (repasar !== null && !esUuid(repasar)) throw new ErrorHttp(400, ERRORES.datos_invalidos[1]);
      const { data, error } = await admin.rpc('practica_iniciar', {
        p_membresia: membresiaId, p_universidad: universidadId, p_curso: cuerpo.curso_id,
        p_tema: tema, p_dificultad: dificultad, p_cantidad: cantidad, p_repasar_de: repasar,
      });
      if (error) traducir(error);
      return json(req, { sesion_id: data });
    }

    if (ruta === 'practica-ver') {
      if (!esUuid(cuerpo.sesion_id)) throw new ErrorHttp(400, 'Falta la sesión de práctica');
      const { data, error } = await admin.rpc('practica_ver', {
        p_membresia: membresiaId, p_universidad: universidadId, p_sesion: cuerpo.sesion_id,
      });
      if (error) traducir(error);
      return json(req, data);
    }

    if (ruta === 'practica-responder') {
      if (!esUuid(cuerpo.sesion_id) || !esUuid(cuerpo.pregunta_id)) throw new ErrorHttp(400, ERRORES.datos_invalidos[1]);
      const v = cuerpo.valor;
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw new ErrorHttp(400, ERRORES.datos_invalidos[1]);
      for (const dato of Object.values(v as Record<string, unknown>)) {
        if (typeof dato !== 'string' || dato.length > 500) throw new ErrorHttp(400, ERRORES.datos_invalidos[1]);
      }
      const { data, error } = await admin.rpc('practica_responder', {
        p_membresia: membresiaId, p_universidad: universidadId, p_sesion: cuerpo.sesion_id, p_pregunta: cuerpo.pregunta_id, p_valor: v,
      });
      if (error) traducir(error);
      return json(req, data);
    }

    if (ruta === 'practica-resumen') {
      if (!esUuid(cuerpo.sesion_id)) throw new ErrorHttp(400, 'Falta la sesión de práctica');
      const { data, error } = await admin.rpc('practica_resumen', {
        p_membresia: membresiaId, p_universidad: universidadId, p_sesion: cuerpo.sesion_id,
      });
      if (error) traducir(error);
      return json(req, data);
    }

    // Clases en vivo (enlace de videollamada): el enlace solo viaja desde 15 min antes del inicio.
    if (ruta === 'clases-vivo') {
      if (!esUuid(cuerpo.curso_id)) throw new ErrorHttp(400, 'Falta la unidad curricular');
      const { data, error } = await admin.rpc('clases_vivo_estudiante', {
        p_membresia: membresiaId, p_universidad: universidadId, p_curso: cuerpo.curso_id,
      });
      if (error) traducir(error);
      return json(req, data ?? []);
    }

    throw new ErrorHttp(404, 'No encontrado');
  } catch (e) {
    return responderError(req, e);
  }
});
