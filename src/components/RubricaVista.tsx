import type { RubricaCriterio, RubricaPuntaje } from '../lib/tipos';
import { numero } from '../lib/util';

/**
 * Muestra la rúbrica de un taller. Con `puntajes` (notas ya publicadas) muestra además cuánto obtuvo
 * el estudiante en cada criterio y el comentario del docente; sin ellos, solo lo que se evaluará.
 */
export default function RubricaVista({ criterios, puntajes }: { criterios: RubricaCriterio[]; puntajes?: RubricaPuntaje[] | null }) {
  const total = criterios.reduce((s, c) => s + c.puntos_max, 0);
  const obtenido = puntajes ? puntajes.reduce((s, p) => s + p.puntos, 0) : null;
  return (
    <div className="rubrica-vista">
      <ul className="rubrica-lista">
        {criterios.map((c) => {
          const p = puntajes?.find((x) => x.criterio_id === c.id);
          const nivel = p?.nivel_id ? c.niveles.find((n) => n.id === p.nivel_id) : undefined;
          return (
            <li key={c.id} className="rubrica-criterio">
              <div className="rubrica-cab">
                <strong>{c.nombre}</strong>
                <span className="etiqueta">{p ? `${numero(p.puntos)} de ${numero(c.puntos_max)}` : `${numero(c.puntos_max)} pts`}</span>
              </div>
              {c.descripcion && <p className="suave">{c.descripcion}</p>}
              {nivel && <p className="rubrica-nivel-elegido">Nivel: <b>{nivel.nombre}</b>{nivel.descripcion ? ` — ${nivel.descripcion}` : ''}</p>}
              {p?.comentario && <p className="est-feedback">{p.comentario}</p>}
              {!p && c.niveles.length > 0 && (
                <ul className="rubrica-niveles">
                  {c.niveles.map((n) => (
                    <li key={n.id}><b>{n.nombre}</b> ({numero(n.puntos)} pts){n.descripcion ? `: ${n.descripcion}` : ''}</li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <p className="suave">
        {obtenido != null ? `Total: ${numero(obtenido)} de ${numero(total)} puntos de la rúbrica.` : `Total de la rúbrica: ${numero(total)} puntos.`}
      </p>
    </div>
  );
}
