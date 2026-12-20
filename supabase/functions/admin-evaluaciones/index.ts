// Acciones del docente sobre talleres y reportes (solo docente con 2FA y acceso a la universidad).
// Cuerpo: { accion, universidad_id, ... }. Acciones: descargar_archivo, reporte,
//   sellar_reporte, borrar_evaluacion, borrar_curso_total, panel, eventos, desbloquear_intento, anular_intento, abrir_ahora, cerrar_ahora,
//   clonar_evaluacion (copia un examen como borrador, con sus preguntas),
//   clase_pase (pase firmado para ver una clase, aunque no esté publicada),
//   clase_subida (enlace de subida para un HTML nuevo) y clase_registrar (crea la clase, oculta, ya subido el archivo),
//   clase_reemplazar (cambia el HTML de una clase ya creada por otro subido antes con clase_subida; conserva su lugar, su estado y el avance),
//   clase_borrar (borra la clase, el avance de los estudiantes y su HTML del almacén),
//   habilitados (interruptor «solo estudiantes elegidos» y lista de matriculados con su casilla),
//   fijar_habilitados (guarda el interruptor y los estudiantes activados; avisa a los nuevos si ya está publicada)
// La publicación de notas y la calificación se hacen directo en la base con el JWT del docente.
import { clienteAdmin, ErrorHttp, esUuid, exigirDocente, json, leerJson, responderError } from '../_shared/comun.ts';
import { descifrar } from '../_shared/seguridad.ts';
import { codigoSelloNuevo, ESTADOS_REPORTE, huellaDe, ordenar } from '../_shared/sello.ts';
import { firmarPase } from '../_shared/pase.ts';
import { archivoDe, sufijoAleatorio } from '../_shared/clase_nueva.ts';

// Errores de negocio de la base -> mensaje en español.
const ERRORES: Record<string, [number, string]> = {
  no_disponible: [404, 'Evaluación no encontrada o no está publicada.'],
  intento_invalido: [404, 'No se encontró ese intento.'],
  sin_bloqueo: [409, 'Ese intento no está bloqueado.'],
  ya_anulado: [409, 'Ese intento ya está anulado.'],
  motivo_invalido: [400, 'Escribe el motivo (de 3 a 300 caracteres).'],
  notas_publicadas: [409, 'Oculta las notas antes de anular un intento ya enviado.'],
  ventana_pasada: [409, 'La fecha de cierre ya pasó: cámbiala antes de abrir.'],
  con_sello: [409, 'No se puede borrar: ya tiene un reporte sellado.'],
  clase_no_disponible: [404, 'No se encontró esa clase en esta universidad.'],
  curso_no_disponible: [404, 'No se encontró esa unidad curricular.'],
  clase_ya_existe: [409, 'Esa clase ya está registrada en la unidad curricular.'],
  estudiante_invalido: [400, 'Alguno de los estudiantes elegidos ya no está matriculado en esta unidad curricular. Recarga la lista.'],
  solo_examen: [400, 'Solo se pueden clonar exámenes.'],
  datos_invalidos: [400, 'Datos inválidos.'],
};
/** Errores del borrado total (unidad curricular o estudiante). */
const ERRORES_BORRADO: Record<string, [number, string]> = {
  no_disponible: [404, 'No se encontró en esta universidad.'],
  con_sello: [409, 'No se puede borrar: tiene reportes sellados. Archívala en su lugar.'],
  notas_publicadas: [409, 'Tiene notas publicadas: marca la casilla para borrarla igualmente.'],
  confirmacion: [400, 'El texto de confirmación no coincide.'],
};
function traducirBorrado(e: { message?: string } | null): never {
  const k = Object.keys(ERRORES_BORRADO).find((x) => e?.message?.includes(x));
  if (k) throw new ErrorHttp(ERRORES_BORRADO[k][0], ERRORES_BORRADO[k][1]);
  throw new Error(e?.message ?? 'Error desconocido');
}

function traducir(e: { message?: string } | null): never {
  const k = Object.keys(ERRORES).find((x) => e?.message?.includes(x));
  if (k) throw new ErrorHttp(ERRORES[k][0], ERRORES[k][1]);
  throw new Error(e?.message ?? 'Error desconocido');
}

/** El archivo tiene que estar de verdad en el bucket `clases`, dentro de la carpeta de ESTA universidad, y no estar vacío. */
async function comprobarArchivoSubido(admin: ReturnType<typeof clienteAdmin>, universidadId: string, archivo: string): Promise<void> {
  const { data: lista, error: eLista } = await admin.storage.from('clases').list(universidadId, { search: `${archivo}.html`, limit: 5 });
  if (eLista) throw new Error(eLista.message);
  const f = (lista ?? []).find((x) => x.name === `${archivo}.html`);
  if (!f) throw new ErrorHttp(409, 'No se encontró el archivo subido. Vuelve a intentarlo.');
  if (Number((f.metadata as { size?: number } | null)?.size ?? 0) < 200) throw new ErrorHttp(400, 'El archivo está vacío o es demasiado pequeño para ser una clase.');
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

      // ---------------------------------------------------------- reporte sellado (Hito 7)
      // Lee el reporte de la base, lo firma (SHA-256 de su contenido visible) y guarda el sello.
      // El navegador arma el Excel con EXACTAMENTE estas filas, por eso el archivo coincide con la huella.
      case 'sellar_reporte': {
        if (!esUuid(cuerpo.evaluacion_id)) throw new ErrorHttp(400, 'Falta la evaluación');
        const { data, error } = await admin.rpc('reporte_evaluacion', { p_universidad: universidadId, p_evaluacion: cuerpo.evaluacion_id });
        if (error) traducir(error);
        const crudas = await Promise.all((data ?? []).map(async (r: Record<string, unknown>) => ({
          membresia_id: r.membresia_id as string, nombre: r.nombre as string, cedula: await descifrar(r.cedula_cifrada as string),
          estado: r.estado as string, intentos: r.intentos as number,
          nota: r.nota === null ? null : Number(r.nota), nota_maxima: Number(r.nota_maxima), ultima_actividad: r.ultima_actividad as string | null,
        })));
        const filas = ordenar(crudas);
        // La huella usa la etiqueta visible del estado («Calificado»), que es lo que queda escrito en el Excel.
        const huella = await huellaDe(filas.map((f) => ({ ...f, estado: ESTADOS_REPORTE[f.estado] ?? f.estado })));
        const notas = filas.filter((f) => f.nota !== null).map((f) => f.nota as number);
        const promedio = notas.length ? Math.round((notas.reduce((a, b) => a + b, 0) / notas.length) * 100) / 100 : null;
        let codigo = '';
        for (let intento = 0; intento < 5; intento++) {
          codigo = codigoSelloNuevo();
          const { error: e2 } = await admin.rpc('crear_sello_reporte', {
            p_universidad: universidadId, p_evaluacion: cuerpo.evaluacion_id, p_codigo: codigo, p_huella: huella,
            p_filas: filas.length, p_promedio: promedio, p_actor: docenteId,
          });
          if (!e2) return json(req, {
            codigo, huella, generado_en: new Date().toISOString(),
            filas,
          });
          if (!e2.message?.includes('duplicate')) traducir(e2);
        }
        throw new Error('No se pudo generar un código único');
      }

      // Clona un examen: la copia nace como borrador, sin fechas ni notas, con la misma configuración y las mismas preguntas.
      case 'clonar_evaluacion': {
        if (!esUuid(cuerpo.evaluacion_id)) throw new ErrorHttp(400, 'Falta la evaluación');
        const { data, error } = await admin.rpc('clonar_evaluacion', { p_universidad: universidadId, p_evaluacion: cuerpo.evaluacion_id, p_actor: docenteId });
        if (error) traducir(error);
        return json(req, { id: data });
      }

      // Borra la evaluación si nadie la ha usado; si ya tiene intentos o entregas, la archiva (se oculta y se cierra).
      case 'borrar_evaluacion': {
        if (!esUuid(cuerpo.evaluacion_id)) throw new ErrorHttp(400, 'Falta la evaluación');
        const { data, error } = await admin.rpc('borrar_evaluacion', { p_universidad: universidadId, p_evaluacion: cuerpo.evaluacion_id, p_actor: docenteId });
        if (error) traducir(error);
        return json(req, { resultado: data });
      }

      // Borrado total de una unidad curricular (solo docente). Sin `ejecutar` solo cuenta lo que se borraría.
      // Con `ejecutar` exige escribir el código de la unidad. Con notas publicadas pide además `forzar`;
      // con reportes sellados nunca se borra.
      case 'borrar_curso_total': {
        if (!esUuid(cuerpo.curso_id)) throw new ErrorHttp(400, 'Falta la unidad curricular');
        const ejecutar = cuerpo.ejecutar === true;
        const { data, error } = await admin.rpc('borrar_curso_total', {
          p_universidad: universidadId, p_curso: cuerpo.curso_id, p_actor: docenteId,
          p_confirmar: typeof cuerpo.confirmar === 'string' ? cuerpo.confirmar : '', p_ejecutar: ejecutar,
          p_forzar: cuerpo.forzar === true,
        });
        if (error) traducirBorrado(error);
        const { rutas, ...resumen } = (data ?? {}) as Record<string, unknown> & { rutas?: string[] };
        if (ejecutar && Array.isArray(rutas) && rutas.length) {
          // Los archivos se quitan después de la base; si falla alguno, la base ya quedó limpia.
          const { error: e2 } = await admin.storage.from('entregas').remove(rutas);
          if (e2) console.error('borrar_curso_total: no se pudieron quitar archivos', e2.message);
        }
        return json(req, resumen);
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

      // Pase firmado de 4 h para que el docente vea cualquier clase de su universidad (publicada o no).
      case 'clase_pase': {
        if (!esUuid(cuerpo.clase_id)) throw new ErrorHttp(400, 'Falta la clase');
        const { data, error } = await admin.rpc('acceso_clase_docente', { p_universidad: universidadId, p_clase: cuerpo.clase_id });
        if (error) traducir(error);
        const c = Array.isArray(data) ? data[0] : data;
        if (!c) throw new ErrorHttp(404, ERRORES.clase_no_disponible[1]);
        const secreto = Deno.env.get('CLASES_SECRETO') ?? '';
        if (secreto.length < 32) throw new ErrorHttp(503, 'Falta configurar CLASES_SECRETO en los secretos de las funciones.');
        const pase = await firmarPase(secreto, { c: c.id, u: universidadId, a: c.archivo, r: 'd' });
        return json(req, { pase, clase: { id: c.id, curso_id: c.curso_id, titulo: c.titulo, color: c.color, total_diapositivas: c.total_diapositivas, diapositiva: 1 } });
      }

      // ---------------------------------------------------------- agregar una clase desde el panel (sin repositorio ni SQL)
      // 1) clase_subida: comprueba la unidad curricular y entrega un enlace de subida (un solo archivo, ruta fija) al bucket `clases`.
      case 'clase_subida': {
        if (!esUuid(cuerpo.curso_id)) throw new ErrorHttp(400, 'Falta la unidad curricular');
        const titulo = typeof cuerpo.titulo === 'string' ? cuerpo.titulo : '';
        const { data: curso } = await admin.from('curso').select('id').eq('id', cuerpo.curso_id).eq('universidad_id', universidadId).maybeSingle();
        if (!curso) throw new ErrorHttp(404, ERRORES.curso_no_disponible[1]);
        const archivo = archivoDe(titulo, sufijoAleatorio());
        const ruta = `${universidadId}/${archivo}.html`;
        const { data, error } = await admin.storage.from('clases').createSignedUploadUrl(ruta);
        if (error || !data) throw new Error(error?.message ?? 'No se pudo preparar la subida');
        return json(req, { archivo, ruta, token: data.token });
      }

      // 2) clase_registrar: con el archivo ya subido, crea la clase (oculta) en la unidad curricular.
      case 'clase_registrar': {
        if (!esUuid(cuerpo.curso_id)) throw new ErrorHttp(400, 'Falta la unidad curricular');
        const archivo = typeof cuerpo.archivo === 'string' ? cuerpo.archivo : '';
        if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(archivo)) throw new ErrorHttp(400, ERRORES.datos_invalidos[1]);
        const total = Number(cuerpo.total_diapositivas);
        if (!Number.isInteger(total) || total < 1 || total > 500) throw new ErrorHttp(400, 'Indica cuántas diapositivas tiene la clase (de 1 a 500).');
        const color = typeof cuerpo.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(cuerpo.color) ? cuerpo.color : '#c8f31d';
        const resumen = typeof cuerpo.resumen === 'string' && cuerpo.resumen.trim() ? cuerpo.resumen.trim().slice(0, 400) : null;
        const titulo = typeof cuerpo.titulo === 'string' ? cuerpo.titulo : '';

        await comprobarArchivoSubido(admin, universidadId, archivo);

        const { data: id, error } = await admin.rpc('registrar_clase', {
          p_universidad: universidadId, p_docente: docenteId, p_curso: cuerpo.curso_id, p_archivo: archivo,
          p_titulo: titulo, p_resumen: resumen, p_total: total, p_color: color,
        });
        if (error) traducir(error);
        return json(req, { id });
      }

      // 3) clase_reemplazar: la clase ya existe; con el HTML nuevo ya subido (clase_subida), lo pone en su lugar. Conserva el id,
      // el orden, si está publicada u oculta y el avance de los estudiantes (ajustado al nuevo total). Quita el HTML anterior del almacén.
      case 'clase_reemplazar': {
        if (!esUuid(cuerpo.clase_id)) throw new ErrorHttp(400, 'Falta la clase');
        const archivo = typeof cuerpo.archivo === 'string' ? cuerpo.archivo : '';
        if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(archivo)) throw new ErrorHttp(400, ERRORES.datos_invalidos[1]);
        const total = Number(cuerpo.total_diapositivas);
        if (!Number.isInteger(total) || total < 1 || total > 500) throw new ErrorHttp(400, 'Indica cuántas diapositivas tiene la clase (de 1 a 500).');
        const resumen = typeof cuerpo.resumen === 'string' && cuerpo.resumen.trim() ? cuerpo.resumen.trim().slice(0, 400) : null;
        const titulo = typeof cuerpo.titulo === 'string' ? cuerpo.titulo : '';
        await comprobarArchivoSubido(admin, universidadId, archivo);

        const { data: anterior, error } = await admin.rpc('reemplazar_clase', {
          p_universidad: universidadId, p_docente: docenteId, p_clase: cuerpo.clase_id, p_archivo: archivo,
          p_titulo: titulo, p_resumen: resumen, p_total: total,
        });
        if (error) {
          // La base rechazó el cambio: el archivo nuevo quedó huérfano en el almacén (privado); se quita para no dejar basura.
          await admin.storage.from('clases').remove([`${universidadId}/${archivo}.html`]);
          traducir(error);
        }
        // El HTML anterior se quita después de la base. Si venía del repositorio no está en el almacén y no pasa nada.
        if (typeof anterior === 'string' && anterior !== archivo) {
          const { error: eq } = await admin.storage.from('clases').remove([`${universidadId}/${anterior}.html`]);
          if (eq) console.error('clase_reemplazar: no se pudo quitar el archivo anterior', eq.message);
        }
        return json(req, { ok: true });
      }

      // Borra la clase (y el avance de los estudiantes en ella). Si el HTML estaba en el almacén `clases`, también se quita.
      // Si la clase venía del repositorio (carpeta clases/), el archivo del repositorio no se toca.
      case 'clase_borrar': {
        if (!esUuid(cuerpo.clase_id)) throw new ErrorHttp(400, 'Falta la clase');
        const { data: archivo, error } = await admin.rpc('borrar_clase', { p_universidad: universidadId, p_docente: docenteId, p_clase: cuerpo.clase_id });
        if (error) traducir(error);
        // El archivo se quita después de la base; si falla, la clase ya no existe y el archivo queda huérfano (inofensivo, privado).
        const { error: eq } = await admin.storage.from('clases').remove([`${universidadId}/${archivo}.html`]);
        if (eq) console.error('clase_borrar: no se pudo quitar el archivo', eq.message);
        return json(req, { ok: true });
      }

      // ---------------------------------------------------------- elegir qué estudiantes la presentan
      case 'habilitados': {
        if (!esUuid(cuerpo.evaluacion_id)) throw new ErrorHttp(400, 'Falta la evaluación');
        const { data, error } = await admin.rpc('listar_habilitados', { p_universidad: universidadId, p_evaluacion: cuerpo.evaluacion_id });
        if (error) {
          if (error.message?.includes('no_disponible')) throw new ErrorHttp(404, 'Evaluación no encontrada');
          traducir(error);
        }
        return json(req, data);
      }

      case 'fijar_habilitados': {
        if (!esUuid(cuerpo.evaluacion_id)) throw new ErrorHttp(400, 'Falta la evaluación');
        if (typeof cuerpo.solo_elegidos !== 'boolean') throw new ErrorHttp(400, ERRORES.datos_invalidos[1]);
        const membresias = cuerpo.membresias ?? [];
        if (!Array.isArray(membresias) || membresias.length > 2000 || !membresias.every((m: unknown) => esUuid(m))) {
          throw new ErrorHttp(400, ERRORES.datos_invalidos[1]);
        }
        const { data, error } = await admin.rpc('fijar_habilitados', {
          p_universidad: universidadId, p_evaluacion: cuerpo.evaluacion_id, p_solo: cuerpo.solo_elegidos,
          p_membresias: membresias, p_actor: docenteId,
        });
        if (error) {
          if (error.message?.includes('no_disponible')) throw new ErrorHttp(404, 'Evaluación no encontrada');
          traducir(error);
        }
        return json(req, data);
      }

      default:
        throw new ErrorHttp(400, 'Acción desconocida');
    }
  } catch (e) {
    return responderError(req, e);
  }
});
