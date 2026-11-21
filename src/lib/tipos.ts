export type Universidad = { id: string; nombre: string; sigla: string };

export type Curso = { id: string; universidad_id: string; nombre: string; codigo: string; periodo: string; estado: string };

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

export type TipoPregunta = 'opcion_multiple' | 'verdadero_falso' | 'respuesta_corta' | 'ensayo';
export type Dificultad = 'facil' | 'media' | 'dificil';

export type Opcion = { id: string; texto: string; correcta: boolean };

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
};

export type EvaluacionPregunta = ContenidoPregunta & {
  id: string;
  evaluacion_id: string;
  orden: number;
  pregunta_origen_id: string | null;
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
  opciones: { id: string; texto: string }[];
};

export type DatosIntento = {
  intento_id: string;
  estado: 'en_curso' | 'enviado';
  titulo: string;
  instrucciones: string;
  vence_en: string;
  ahora: string;
  semilla: number;
  aleatorio_preguntas: boolean;
  aleatorio_opciones: boolean;
  preguntas: PreguntaEstudiante[];
  respuestas: Record<string, { opcion?: string; texto?: string }>;
};
