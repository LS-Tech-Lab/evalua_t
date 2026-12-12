import type { Evaluacion } from './tipos';

export type Grupo = 'ahora' | 'proximas' | 'cierre' | 'borradores';

/**
 * Dónde está cada evaluación hoy, para la pantalla de inicio del docente.
 * ahora: publicada y dentro de su horario · proximas: publicada que aún no abre ·
 * cierre: ya cerró (o se pasó la hora) y faltan notas por publicar · borradores: sin publicar.
 * Una evaluación cerrada con las notas ya publicadas no aparece (null).
 */
export function grupoDe(e: Pick<Evaluacion, 'estado' | 'abre_en' | 'cierra_en' | 'notas_publicadas'>, ahora: number): Grupo | null {
  if (e.estado === 'borrador') return 'borradores';
  const abre = e.abre_en ? Date.parse(e.abre_en) : null;
  const cierra = e.cierra_en ? Date.parse(e.cierra_en) : null;
  if (e.estado === 'publicada') {
    if (abre != null && abre > ahora) return 'proximas';
    if (cierra != null && cierra <= ahora) return e.notas_publicadas ? null : 'cierre';
    return 'ahora';
  }
  return e.notas_publicadas ? null : 'cierre';
}
