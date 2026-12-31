import { supabase } from './supabase';
import type {
  Aviso, DatosIntento, DetalleResultado, EstadoSalida, EstudianteFila, EventoIntento, FilaPanel, EvaluacionEstudiante, FilaReporte, ResultadoEstudiante, ResultadoVerificacion, SelloReporte, ResultadoFila, ResultadoIntento, TallerEstudiante, ValorRespuesta, ClaseEstudiante, PaseClase, Habilitados, PracticaOpciones, PracticaSesion, PracticaRespuesta, PracticaResumen, RubricaEstudiante, TipoGeneracionIA, ResultadoGeneracionIA, ClaseVivoEstudiante, SugerenciaNota,
} from './tipos';

// ------------------------------------------------------------------ docente

async function mensajeDe(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response })?.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const j = await ctx.json();
      if (j?.error) return String(j.error);
    } catch { /* cae al mensaje genérico */ }
  }
  return 'No se pudo completar la acción. Intenta de nuevo.';
}

async function admin<T>(cuerpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('admin-estudiantes', { body: cuerpo });
  if (error) throw new Error(await mensajeDe(error));
  return data as T;
}

/** Cuántas filas se envían por petición (el hash de cada código es costoso en el servidor). */
export const TANDA = 10;

export const adminApi = {
  listar: (universidad_id: string, curso_id?: string) =>
    admin<{ estudiantes: EstudianteFila[] }>({ accion: 'listar', universidad_id, curso_id }).then((r) => r.estudiantes),

  crear: (universidad_id: string, curso_id: string, f: { nombre: string; cedula: string; codigo?: string }, clave_cedula = false) =>
    admin<{ filas: ResultadoFila[] }>({ accion: 'crear', universidad_id, curso_id, ...f, clave_cedula }).then((r) => r.filas[0]),

  importar: (universidad_id: string, curso_id: string, filas: { nombre: string; cedula: string; codigo?: string }[], confirmar: boolean, clave_cedula = false) =>
    admin<{ filas: ResultadoFila[] }>({ accion: 'importar', universidad_id, curso_id, filas, confirmar, clave_cedula }).then((r) => r.filas),

  regenerar: (universidad_id: string, membresia_id: string, codigo?: string, clave_cedula = false) =>
    admin<{ codigo: string }>({ accion: 'regenerar_codigo', universidad_id, membresia_id, codigo, clave_cedula }).then((r) => r.codigo),

  revocar: (universidad_id: string, membresia_id: string) =>
    admin<{ ok: true }>({ accion: 'revocar_codigo', universidad_id, membresia_id }),

  renombrar: (universidad_id: string, membresia_id: string, nombre: string) =>
    admin<{ ok: true; nombre: string }>({ accion: 'renombrar', universidad_id, membresia_id, nombre }).then((r) => r.nombre),

  desbloquear: (universidad_id: string, membresia_id: string) =>
    admin<{ ok: true }>({ accion: 'desbloquear', universidad_id, membresia_id }),

  /** Lo quita de UNA unidad curricular (no borra nada; se puede volver a matricular). */
  retirarDeCurso: (universidad_id: string, curso_id: string, membresia_id: string) =>
    admin<{ ok: true }>({ accion: 'retirar_de_curso', universidad_id, curso_id, membresia_id }),

  /** Ficha de un estudiante (JSON). La cédula viene enmascarada y no incluye códigos ni respuestas. */
  exportarFicha: (universidad_id: string, membresia_id: string) =>
    admin<{ ficha: Record<string, unknown> }>({ accion: 'exportar_ficha', universidad_id, membresia_id }).then((r) => r.ficha),

  /** Sin `confirmar` solo cuenta lo que se borraría; con `confirmar` (el nombre) borra de verdad. */
  borrarTotal: (universidad_id: string, membresia_id: string, confirmar?: string, forzar = false) =>
    admin<ResumenBorrado>({ accion: 'borrar_total', universidad_id, membresia_id, ejecutar: confirmar !== undefined, confirmar, forzar }),
};

export type ResumenBorrado = {
  nombre?: string; codigo?: string;
  evaluaciones?: number; preguntas_banco?: number; matriculas?: number; intentos?: number; entregas?: number;
  clases?: number; practicas?: number; reportes_sellados: number; notas_publicadas: number;
  bloqueos: ('con_sello' | 'notas_publicadas')[]; forzable?: boolean; borrado?: boolean;
};

// --------------------------------------------------------------- estudiante

export type PerfilEstudiante = {
  nombre: string;
  universidad: string;
  cursos: { id: string; nombre: string; codigo: string; periodo: string }[];
};

export class ErrorApi extends Error {
  constructor(public estado: number, mensaje: string, public codigo?: string) {
    super(mensaje);
  }
}

/** Entró con la clave temporal: el servidor no le entrega nada hasta que cree la suya. */
function pedirCambioDeClave(datos: { codigo?: string } | null | undefined) {
  if (datos?.codigo === 'cambiar_clave' && window.location.pathname !== '/cambiar-clave') window.location.assign('/cambiar-clave');
}

async function estudiante<T>(ruta: string, cuerpo?: unknown): Promise<T> {
  const r = await fetch(`/api/estudiante/${ruta}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'plataforma' },
    body: JSON.stringify(cuerpo ?? {}),
  });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) {
    pedirCambioDeClave(datos);
    throw new ErrorApi(r.status, datos?.error ?? 'No se pudo completar la acción.', datos?.codigo);
  }
  return datos as T;
}

export const estudianteApi = {
  ingresar: (cedula: string, codigo: string) => estudiante<{ ok: true; debe_cambiar_clave: boolean }>('login', { cedula, codigo }),
  perfil: () => estudiante<PerfilEstudiante | { debe_cambiar_clave: true }>('me'),
  cambiarClave: (clave: string) => estudiante<{ ok: true }>('cambiar-clave', { clave }),
  salir: () => estudiante<{ ok: true }>('logout'),
};

// ------------------------------------------------------------ exámenes (estudiante)

async function examen<T>(ruta: string, cuerpo?: unknown, keepalive = false): Promise<T> {
  const r = await fetch(`/api/examen/${ruta}`, {
    method: 'POST',
    keepalive,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'plataforma' },
    body: JSON.stringify(cuerpo ?? {}),
  });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) {
    pedirCambioDeClave(datos);
    const err = new ErrorApi(r.status, datos?.error ?? 'No se pudo completar la acción.', datos?.codigo);
    (err as ErrorApi & { tiempoAgotado?: boolean }).tiempoAgotado = Boolean(datos?.tiempo_agotado);
    throw err;
  }
  return datos as T;
}

export type Respuestas = { pregunta: string; valor: ValorRespuesta }[];

export const examenApi = {
  listar: () => examen<{ evaluaciones: EvaluacionEstudiante[] }>('listar').then((r) => r.evaluaciones),
  iniciar: (evaluacion_id: string) => examen<{ intento_id: string }>('iniciar', { evaluacion_id }).then((r) => r.intento_id),
  intento: (intento_id: string) => examen<DatosIntento>('intento', { intento_id }),
  guardar: (intento_id: string, respuestas: Respuestas) =>
    examen<{ ok: true; vence_en: string; ahora: string }>('guardar', { intento_id, respuestas }),
  enviar: (intento_id: string, respuestas: Respuestas) => examen<{ ok: true }>('enviar', { intento_id, respuestas }),
  resultado: (intento_id: string) => examen<ResultadoIntento>('resultado-intento', { intento_id }),
  /** Avisa que el estudiante salió de la página (keepalive: llega aunque la pestaña se oculte). */
  salida: (intento_id: string) => examen<EstadoSalida>('salida', { intento_id }, true),
  justificar: (intento_id: string, texto: string) => examen<{ ok: true }>('justificar', { intento_id, texto }),
  /** ¿Este examen bloquea copiar/pegar? (consulta aparte; si falla, no se bloquea nada). */
  integridad: (intento_id: string) => examen<{ bloquear_copia_pega: boolean }>('integridad', { intento_id }),
  /** Anota un intento de copiar, pegar o cortar. */
  evento: (intento_id: string, tipo: 'copia' | 'pegado' | 'corte') => examen<{ estado: string }>('evento', { intento_id, tipo }, true),
};

export const talleresApi = {
  listar: () => examen<{ talleres: TallerEstudiante[] }>('talleres').then((r) => r.talleres),
  resultados: () => examen<{ resultados: ResultadoEstudiante[] }>('resultados').then((r) => r.resultados),
  detalle: (evaluacion_id: string) => examen<DetalleResultado>('detalle', { evaluacion_id }),
  avisos: () => examen<{ avisos: Aviso[] }>('avisos').then((r) => r.avisos),
  marcarAvisos: () => examen<{ ok: true }>('avisos-leidos'),
  /** Rúbrica del taller (null si no tiene). */
  rubrica: (evaluacion_id: string) => examen<{ rubrica: RubricaEstudiante | null }>('rubrica', { evaluacion_id }).then((r) => r.rubrica),
  quitarArchivo: (archivo_id: string) => examen<{ ok: true }>('archivo-quitar', { archivo_id }),

  /** Reserva el lugar, sube directo al almacenamiento y confirma. Si algo falla, no queda nada a medias. */
  async subirArchivo(evaluacion_id: string, archivo: File): Promise<void> {
    const { archivo_id, url } = await examen<{ archivo_id: string; url: string }>('archivo-preparar', {
      evaluacion_id, nombre: archivo.name, tam_bytes: archivo.size,
    });
    const limpiar = () => examen('archivo-quitar', { archivo_id }).catch(() => undefined);
    let r: Response;
    try {
      r = await fetch(url, { method: 'PUT', headers: { 'Content-Type': archivo.type || 'application/octet-stream' }, body: archivo });
    } catch {
      await limpiar();
      throw new Error('No se pudo subir el archivo. Revisa tu conexión e intenta de nuevo.');
    }
    if (!r.ok) { await limpiar(); throw new Error('No se pudo subir el archivo. Intenta de nuevo.'); }
    try {
      await examen<{ ok: true }>('archivo-confirmar', { archivo_id });
    } catch (e) {
      await limpiar();
      throw e;
    }
  },
};

// -------------------------------------------------- clases interactivas (estudiante)

export const clasesApi = {
  listar: (curso_id: string) => examen<{ clases: ClaseEstudiante[] }>('clases', { curso_id }).then((r) => r.clases),
  pase: (clase_id: string) => examen<PaseClase>('clase-pase', { clase_id }),
  /** keepalive: llega aunque la pestaña se cierre o se oculte. */
  avance: (clase_id: string, diapositiva: number, keepalive = false) =>
    examen<{ ok: true }>('clase-avance', { clase_id, diapositiva }, keepalive),
};

// -------------------------------------------------- modo práctica (estudiante)

export const practicaApi = {
  /** Qué se puede practicar en el curso. Falla (404) si el docente cerró la práctica. */
  opciones: (curso_id: string) => examen<PracticaOpciones>('practica-opciones', { curso_id }),
  iniciar: (curso_id: string, o: { tema?: string; dificultad?: string; cantidad: number; repasar_de?: string }) =>
    examen<{ sesion_id: string }>('practica-iniciar', { curso_id, ...o }).then((r) => r.sesion_id),
  ver: (sesion_id: string) => examen<PracticaSesion>('practica-ver', { sesion_id }),
  responder: (sesion_id: string, pregunta_id: string, valor: { opcion?: string; texto?: string }) =>
    examen<PracticaRespuesta>('practica-responder', { sesion_id, pregunta_id, valor }),
  resumen: (sesion_id: string) => examen<PracticaResumen>('practica-resumen', { sesion_id }),
};

export const clasesVivoApi = {
  listar: (curso_id: string) => examen<ClaseVivoEstudiante[]>('clases-vivo', { curso_id }),
};

// -------------------------------------------------- talleres y reportes (docente)

async function adminEval<T>(cuerpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('admin-evaluaciones', { body: cuerpo });
  if (error) throw new Error(await mensajeDe(error));
  return data as T;
}

export const adminEvalApi = {
  urlArchivo: (universidad_id: string, archivo_id: string) =>
    adminEval<{ url: string }>({ accion: 'descargar_archivo', universidad_id, archivo_id }).then((r) => r.url),
  reporte: (universidad_id: string, evaluacion_id: string) =>
    adminEval<{ filas: FilaReporte[] }>({ accion: 'reporte', universidad_id, evaluacion_id }).then((r) => r.filas),
  sellarReporte: (universidad_id: string, evaluacion_id: string) =>
    adminEval<SelloReporte>({ accion: 'sellar_reporte', universidad_id, evaluacion_id }),
  /** Copia un examen como borrador (sin fechas ni notas) y devuelve el id de la copia. */
  clonarEvaluacion: (universidad_id: string, evaluacion_id: string) =>
    adminEval<{ id: string }>({ accion: 'clonar_evaluacion', universidad_id, evaluacion_id }).then((r) => r.id),
  borrarEvaluacion: (universidad_id: string, evaluacion_id: string) =>
    adminEval<{ resultado: 'borrada' | 'archivada' }>({ accion: 'borrar_evaluacion', universidad_id, evaluacion_id }).then((r) => r.resultado),
  /** Sin `confirmar` solo cuenta lo que se borraría; con `confirmar` (el código de la unidad) borra de verdad. */
  borrarCursoTotal: (universidad_id: string, curso_id: string, confirmar?: string, forzar = false) =>
    adminEval<ResumenBorrado>({ accion: 'borrar_curso_total', universidad_id, curso_id, ejecutar: confirmar !== undefined, confirmar, forzar }),
  panel: (universidad_id: string, evaluacion_id: string) =>
    adminEval<{ filas: FilaPanel[]; ahora: string }>({ accion: 'panel', universidad_id, evaluacion_id }),
  eventos: (universidad_id: string, intento_id: string) =>
    adminEval<{ eventos: EventoIntento[] }>({ accion: 'eventos', universidad_id, intento_id }).then((r) => r.eventos),
  desbloquear: (universidad_id: string, intento_id: string) =>
    adminEval<{ ok: true }>({ accion: 'desbloquear_intento', universidad_id, intento_id }),
  anular: (universidad_id: string, intento_id: string, motivo: string) =>
    adminEval<{ ok: true }>({ accion: 'anular_intento', universidad_id, intento_id, motivo }),
  abrirAhora: (universidad_id: string, evaluacion_id: string) =>
    adminEval<{ ok: true }>({ accion: 'abrir_ahora', universidad_id, evaluacion_id }),
  cerrarAhora: (universidad_id: string, evaluacion_id: string) =>
    adminEval<{ ok: true; enviados: number }>({ accion: 'cerrar_ahora', universidad_id, evaluacion_id }),
  clasePase: (universidad_id: string, clase_id: string) =>
    adminEval<PaseClase>({ accion: 'clase_pase', universidad_id, clase_id }),
  /** Borra la clase, el avance de los estudiantes en ella y su archivo (si estaba en el espacio privado). */
  borrarClase: (universidad_id: string, clase_id: string) =>
    adminEval<{ ok: true }>({ accion: 'clase_borrar', universidad_id, clase_id }),
  /** Sube el HTML de una clase a un espacio privado y la registra (oculta) en la unidad curricular. */
  async agregarClase(f: { universidad_id: string; curso_id: string; html: string; titulo: string; resumen: string; total_diapositivas: number }) {
    const sub = await adminEval<{ archivo: string; ruta: string; token: string }>({
      accion: 'clase_subida', universidad_id: f.universidad_id, curso_id: f.curso_id, titulo: f.titulo,
    });
    const blob = new Blob([f.html], { type: 'text/html' });
    const { error } = await supabase.storage.from('clases').uploadToSignedUrl(sub.ruta, sub.token, blob, { contentType: 'text/html' });
    if (error) throw new Error('No se pudo subir el archivo. Revisa que pese menos de 5 MB e inténtalo de nuevo.');
    return adminEval<{ id: string }>({
      accion: 'clase_registrar', universidad_id: f.universidad_id, curso_id: f.curso_id, archivo: sub.archivo,
      titulo: f.titulo, resumen: f.resumen, total_diapositivas: f.total_diapositivas,
    });
  },
  /** Cambia el HTML de una clase ya creada (y, si quieres, su título, resumen y número de diapositivas). Conserva su lugar, si está publicada u oculta y el avance de los estudiantes. */
  async reemplazarClase(f: { universidad_id: string; clase_id: string; curso_id: string; html: string; titulo: string; resumen: string; total_diapositivas: number }) {
    const sub = await adminEval<{ archivo: string; ruta: string; token: string }>({
      accion: 'clase_subida', universidad_id: f.universidad_id, curso_id: f.curso_id, titulo: f.titulo,
    });
    const blob = new Blob([f.html], { type: 'text/html' });
    const { error } = await supabase.storage.from('clases').uploadToSignedUrl(sub.ruta, sub.token, blob, { contentType: 'text/html' });
    if (error) throw new Error('No se pudo subir el archivo. Revisa que pese menos de 5 MB e inténtalo de nuevo.');
    return adminEval<{ ok: true }>({
      accion: 'clase_reemplazar', universidad_id: f.universidad_id, clase_id: f.clase_id, archivo: sub.archivo,
      titulo: f.titulo, resumen: f.resumen, total_diapositivas: f.total_diapositivas,
    });
  },
  habilitados: (universidad_id: string, evaluacion_id: string) =>
    adminEval<Habilitados>({ accion: 'habilitados', universidad_id, evaluacion_id }),
  fijarHabilitados: (universidad_id: string, evaluacion_id: string, solo_elegidos: boolean, membresias: string[]) =>
    adminEval<{ solo_elegidos: boolean; habilitados: number; avisados: number }>({
      accion: 'fijar_habilitados', universidad_id, evaluacion_id, solo_elegidos, membresias,
    }),
};

// -------------------------------------------------- preguntas con IA (docente)

async function ia<T>(cuerpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('ia-preguntas', { body: cuerpo });
  if (error) throw new Error(await mensajeDe(error));
  return data as T;
}

export const iaNotaApi = {
  /** Pide a la IA una nota propuesta. No guarda ninguna calificación. */
  async sugerir(universidad_id: string, respuesta_id: string): Promise<SugerenciaNota> {
    const { data, error } = await supabase.functions.invoke('ia-calificar', { body: { universidad_id, respuesta_id } });
    if (error) throw new Error(await mensajeDe(error));
    return (data as { sugerencia: SugerenciaNota }).sugerencia;
  },
};

export const iaApi = {
  /** Sube el PDF a un espacio privado y temporal, y lo manda a generar. El servidor borra el PDF al terminar. */
  async generar(f: { universidad_id: string; curso_id: string; archivo: File; tipo: TipoGeneracionIA; cantidad: number; tema: string }) {
    const sub = await ia<{ ruta: string; token: string }>({ accion: 'subir', universidad_id: f.universidad_id, curso_id: f.curso_id });
    const { error } = await supabase.storage.from('fuentes_ia').uploadToSignedUrl(sub.ruta, sub.token, f.archivo, { contentType: 'application/pdf' });
    if (error) throw new Error('No se pudo subir el PDF. Revisa que pese menos de 10 MB.');
    return ia<ResultadoGeneracionIA>({
      accion: 'generar', universidad_id: f.universidad_id, curso_id: f.curso_id, ruta: sub.ruta,
      archivo_nombre: f.archivo.name, tipo: f.tipo, cantidad: f.cantidad, tema: f.tema.trim() || null,
    });
  },
};

// ------------------------------------------------------------ verificación pública (sin sesión)

export const verificarApi = {
  consultar: async (codigo: string, huella?: string): Promise<ResultadoVerificacion> => {
    const r = await fetch('/api/verificar/consultar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'plataforma' },
      body: JSON.stringify({ codigo, huella }),
    });
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) throw new ErrorApi(r.status, datos?.error ?? 'No se pudo consultar. Intenta de nuevo.');
    return datos as ResultadoVerificacion;
  },
};
