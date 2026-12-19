// Reporte de integridad de un examen. Solo usa lo que la plataforma ya registra: salidas de la página, justificaciones, bloqueos,
// desbloqueos y reinicios. NO detecta copia, uso de otros dispositivos ni ayuda externa: es un apoyo para que el docente revise, no una prueba.
import type { EventoIntento, FilaPanel } from './tipos';

export type Severidad = 'ninguna' | 'baja' | 'media' | 'alta';

export const ETIQUETA_SEVERIDAD: Record<Severidad, string> = { ninguna: 'Sin eventos', baja: 'Baja', media: 'Media', alta: 'Alta' };
export const ORDEN_SEVERIDAD: Record<Severidad, number> = { ninguna: 0, baja: 1, media: 2, alta: 3 };

type Entrada = Pick<FilaPanel, 'salidas' | 'bloqueado' | 'pendiente_justificacion'>;

/**
 * Regla simple y explicable (coincide con las reglas del examen: 1 salida se justifica, la 2ª bloquea):
 *  - alta: el examen se bloqueó o salió 2 veces o más;
 *  - media: salió y todavía no justifica;
 *  - baja: salió 1 vez y justificó;
 *  - ninguna: nunca salió.
 * Los reinicios (anulaciones) los hace el docente: se muestran, pero no suben la severidad.
 */
export function severidad(f: Entrada): Severidad {
  if (f.bloqueado || f.salidas >= 2) return 'alta';
  if (f.pendiente_justificacion) return 'media';
  if (f.salidas === 1) return 'baja';
  return 'ninguna';
}

export type ResumenIntegridad = { total: number; conEventos: number; porSeveridad: Record<Severidad, number>; salidas: number };

export function resumirIntegridad(filas: FilaPanel[]): ResumenIntegridad {
  const porSeveridad: Record<Severidad, number> = { ninguna: 0, baja: 0, media: 0, alta: 0 };
  let salidas = 0;
  const iniciaron = filas.filter((f) => f.intento_id);
  for (const f of iniciaron) { porSeveridad[severidad(f)] += 1; salidas += f.salidas; }
  return { total: iniciaron.length, conEventos: iniciaron.length - porSeveridad.ninguna, porSeveridad, salidas };
}

const TEXTO_EVENTO: Record<string, string> = {
  salida: 'Salió de la página', justificacion: 'Justificó la salida', bloqueo: 'Se bloqueó el examen', desbloqueo: 'Lo desbloqueó el docente',
  anulacion: 'Intento reiniciado por el docente', inicio: 'Empezó el examen', entrega: 'Entregó el examen', reanudar: 'Retomó el examen',
  copia: 'Intentó copiar texto', pegado: 'Intentó pegar texto', corte: 'Intentó cortar texto',
};

/** Texto de un evento para la línea de tiempo (acepta tipos que aún no conozca: los muestra tal cual, sin romper). */
export function textoEvento(e: Pick<EventoIntento, 'tipo' | 'detalle'>): string {
  const base = TEXTO_EVENTO[e.tipo as string] ?? `Evento: ${String(e.tipo).slice(0, 40)}`;
  const extra = e.tipo === 'justificacion' ? e.detalle?.texto : e.tipo === 'anulacion' ? e.detalle?.motivo : e.tipo === 'salida' && e.detalle?.n != null ? `n.º ${String(e.detalle.n)}` : null;
  const t = typeof extra === 'string' || typeof extra === 'number' ? String(extra).trim().slice(0, 300) : '';
  return t ? `${base}: ${t}` : base;
}

const ESTADO: Record<FilaPanel['estado'], string> = {
  bloqueado: 'Bloqueado', justificando: 'Justificando salida', en_curso: 'En curso', sin_iniciar: 'Sin iniciar', enviado: 'Envió',
};

export const ENCABEZADOS_CSV = ['Estudiante', 'Estado', 'Severidad', 'Salidas', 'Bloqueado', 'Reinicios', 'Respondidas', 'Total preguntas', 'Nota', 'Última actividad'];

/** Filas del CSV. No incluye cédula ni códigos: solo el nombre y los conteos. */
export function filasCsvIntegridad(filas: FilaPanel[]): string[][] {
  return filas.map((f) => [
    f.nombre, ESTADO[f.estado], f.intento_id ? ETIQUETA_SEVERIDAD[severidad(f)] : '—', String(f.salidas), f.bloqueado ? 'Sí' : 'No', String(f.anulados),
    f.intento_id ? String(f.respondidas) : '', f.intento_id ? String(f.total) : '', f.nota == null ? '' : String(f.nota), f.ultima_actividad ?? '',
  ]);
}
