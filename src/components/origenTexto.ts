import type { ClasePreparada } from '../lib/prepararClase';

/** Cómo se supo cuántas diapositivas tiene la clase, dicho en lenguaje simple (para «Agregar» y «Reemplazar»). */
export function origenTexto(o: ClasePreparada['origenTotal']): string {
  if (o === 'meta') return ' (la propia clase lo declara)';
  if (o === 'secciones') return ' (contando sus secciones)';
  if (o === 'marcas') return ' (contando sus marcas de diapositiva)';
  return '';
}
