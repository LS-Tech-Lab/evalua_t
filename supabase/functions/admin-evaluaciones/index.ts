// Acciones del docente sobre talleres y reportes (solo docente con 2FA y acceso a la universidad).
// Cuerpo: { accion, universidad_id, ... }. Acciones: descargar_archivo, reporte
// La publicación de notas y la calificación se hacen directo en la base con el JWT del docente.
import { clienteAdmin, ErrorHttp, esUuid, exigirDocente, json, leerJson, responderError } from '../_shared/comun.ts';
import { descifrar } from '../_shared/seguridad.ts';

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

      default:
        throw new ErrorHttp(400, 'Acción desconocida');
    }
  } catch (e) {
    return responderError(req, e);
  }
});
