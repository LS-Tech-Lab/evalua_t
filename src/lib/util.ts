import type { ContenidoPregunta, Dificultad, Opcion, TipoPregunta } from './tipos';

export const TIPOS: Record<TipoPregunta, string> = {
  opcion_multiple: 'Opción múltiple',
  verdadero_falso: 'Verdadero / falso',
  respuesta_corta: 'Respuesta corta',
  ensayo: 'Ensayo',
  numerica: 'Número calculado',
  calculada_opcion: 'Opción calculada',
};

export const DIFICULTADES: Record<Dificultad, string> = { facil: 'Fácil', media: 'Media', dificil: 'Difícil' };

export const fecha = (s: string | null | undefined) =>
  // «10:27 p. m.» nunca se parte; si no cabe, el salto de línea cae después de la fecha.
  s ? new Date(s).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' }).replace(/,\s+/, ',\u0020').replace(/[\u202f\u00a0]+/g, '\u00a0').replace(/(\d)\s+([ap])\.\s*m\./i, '$1\u00a0$2.\u00a0m.') : '—';

/** ISO -> valor de <input type="datetime-local"> en la hora local del navegador. */
export function aLocal(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export const deLocal = (v: string): string | null => (v ? new Date(v).toISOString() : null);

export const nuevoId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 8);

/** Los errores que escribimos en la base (código P0001) ya vienen en español; el resto, genérico. */
export function mensajeError(error: { code?: string; message?: string } | null, porDefecto = 'No se pudo guardar. Intenta de nuevo.'): string {
  if (!error) return '';
  if (error.code === 'P0001' && error.message) return error.message;
  if (error.code === '23505') return 'Ya existe un registro igual.';
  return porDefecto;
}

export function opcionesIniciales(tipo: TipoPregunta): Opcion[] {
  if (tipo === 'verdadero_falso') {
    return [{ id: 'v', texto: 'Verdadero', correcta: true }, { id: 'f', texto: 'Falso', correcta: false }];
  }
  if (tipo === 'opcion_multiple') {
    return [
      { id: nuevoId(), texto: '', correcta: true },
      { id: nuevoId(), texto: '', correcta: false },
      { id: nuevoId(), texto: '', correcta: false },
    ];
  }
  return [];
}

/** Respuesta correcta en texto, para que el docente la vea al calificar. */
export function respuestaEsperada(p: ContenidoPregunta): string {
  if (p.tipo === 'ensayo') return 'Calificación manual';
  if (p.tipo === 'numerica' || p.tipo === 'calculada_opcion') return 'Se calcula con los datos de cada estudiante';
  if (p.tipo === 'respuesta_corta') return p.respuestas_aceptadas.join(' · ');
  return p.opciones.find((o) => o.correcta)?.texto ?? '—';
}

/** 1 -> «1 intento», 3 -> «3 intentos». */
export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export const numero = (v: number | string | null | undefined) => (v == null ? '—' : Number(v).toLocaleString('es-VE', { maximumFractionDigits: 2 }));
