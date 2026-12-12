import { useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { RubricaCriterio, RubricaPuntaje } from '../lib/tipos';
import { mensajeError, numero } from '../lib/util';
import { Mensaje } from './Avisos';

type Fila = { puntos: string; nivel_id: string | null; comentario: string };

type Props = {
  entregaId: string;
  nombre: string;
  criterios: RubricaCriterio[];
  /** Puntajes ya guardados (para recalificar). */
  previos: RubricaPuntaje[];
  notaMaxima: number;
  comentarioInicial: string;
  onListo: () => Promise<void>;
  onCancelar: () => void;
};

/** Califica una entrega criterio por criterio. La nota se calcula sola y se ve en vivo. */
export default function CalificarRubrica({ entregaId, nombre, criterios, previos, notaMaxima, comentarioInicial, onListo, onCancelar }: Props) {
  const [filas, setFilas] = useState<Record<string, Fila>>(() => Object.fromEntries(criterios.map((c) => {
    const p = previos.find((x) => x.criterio_id === c.id);
    return [c.id, { puntos: p ? String(p.puntos) : '', nivel_id: p?.nivel_id ?? null, comentario: p?.comentario ?? '' }];
  })));
  const [general, setGeneral] = useState(comentarioInicial);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const totalMax = useMemo(() => criterios.reduce((s, c) => s + c.puntos_max, 0), [criterios]);
  const valor = (c: RubricaCriterio) => Number(filas[c.id].puntos.replace(',', '.'));
  const completo = criterios.every((c) => filas[c.id].puntos.trim() !== '' && Number.isFinite(valor(c)) && valor(c) >= 0 && valor(c) <= c.puntos_max);
  const suma = criterios.reduce((s, c) => s + (Number.isFinite(valor(c)) ? valor(c) : 0), 0);
  const nota = completo ? Math.round((suma / totalMax) * notaMaxima * 100) / 100 : null;

  const poner = (id: string, p: Partial<Fila>) => setFilas({ ...filas, [id]: { ...filas[id], ...p } });

  async function guardar() {
    const mala = criterios.find((c) => !(filas[c.id].puntos.trim() !== '' && Number.isFinite(valor(c)) && valor(c) >= 0 && valor(c) <= c.puntos_max));
    if (mala) { setError(`El puntaje de "${mala.nombre}" va de 0 a ${numero(mala.puntos_max)}.`); return; }
    setError(''); setGuardando(true);
    const { error: er } = await supabase.rpc('calificar_entrega_rubrica', {
      p_entrega: entregaId,
      p_puntajes: criterios.map((c) => ({
        criterio_id: c.id, puntos: valor(c), nivel_id: filas[c.id].nivel_id, comentario: filas[c.id].comentario.trim() || null,
      })),
      p_comentario: general.trim() || null,
    });
    setGuardando(false);
    if (er) setError(mensajeError(er, 'No se pudo guardar la calificación.')); else await onListo();
  }

  return (
    <div className="panel interno" role="group" aria-label={`Calificar a ${nombre} con la rúbrica`} style={{ flexBasis: '100%' }}>
      {criterios.map((c) => {
        const f = filas[c.id];
        return (
          <div key={c.id} className="rubrica-cal-criterio">
            <div className="rubrica-cab">
              <strong>{c.nombre}</strong>
              <span className="suave">máx. {numero(c.puntos_max)}</span>
            </div>
            {c.niveles.length > 0 && (
              <div className="rubrica-cal-niveles" role="radiogroup" aria-label={`Nivel de ${c.nombre}`}>
                {c.niveles.map((n) => (
                  <button key={n.id} type="button" role="radio" aria-checked={f.nivel_id === n.id} title={n.descripcion ?? undefined}
                    className={`chico${f.nivel_id === n.id ? ' primario' : ''}`}
                    onClick={() => poner(c.id, { nivel_id: n.id, puntos: String(n.puntos) })}>
                    {n.nombre} ({numero(n.puntos)})
                  </button>
                ))}
              </div>
            )}
            <div className="calificar-linea">
              <input aria-label={`Puntos de ${c.nombre}`} inputMode="decimal" style={{ width: '5rem' }} placeholder={`/ ${numero(c.puntos_max)}`}
                value={f.puntos} onChange={(e) => poner(c.id, { puntos: e.target.value, nivel_id: null })} />
              <input aria-label={`Comentario sobre ${c.nombre}`} maxLength={500} placeholder="Comentario (opcional)"
                value={f.comentario} onChange={(e) => poner(c.id, { comentario: e.target.value })} />
            </div>
          </div>
        );
      })}
      <label htmlFor={`rg-${entregaId}`}>Comentario general (opcional)</label>
      <input id={`rg-${entregaId}`} maxLength={1000} value={general} onChange={(e) => setGeneral(e.target.value)} />
      <p className="rubrica-total" role="status" aria-live="polite">
        {nota == null ? 'Completa todos los criterios para ver la nota.' : <>Nota: <b>{numero(nota)}</b> de {numero(notaMaxima)} ({numero(suma)} de {numero(totalMax)} puntos)</>}
      </p>
      <p className="acciones">
        <button className="primario" disabled={guardando || nota == null} onClick={() => void guardar()}>{guardando ? 'Guardando…' : 'Guardar calificación'}</button>
        <button onClick={onCancelar} disabled={guardando}>Cancelar</button>
      </p>
      <Mensaje tipo="error" texto={error} />
    </div>
  );
}
