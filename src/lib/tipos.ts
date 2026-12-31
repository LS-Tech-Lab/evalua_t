export type Universidad = { id: string; nombre: string; sigla: string };

/** `practica_abierta`: si es falso, ningún estudiante del curso puede usar el Modo Práctica. */
export type Curso = { id: string; universidad_id: string; nombre: string; codigo: string; periodo: string; estado: string; practica_abierta: boolean };

export type CursoResumen = { id: string; codigo: string; nombre: string };

export type EstudianteFila = {
  membresia_id: string;
  nombre: string;
  estado: 'activa' | 'suspendida' | 'retirada';
  cedula: string; // ya enmascarada por el servidor
  bloqueado_hasta: string | null;
  codigo_estado: 'activo' | 'revocado' | 'reemplazado' | 'ninguno';
  ultimo_uso: string | null;
  cursos: CursoResumen[];
};

export type ResultadoFila = {
  fila: number;
  nombre?: string;
  cedula?: string;
  estado: 'nuevo' | 'existente' | 'creado' | 'error';
  mensaje?: string;
  codigo?: string;
};

// ------------------------------------------------------------------ hito 2

export type TipoPregunta = 'opcion_multiple' | 'verdadero_falso' | 'respuesta_corta' | 'ensayo' | 'numerica' | 'calculada_opcion';
export type Dificultad = 'facil' | 'media' | 'dificil';

/** `feedback`: explicación opcional (hasta 500 caracteres) de por qué la opción es correcta o incorrecta. */
export type Opcion = { id: string; texto: string; correcta: boolean; feedback?: string };

/** Contenido de una pregunta (banco o examen): lo que edita el docente. */
export type ContenidoPregunta = {
  tipo: TipoPregunta;
  enunciado: string;
  puntaje: number;
  opciones: Opcion[];
  respuestas_aceptadas: string[];
};

export type Pregunta = ContenidoPregunta & {
  id: string;
  universidad_id: string;
  curso_id: string;
  tema: string | null;
  dificultad: Dificultad | null;
  /** Si es verdadero, los estudiantes pueden practicar con ella (Modo Práctica). Por defecto, falso. */
  para_practica: boolean;
};

export type Evaluacion = {
  id: string;
  universidad_id: string;
  curso_id: string;
  tipo: 'examen' | 'taller';
  titulo: string;
  instrucciones: string;
  estado: 'borrador' | 'publicada' | 'cerrada';
  abre_en: string | null;
  cierra_en: string | null;
  nota_maxima: number;
  tiempo_limite_min: number | null;
  intentos: number;
  aleatorio_preguntas: boolean;
  aleatorio_opciones: boolean;
  bloquear_copia_pega?: boolean;
  max_archivos: number;
  tam_max_mb: number;
  mostrar_detalle: boolean;
  notas_publicadas: boolean;
  borrada_en?: string | null;
  /** Ver la nota apenas se entrega (sin esperar a «Publicar notas»). */
  nota_al_entregar: boolean;
  /** Cuándo el estudiante ve las respuestas correctas de sus errores. */
  mostrar_correctas: 'nunca' | 'al_entregar' | 'al_cerrar';
  /** Si es verdadero, solo la presentan los estudiantes activados (si no, todo el curso). */
  solo_elegidos: boolean;
  /** Si no es nulo, el examen es una plantilla con datos propios por estudiante. */
  plantilla: {
    caso?: string; variables?: Record<string, unknown>; grupos?: Record<string, { toma: number }>;
    calculadora?: boolean;
    secciones?: { id: string; titulo: string; instrucciones?: string; ejemplo?: string }[];
    justificacion?: { titulo?: string; texto: string; requiere?: string[] };
  } | null;
};

export type EvaluacionPregunta = ContenidoPregunta & {
  id: string;
  evaluacion_id: string;
  orden: number;
  pregunta_origen_id: string | null;
  grupo?: string | null;
};

export type IntentoDocente = {
  id: string;
  evaluacion_id: string;
  membresia_id: string;
  numero: number;
  iniciado_en: string;
  enviado_en: string | null;
  estado: 'en_curso' | 'enviado';
  puntos_obtenidos: number;
  puntos_posibles: number;
  pendientes: number;
  nota: number | null;
  /** Preguntas sorteadas y números propios de este estudiante (exámenes con plantilla). */
  variables?: { vars?: Record<string, number>; preguntas?: string[] } | null;
};

export type RespuestaDocente = {
  id: string;
  intento_id: string;
  evaluacion_pregunta_id: string;
  valor: { opcion?: string; texto?: string };
  es_correcta: boolean | null;
  puntaje: number | null;
  comentario: string | null;
  calificado_en: string | null;
};

export type SugerenciaNota = {
  puntaje: number;
  criterios: { criterio: string; puntos: number; maximo: number; razon: string }[];
  comentario: string;
  alerta: string | null;
};

// Lado del estudiante (sin marcas de correcta)
export type EvaluacionEstudiante = {
  evaluacion_id: string;
  curso_codigo: string;
  curso_nombre: string;
  titulo: string;
  abre_en: string;
  cierra_en: string;
  tiempo_limite_min: number | null;
  intentos: number;
  intentos_usados: number;
  intento_en_curso: string | null;
  intento_vence: string | null;
  ventana: 'proxima' | 'abierta' | 'cerrada';
  ahora: string;
};

export type PreguntaEstudiante = {
  id: string;
  tipo: TipoPregunta;
  enunciado: string;
  puntaje: number;
  clave: string | null;
  seccion: string | null;
  dificultad: Dificultad | null;
  pide_justificacion: boolean;
  opciones: { id: string; texto: string }[];
};

export type SeccionIntento = { id: string; titulo: string; instrucciones: string; ejemplo: string };

export type ValorRespuesta = { opcion?: string; texto?: string; justificacion?: string };

export type ResultadoIntento = {
  titulo: string;
  enviado_en: string | null;
  codigo_verificacion: string | null;
  nota_visible: boolean;
  correctas_visibles: boolean;
  /** Si las correctas se muestran al cierre y aún no cerró: cuándo. */
  correctas_desde: string | null;
  pendientes: number;
  nota: number | null;
  nota_maxima: number;
  puntos_obtenidos: number | null;
  puntos_posibles: number;
  partes: { seccion: string; titulo: string; obtenidos: number; posibles: number }[];
  errores: { enunciado: string; tipo: TipoPregunta; tu_respuesta: string | null; correcta: string | null; feedback_tu_respuesta?: string | null; feedback_correcta?: string | null; puntaje_max: number }[];
};

export type DatosIntento = {
  intento_id: string;
  estado: 'en_curso' | 'enviado';
  titulo: string;
  instrucciones: string;
  caso: string | null;
  calculadora: boolean;
  justificacion: { titulo: string; texto: string; requiere: string[] } | null;
  secciones: SeccionIntento[];
  vence_en: string;
  ahora: string;
  semilla: number;
  aleatorio_preguntas: boolean;
  aleatorio_opciones: boolean;
  preguntas: PreguntaEstudiante[];
  respuestas: Record<string, ValorRespuesta>;
  bloqueo: Bloqueo;
};

/** Salidas de la página y bloqueo del intento (lo decide el servidor). */
export type Bloqueo = { salidas: number; maximo_salidas: number; bloqueado: boolean; pendiente_justificacion: boolean };

export type EstadoSalida = { estado: 'justificar' | 'bloqueado' | 'ignorada'; salidas: number };

/** Un matriculado del curso con su casilla en «Solo estudiantes elegidos». */
export type EstudianteHabilitado = {
  membresia_id: string;
  nombre: string;
  habilitado: boolean;
  /** Ya empezó o entregó: conserva su intento y su nota aunque se le desactive. */
  con_actividad: boolean;
};

export type Habilitados = { solo_elegidos: boolean; estudiantes: EstudianteHabilitado[] };

/** Fila del panel en vivo del docente. */
export type FilaPanel = {
  membresia_id: string; nombre: string; estado: 'sin_iniciar' | 'en_curso' | 'justificando' | 'bloqueado' | 'enviado';
  intento_id: string | null; numero: number | null; salidas: number; bloqueado: boolean; pendiente_justificacion: boolean;
  respondidas: number; total: number; iniciado_en: string | null; vence_en: string | null; enviado_en: string | null;
  nota: number | null; ultima_actividad: string | null; anulados: number;
};
export type EventoIntento = { tipo: 'salida' | 'justificacion' | 'bloqueo' | 'desbloqueo' | 'anulacion'; detalle: Record<string, unknown>; creado_en: string };

// ------------------------------------------------------------------ hito 3
export type ArchivoEntrega = { id: string; nombre: string; tam_bytes: number; subido_en: string | null };

export type TallerEstudiante = {
  evaluacion_id: string;
  curso_codigo: string;
  curso_nombre: string;
  titulo: string;
  instrucciones: string;
  abre_en: string;
  cierra_en: string;
  max_archivos: number;
  tam_max_mb: number;
  ventana: 'proxima' | 'abierta' | 'cerrada';
  ahora: string;
  calificada: boolean;
  archivos: ArchivoEntrega[];
};

export type ResultadoEstudiante = {
  evaluacion_id: string;
  tipo: 'examen' | 'taller';
  titulo: string;
  curso_codigo: string;
  nota: number | null;
  nota_maxima: number;
  presentado: boolean;
  comentario: string | null;
  mostrar_detalle: boolean;
};

export type DetalleResultado = {
  titulo: string;
  nota: number | null;
  nota_maxima: number;
  preguntas: { enunciado: string; tipo: TipoPregunta; puntaje_max: number; puntaje: number | null; respuesta: string | null; comentario: string | null; correcta?: string | null; feedback_tu_respuesta?: string | null; feedback_correcta?: string | null }[];
};

export type Aviso = {
  id: string;
  tipo: 'evaluacion_nueva' | 'notas_publicadas' | 'entrega_calificada' | 'entrega_reabierta';
  titulo: string;
  cuerpo: string | null;
  evaluacion_id: string | null;
  creada_en: string;
  leida: boolean;
};

export type EntregaFila = {
  membresia_id: string;
  nombre: string;
  entrega_id: string | null;
  nota: number | null;
  comentario: string | null;
  actualizada_en: string | null;
  archivos: ArchivoEntrega[];
  /** Plazo propio de este estudiante, si el docente le reabrió la entrega. */
  reabierta_hasta: string | null;
};

export type FilaReporte = {
  membresia_id: string;
  nombre: string;
  cedula: string;
  estado: string;
  intentos: number;
  nota: number | null;
  nota_maxima: number;
  ultima_actividad: string | null;
};

export type EstadisticaPregunta = {
  orden: number;
  enunciado: string;
  tipo: TipoPregunta;
  puntaje: number;
  respondieron: number;
  correctas: number;
  promedio: number | null;
  pct_correcto: number | null;
};

export type SelloReporte = {
  codigo: string;
  huella: string;
  generado_en: string;
  filas: FilaReporte[];
};

export type ResultadoVerificacion =
  | { valido: false }
  | {
      valido: true; tipo: 'reporte'; codigo: string; origen?: 'plataforma' | 'eval3'; universidad: string; evaluacion: string; generado_en: string;
      estudiantes: number; promedio: number | null; coincide: boolean | null;
    }
  | {
      valido: true; tipo: 'intento'; codigo: string; universidad: string; evaluacion: string; estudiante: string; enviado_en: string;
      nota: number | null; nota_maxima: number | null;
    };

// ------------------------------------------------------------------ clases interactivas

/** Lo que ve el estudiante de una clase de su curso (el servidor ya filtró por matrícula y publicación). */
// ------------------------------------------------------------ Modo Práctica (estudiante)

export type PracticaOpciones = {
  total: number;
  temas: { tema: string; total: number }[];
  dificultades: Partial<Record<Dificultad, number>>;
};

/** Pregunta tal como la recibe el estudiante: sin marca de correcta ni explicaciones. */
export type PracticaPregunta = {
  id: string;
  tipo: 'opcion_multiple' | 'verdadero_falso' | 'respuesta_corta';
  enunciado: string;
  opciones: { id: string; texto: string }[];
};

/** Lo que se muestra DESPUÉS de responder una pregunta. */
export type PracticaCorreccion = {
  correcta: boolean;
  respuesta_correcta: string | null;
  feedback_tu_respuesta: string | null;
  feedback_correcta: string | null;
};

export type PracticaRespondida = PracticaCorreccion & { pregunta: string; valor: { opcion?: string; texto?: string } };

export type PracticaSesion = {
  sesion_id: string;
  curso_id: string;
  total: number;
  preguntas: PracticaPregunta[];
  respondidas: PracticaRespondida[];
};

export type PracticaRespuesta = PracticaCorreccion & { respondidas: number; total: number; terminada: boolean };

export type PracticaResumen = {
  total: number;
  respondidas: number;
  aciertos: number;
  fallos: number;
  por_tema: { tema: string | null; respondidas: number; aciertos: number }[];
};

// ---- Analítica del curso (migración 0025)
export type FilaTema = { tema: string; fuente: 'examen' | 'practica'; total: number; aciertos: number };
export type RazonRiesgo = 'promedio_bajo' | 'sin_presentar' | 'caida';
export type EstudianteRiesgo = {
  membresia_id: string; nombre: string; calificadas: number; promedio: number | null; faltantes: number;
  ultima: number | null; penultima: number | null; razones: RazonRiesgo[]; nivel: 'alto' | 'medio' | 'ninguno';
};
export type AnaliticaRiesgo = { evaluaciones: number; estudiantes: EstudianteRiesgo[] };

// ---- Rúbricas de talleres (migración 0024)
export type RubricaNivel = { id: string; nombre: string; descripcion: string | null; puntos: number };
export type RubricaCriterio = {
  id: string; orden: number; nombre: string; descripcion: string | null; puntos_max: number; niveles: RubricaNivel[];
};
export type RubricaPuntaje = { criterio_id: string; puntos: number; nivel_id: string | null; comentario: string | null };
/** Lo que ve el docente: estructura, si ya se usó para calificar y los puntajes de todas las entregas. */
export type RubricaDocente = {
  criterios: RubricaCriterio[];
  usada: boolean;
  puntajes: (RubricaPuntaje & { entrega_id: string })[];
};
/** Lo que ve el estudiante: los puntajes y la nota solo aparecen con las notas publicadas. */
export type RubricaEstudiante = {
  criterios: RubricaCriterio[];
  nota: number | null;
  nota_maxima: number;
  puntajes: RubricaPuntaje[] | null;
};

export type ClaseEstudiante = {
  id: string; titulo: string; resumen: string | null; color: string; total_diapositivas: number; orden: number;
  diapositiva: number; maxima: number; completada: boolean;
};

/** Pase firmado de corta duración para abrir una clase en /api/clase, y los datos para el marco. */
export type PaseClase = {
  pase: string;
  clase: { id: string; curso_id: string; titulo: string; color: string; total_diapositivas: number; diapositiva: number };
};

export type ClaseDocente = {
  id: string; universidad_id: string; curso_id: string; titulo: string; resumen: string | null; archivo: string;
  total_diapositivas: number; color: string; orden: number; publicada: boolean;
};

// ---- Preguntas con IA (migración 0026)
export type TipoGeneracionIA = 'opcion_multiple' | 'verdadero_falso' | 'respuesta_corta' | 'mixto';
export type PreguntaIA = {
  id: string; universidad_id: string; trabajo_id: string; curso_id: string;
  tipo: 'opcion_multiple' | 'verdadero_falso' | 'respuesta_corta';
  enunciado: string; puntaje: number; tema: string | null; dificultad: Dificultad | null;
  opciones: Opcion[]; respuestas_aceptadas: string[]; fuente: string | null;
  estado: 'pendiente' | 'aceptada' | 'descartada';
};
export type UsoIA = { gasto_usd: number; trabajos_24h: number };
export type ResultadoGeneracionIA = { trabajo_id: string; generadas: number; rechazadas: number; costo_usd: number };

// ---- Clases en vivo (migración 0027)
export type ClaseVivo = {
  id: string; universidad_id: string; curso_id: string; titulo: string; descripcion: string | null;
  inicia_en: string; duracion_min: number; enlace: string; grabacion_url: string | null; estado: 'programada' | 'cancelada';
};
/** Lo que ve el estudiante: el enlace viene vacío hasta 15 min antes del inicio. */
export type ClaseVivoEstudiante = {
  id: string; titulo: string; descripcion: string | null; inicia_en: string; duracion_min: number;
  puede_entrar: boolean; enlace: string | null; terminada: boolean; grabacion_url: string | null;
};
