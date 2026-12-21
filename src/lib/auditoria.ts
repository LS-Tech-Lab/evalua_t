/** Pantalla de auditoría: etiquetas en español y resumen seguro del detalle de cada registro. */

export type FilaAuditoria = {
  id: number | string; universidad_id: string; creado_en: string;
  actor_tipo: string | null; actor_id: string | null; accion: string;
  entidad: string | null; entidad_id: string | null; detalle: unknown;
};

const ETIQUETAS: Record<string, string> = {
  ingreso_estudiante: 'Ingreso de estudiante', ingreso_fallido: 'Ingreso fallido',
  alta_estudiante: 'Estudiante creado', renombrar_estudiante: 'Estudiante renombrado',
  generar_codigo: 'Código generado', regenerar_codigo: 'Código regenerado',
  cambiar_clave_estudiante: 'Clave de estudiante cambiada', restablecer_clave_temporal: 'Clave temporal restablecida',
  borrar_estudiante_total: 'Estudiante borrado definitivamente', matricular: 'Matrícula',
  insert_curso: 'Unidad curricular creada', update_curso: 'Unidad curricular editada', delete_curso: 'Unidad curricular eliminada',
  borrar_curso_total: 'Unidad curricular borrada definitivamente',
  insert_evaluacion: 'Evaluación creada', update_evaluacion: 'Evaluación editada', delete_evaluacion: 'Evaluación eliminada',
  publicar_evaluacion: 'Evaluación publicada', despublicar_evaluacion: 'Evaluación despublicada',
  cerrar_evaluacion: 'Evaluación cerrada', archivar_evaluacion: 'Evaluación archivada', borrar_evaluacion: 'Evaluación borrada',
  cerrar_ahora: 'Evaluación cerrada ahora', clonar_evaluacion: 'Examen clonado', mover_evaluacion_de_curso: 'Evaluación movida de unidad',
  insert_evaluacion_pregunta: 'Pregunta añadida a evaluación', delete_evaluacion_pregunta: 'Pregunta quitada de evaluación',
  iniciar_intento: 'Intento iniciado', enviar_intento: 'Intento enviado', anular_intento: 'Intento anulado',
  fijar_habilitados: 'Habilitados fijados', calificar_entrega: 'Entrega calificada', anular_calificacion: 'Calificación anulada',
  entregar_archivo: 'Archivo entregado', quitar_archivo_entrega: 'Archivo quitado', descargar_entrega: 'Entrega descargada',
  publicar_notas: 'Notas publicadas', ocultar_notas: 'Notas ocultadas',
  exportar_reporte: 'Reporte exportado', exportar_ficha_estudiante: 'Ficha de estudiante exportada', sellar_reporte: 'Reporte sellado', sello_historico_eval3: 'Sello histórico (eval3)',
  insert_clase: 'Clase creada', update_clase: 'Clase editada', delete_clase: 'Clase eliminada',
  crear_clase: 'Clase subida', borrar_clase: 'Clase borrada',
  ia_generar_inicio: 'IA: generación iniciada', ia_generar_fin: 'IA: generación terminada',
  ia_generar_error: 'IA: error al generar', ia_descartar: 'IA: borrador descartado',
  depurar_ips_ingreso: 'IPs de ingreso depuradas', anonimizar_ips: 'IPs anonimizadas',
};

/** Acciones tan numerosas que tapan lo importante; se ocultan por defecto. */
const RUIDO = new Set(['insert_evaluacion_pregunta', 'delete_evaluacion_pregunta']);
export const ocultaPorDefecto = (accion: string) => RUIDO.has(accion);

export const textoAccion = (accion: string): string =>
  ETIQUETAS[accion] ?? accion.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export const ETIQUETA_ACTOR: Record<string, string> = { docente: 'Docente', estudiante: 'Estudiante', sistema: 'Sistema' };
export const textoActor = (t: string | null) => (t ? ETIQUETA_ACTOR[t] ?? t : '—');

/** Claves que nunca se muestran: pueden revelar respuestas correctas o contenido de preguntas. */
const SENSIBLES = new Set(['clave', 'calculo', 'opciones', 'respuestas_aceptadas', 'enunciado', 'respuesta', 'respuestas', 'cedula', 'clave_temporal', 'codigo']);

function plano(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '…';
}

/** Resumen corto "clave: valor · …" sin datos sensibles ni valores anidados. */
export function resumenDetalle(detalle: unknown, max = 140): string {
  let d: unknown = detalle;
  if (typeof d === 'string') {
    const txt: string = d;
    try { d = JSON.parse(txt); } catch { return txt.length > max ? txt.slice(0, max - 1) + '…' : txt; }
  }
  if (d == null || typeof d !== 'object' || Array.isArray(d)) return '';
  const partes: string[] = [];
  for (const [k, v] of Object.entries(d as Record<string, unknown>)) {
    if (SENSIBLES.has(k.toLowerCase())) continue;
    const t = plano(v);
    if (t === '') continue;
    partes.push(`${k}: ${t}`);
  }
  const s = partes.join(' · ');
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

/** Inicio y fin (ISO) de un día en hora de Caracas (UTC-4, sin horario de verano). */
export function limitesDia(ymd: string, fin: boolean): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const base = new Date(`${ymd}T04:00:00.000Z`);
  if (Number.isNaN(base.getTime())) return null;
  if (fin) base.setUTCDate(base.getUTCDate() + 1);
  return base.toISOString();
}

export const ENCABEZADOS_CSV_AUDITORIA = ['Fecha (Caracas)', 'Quién', 'Acción', 'Entidad', 'Resumen'];

export function filasCsvAuditoria(filas: FilaAuditoria[]): string[][] {
  return filas.map((f) => [
    new Date(f.creado_en).toLocaleString('es-VE', { timeZone: 'America/Caracas' }),
    textoActor(f.actor_tipo), textoAccion(f.accion), f.entidad ?? '', resumenDetalle(f.detalle, 300),
  ]);
}

/** Acciones conocidas, ordenadas por etiqueta, para el filtro. */
export const ACCIONES_CONOCIDAS: { valor: string; texto: string }[] =
  Object.keys(ETIQUETAS).map((valor) => ({ valor, texto: ETIQUETAS[valor] })).sort((a, b) => a.texto.localeCompare(b.texto, 'es'));
