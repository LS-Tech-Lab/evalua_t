import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import BotonTema from './BotonTema';
import { IconoVolver } from './Iconos';

/** Banda de marca de las pantallas secundarias del estudiante: volver, tema, título y una línea de contexto. */
export default function CabeceraEst({ volver = '/mis-evaluaciones', etiquetaVolver = 'Mis evaluaciones', titulo, children }: {
  volver?: string; etiquetaVolver?: string; titulo: string; children?: ReactNode;
}) {
  return (
    <header className="est-hero est-hero-corta">
      <div className="est-hero-fila">
        <Link className="boton chico" to={volver}><IconoVolver /> {etiquetaVolver}</Link>
        <BotonTema />
      </div>
      <h1 className="est-nombre">{titulo}</h1>
      {children && <div className="est-hero-sub">{children}</div>}
    </header>
  );
}
