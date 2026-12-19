// Reintento del guardado del examen y texto del indicador de estado. Piezas puras para poder probarlas sin navegador.

export const ESPERA_MIN_MS = 1000;
export const ESPERA_MAX_MS = 30_000;

/** Espera antes del próximo reintento: 1 s, 2 s, 4 s, 8 s, 16 s y de ahí 30 s como máximo. `fallos` = intentos seguidos que fallaron (1 = el primero). */
export function esperaReintento(fallos: number): number {
  const n = Number.isFinite(fallos) ? Math.max(1, Math.floor(fallos)) : 1;
  return Math.min(ESPERA_MAX_MS, ESPERA_MIN_MS * 2 ** (n - 1));
}

export type EstadoGuardado = 'nada' | 'guardando' | 'ok' | 'error';

/** Texto del indicador. Sin conexión y error del servidor se distinguen para que el estudiante sepa si es su señal o no. */
export function textoGuardado(estado: EstadoGuardado, enLinea: boolean): string {
  if (!enLinea) return 'Sin conexión — reintentando';
  if (estado === 'guardando') return 'Guardando…';
  if (estado === 'ok') return 'Guardado';
  if (estado === 'error') return 'Error al guardar — reintentando';
  return '';
}
