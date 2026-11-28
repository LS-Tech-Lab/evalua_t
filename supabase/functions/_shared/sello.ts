// Sello de un reporte: huella SHA-256 del contenido visible (nombre, cédula, estado, nota).
// Este archivo es IDÉNTICO en src/lib/sello.ts y supabase/functions/_shared/sello.ts
// (tests/sello.test.ts lo comprueba): el servidor sella y el navegador recalcula con las mismas reglas.

export const ESTADOS_REPORTE: Record<string, string> = {
  no_presento: 'No presentó', en_curso: 'En curso', por_calificar: 'Por calificar', calificado: 'Calificado', no_entrego: 'No entregó',
};

export type FilaSello = { nombre: string; cedula: string; estado: string; nota: number | string | null };

const limpio = (s: string) => String(s ?? '').replace(/[|\r\n]+/g, ' ').trim();
const num = (n: number | string | null | undefined) => (n === null || n === undefined || n === '' ? '' : String(Number(n)));

/** Orden fijo (por unidades de código, sin depender del idioma del equipo). */
export function ordenar<T extends FilaSello>(filas: T[]): T[] {
  return [...filas].sort((a, b) => {
    const x = limpio(a.nombre) + '\u0000' + limpio(a.cedula);
    const y = limpio(b.nombre) + '\u0000' + limpio(b.cedula);
    return x < y ? -1 : x > y ? 1 : 0;
  });
}

/** Texto canónico que se firma. «estado» es la etiqueta visible («Calificado»), no el código interno. */
export function canonico(filas: FilaSello[]): string {
  return 'v1\n' + ordenar(filas).map((f) => [limpio(f.nombre), limpio(f.cedula), limpio(f.estado), num(f.nota)].join('|')).join('\n');
}

export async function huellaDe(filas: FilaSello[]): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonico(filas))));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** R-XXXX-XXXX-XXXX a partir de 6 bytes aleatorios. */
export function codigoSelloNuevo(): string {
  const b = crypto.getRandomValues(new Uint8Array(6));
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `R-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}
