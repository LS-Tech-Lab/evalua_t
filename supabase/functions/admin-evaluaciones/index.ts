// Acciones del docente sobre talleres y reportes (solo docente con 2FA y acceso a la universidad).
// Cuerpo: { accion, universidad_id, ... }. Acciones: descargar_archivo, reporte,
//   panel, eventos, desbloquear_intento, anular_intento, abrir_ahora, cerrar_ahora
// La publicación de notas y la calificación se hacen directo en la base con el JWT del docente.
import { clienteAdmin, ErrorHttp, esUuid, exigirDocente, json, leerJson, responderError } from '../_shared/comun.ts';
import { descifrar } from '../_shared/seguridad.ts';

// Errores de negocio de la base -> mensaje en español.
const ERRORES: Record<string, [number, string]> = {
  no_disponible: [404, 'Evaluación no encontrada o no está publicada.'],
  intento_invalido: [404, 'No se encontró ese intento.'],
  sin_bloqueo: [409, 'Ese intento no está bloqueado.'],
  ya_anulado: [409, 'Ese intento ya está anulado.'],
  motivo_invalido: [400, 'Escribe el motivo (de 3 a 300 caracteres).'],
  notas_publicadas: [409, 'Oculta las notas antes de anular un intento ya enviado.'],
  ventana_pasada: [409, 'La fecha de cierre ya pasó: cámbiala antes de abrir.'],
};
function traducir(e: { message?: string } | null): never {
  const k = Object.keys(ERRORES).find((x) => e?.message?.includes(x));
  if (k) throw new ErrorHttp(ERRORES[k][0], ERRORES[k][1]);
  throw new Error(e?.message ?? 'Error desconocido');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json(req, {}, 204);
  if (req.method !== 'POST') return json(req, { error: 'Método no permitido' }, 405);

  try {
    const admin = clienteAdmin();
    const cuerpo = await leerJson(req);
    const { docenteId, universidadId } = await exigirDocente(req, admin, cuerpo.universidad_id);

    switch (cuerpo.accion) {
      // Enlace temporal (60 s) para descargar un archivo entregado; solo si es de esta universidad.
      case 'descargar_archivo': {
        if (!esUuid(cuerpo.archivo_id)) throw new ErrorHttp(400, 'Falta el archivo');
        const { data, error } = await admin.rpc('ruta_archivo_entrega', { p_universidad: universidadId, p_archivo: cuerpo.archivo_id });
        if (error) throw error;
        const f = Array.isArray(data) ? data[0] : data;
        if (!f) throw new ErrorHttp(404, 'Archivo no encontrado');
        const { data: url, error: e2 } = await admin.storage.from('entregas').createSignedUrl(f.ruta, 60, { download: f.nombre });
        if (e2 || !url) throw new Error(e2?.message ?? 'No se pudo crear el enlace');
        await admin.from('registro_auditoria').insert({
          universidad_id: universidadId, actor_tipo: 'docente', actor_id: docenteId,
          accion: 'descargar_entrega', entidad: 'entrega_archivo', entidad_id: cuerpo.archivo_id, detalle: { archivo: f.nombre },
        });
        return json(req, { url: url.signedUrl });
      }

      // Reporte con la cédula completa (se descifra aquí; la base solo guarda el texto cifrado).
      case 'reporte': {
        if (!esUuid(cuerpo.evaluacion_id)) throw new ErrorHttp(400, 'Falta la evaluación');
        const { data, error } = await admin.rpc('reporte_evaluacion', { p_universidad: universidadId, p_evaluacion: cuerpo.evaluacion_id });
        if (error) {
          if (error.message?.includes('no_disponible')) throw new ErrorHttp(404, 'Evaluación no encontrada');
          throw error;
        }
        const filas = await Promise.all((data ?? []).map(async (r: Record<string, unknown>) => ({
          membresia_id: r.membresia_id, nombre: r.nombre, cedula: await descifrar(r.cedula_cifrada as string),
          estado: r.estado, intentos: r.intentos, nota: r.nota, nota_maxima: r.nota_maxima, ultima_actividad: r.ultima_actividad,
        })));
        await admin.from('registro_auditoria').insert({
          universidad_id: universidadId, actor_tipo: 'docente', actor_id: docenteId,
          accion: 'exportar_reporte', entidad: 'evaluacion', entidad_id: cuerpo.evaluacion_id, detalle: { filas: filas.length },
        });
        return json(req, { filas });
      }

      // ---------------------------------------------------------- panel en vivo (Hito 6)
      case 'panel': {
        if (!esUuid(cuerpo.evaluacion_id)) throw new ErrorHttp(400, 'Falta la evaluación');
        const { data, error } = await admin.rpc('panel_en_vivo', { p_universidad: universidadId, p_evaluacion: cuerpo.evaluacion_id });
        if (error) traducir(error);
        return json(req, { filas: data ?? [], ahora: new Date().toISOString() });
      }

      case 'eventos': {
        if (!esUuid(cuerpo.intento_id)) throw new ErrorHttp(400, 'Falta el intento');
        const { data, error } = await admin.rpc('eventos_intento', { p_universidad: universidadId, p_intento: cuerpo.intento_id });
        if (error) traducir(error);
        return json(req, { eventos: data ?? [] });
      }

      case 'desbloquear_intento': {
        if (!esUuid(cuerpo.intento_id)) throw new ErrorHttp(400, 'Falta el intento');
        const { error } = await admin.rpc('desbloquear_intento', { p_universidad: universidadId, p_intento: cuerpo.intento_id, p_actor: docenteId });
        if (error) traducir(error);
        return json(req, { ok: true });
      }

      case 'anular_intento': {
        if (!esUuid(cuerpo.intento_id)) throw new ErrorHttp(400, 'Falta el intento');
        if (typeof cuerpo.motivo !== 'string') throw new ErrorHttp(400, ERRORES.motivo_invalido[1]);
        const { error } = await admin.rpc('anular_intento', {
          p_universidad: universidadId, p_intento: cuerpo.intento_id, p_actor: docenteId, p_motivo: cuerpo.motivo,
        });
        if (error) traducir(error);
        return json(req, { ok: true });
      }

      case 'abrir_ahora': {
        if (!esUuid(cuerpo.evaluacion_id)) throw new ErrorHttp(400, 'Falta la evaluación');
        const { error } = await admin.rpc('abrir_evaluacion_ahora', { p_universidad: universidadId, p_evaluacion: cuerpo.evaluacion_id, p_actor: docenteId });
        if (error) traducir(error);
        return json(req, { ok: true });
      }

      case 'cerrar_ahora': {
        if (!esUuid(cuerpo.evaluacion_id)) throw new ErrorHttp(400, 'Falta la evaluación');
        const { data, error } = await admin.rpc('cerrar_evaluacion_ahora', { p_universidad: universidadId, p_evaluacion: cuerpo.evaluacion_id, p_actor: docenteId });
        if (error) traducir(error);
        return json(req, { ok: true, enviados: data });
      }

      default:
        throw new ErrorHttp(400, 'Acción desconocida');
    }
  } catch (e) {
    return responderError(req, e);
  }
});
