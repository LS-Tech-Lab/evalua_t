// Textos de tiempo para las pantallas del estudiante. Todo se calcula con la hora del servidor (`ahora`),
// no con el reloj del teléfono, que puede estar adelantado o atrasado.

/** Milisegundos -> «2 d 5 h», «4 h 59 min», «35 min», «menos de 1 min». */
export function duracion(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'menos de 1 min';
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'menos de 1 min';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) {
    const m = min % 60;
    return m ? `${h} h ${m} min` : `${h} h`;
  }
  const d = Math.floor(h / 24);
  const r = h % 24;
  return r ? `${d} d ${r} h` : `${d} d`;
}

/** Milisegundos desde `ahora` hasta `fin` (ambos en ISO). */
export const faltan = (fin: string, ahora: string): number => new Date(fin).getTime() - new Date(ahora).getTime();

/** Saludo según la hora (0-23) del dispositivo. */
export function saludo(hora: number): string {
  if (hora < 12) return 'Buenos días';
  if (hora < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

/** «BARRIOS OQUENDO JOSE ANDRES» -> «Barrios Oquendo Jose Andres». */
export function nombrePropio(n: string): string {
  return n.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
}

/** Iniciales para el avatar: primeras letras de las dos primeras palabras. */
export function iniciales(n: string): string {
  return n.trim().split(/\s+/).slice(0, 2).map((p) => p[0] ?? '').join('').toUpperCase();
}
