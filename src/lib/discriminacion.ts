/** Índice de discriminación por pregunta (migración 0042): textos y exportación. */

export type Discriminacion = {
  orden: number; tipo: string; intentos: number; grupo: number;
  pct_alto: number | null; pct_bajo: number | null; indice: number | null;
};

export const MINIMO_INTENTOS = 10;

/** Lectura sencilla del índice. Escala habitual: ≥0,40 excelente · 0,30–0,39 buena · 0,20–0,29 aceptable · <0,20 débil · <0 revisar. */
export function etiquetaIndice(indice: number | null | undefined): string {
  if (indice == null || Number.isNaN(Number(indice))) return '—';
  const v = Number(indice);
  if (v < 0) return 'Revisar (los que menos saben aciertan más)';
  if (v >= 0.4) return 'Excelente';
  if (v >= 0.3) return 'Buena';
  if (v >= 0.2) return 'Aceptable';
  return 'Débil';
}

/** Por qué no hay índice, si no lo hay. */
export function motivoSinIndice(d: Discriminacion | undefined): string {
  if (!d) return '';
  if (d.tipo === 'ensayo') return 'No aplica a ensayos';
  if (d.intentos < MINIMO_INTENTOS) return `Se necesitan ${MINIMO_INTENTOS} intentos enviados (hay ${d.intentos})`;
  return '';
}

export type PreguntaStats = {
  orden: number; enunciado: string; tipo: string; puntaje: number | string; respondieron: number; correctas: number;
  promedio: number | string | null; pct_correcto: number | string | null;
};

export const ENCABEZADOS_CSV_ESTADISTICAS = [
  'N.º', 'Pregunta', 'Tipo', 'Puntaje', 'Respondieron', 'Correctas', '% de aciertos', 'Promedio (pts)',
  'Grupo alto (%)', 'Grupo bajo (%)', 'Índice de discriminación', 'Lectura',
];

const num = (v: unknown) => (v == null || v === '' ? '' : String(Number(v)));

/** Une las estadísticas con el índice (por número de pregunta) para el CSV. Sin claves ni respuestas de estudiantes. */
export function filasCsvEstadisticas(stats: PreguntaStats[], disc: Discriminacion[], nombresTipo: Record<string, string> = {}): string[][] {
  const porOrden = new Map(disc.map((d) => [d.orden, d]));
  return stats.map((q) => {
    const d = porOrden.get(q.orden);
    return [
      String(q.orden), q.enunciado, nombresTipo[q.tipo] ?? q.tipo, num(q.puntaje), String(q.respondieron), String(q.correctas),
      num(q.pct_correcto), num(q.promedio),
      num(d?.pct_alto), num(d?.pct_bajo), num(d?.indice),
      d?.indice == null ? motivoSinIndice(d) : etiquetaIndice(d.indice),
    ];
  });
}
