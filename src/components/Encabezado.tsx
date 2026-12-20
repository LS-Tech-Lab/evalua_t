import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';

/** Cabecera común de todas las pantallas: ruta de navegación, título, subtítulo y acciones. */
export function Encabezado({ migas, titulo, sub, acciones }: {
  migas?: { texto: string; a?: string }[]; titulo: string; sub?: ReactNode; acciones?: ReactNode;
}) {
  return (
    <>
      {migas && migas.length > 0 && (
        <nav aria-label="Ruta" className="migas">
          {migas.map((m, i) => (
            <span key={i} className="miga">
              {i > 0 && <span aria-hidden="true">/</span>}
              {m.a ? <Link to={m.a}>{m.texto}</Link> : <span>{m.texto}</span>}
            </span>
          ))}
        </nav>
      )}
      <header className="cab-pagina">
        <div>
          <h1>{titulo}</h1>
          {sub && <p className="suave">{sub}</p>}
        </div>
        {acciones && <div className="acciones-cab">{acciones}</div>}
      </header>
    </>
  );
}

/** Menú de una evaluación: las mismas secciones en todas sus pantallas. */
export function MenuEvaluacion({ base, tipo }: { base: string; tipo: 'examen' | 'taller' }) {
  return (
    <nav className="pestanas" aria-label="Secciones de la evaluación">
      <NavLink to={base} end>Resumen</NavLink>
      <NavLink to={`${base}/${tipo === 'taller' ? 'entregas' : 'calificar'}`}>{tipo === 'taller' ? 'Entregas' : 'Calificar'}</NavLink>
      {tipo === 'examen' && <NavLink to={`${base}/en-vivo`}>En vivo</NavLink>}
      {tipo === 'examen' && <NavLink to={`${base}/integridad`}>Integridad</NavLink>}
      {tipo === 'examen' && <NavLink to={`${base}/vista-previa`}>Vista previa</NavLink>}
      <NavLink to={`${base}/reporte`}>Reporte</NavLink>
    </nav>
  );
}
