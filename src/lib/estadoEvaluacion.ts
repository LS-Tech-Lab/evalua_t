import type { Evaluacion } from './tipos';

/**
 * Estado real de una evaluación para mostrarlo en pantalla.
 * En la base, «Cerrar ahora» y el paso del tiempo no cambian el campo `estado`: una evaluación
 * publicada sigue como `publicada` aunque su hora de cierre ya pasó. Aquí se trata como `cerrada`,
 * que es lo que ve el docente (y lo que permite ofrecer «Publicar notas»).
 */
export function estadoEfectivo(
  e: Pick<Evaluacion, 'estado' | 'cierra_en'>,
  ahora: number = Date.now(),
): Evaluacion['estado'] {
  if (e.estado === 'publicada' && e.cierra_en && Date.parse(e.cierra_en) <= ahora) return 'cerrada';
  return e.estado;
}
