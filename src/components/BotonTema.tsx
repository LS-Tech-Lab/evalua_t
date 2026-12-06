import { useTema } from '../lib/tema';
import { IconoLuna, IconoSol } from './Iconos';
import BotonAjustes from './BotonAjustes';

/** Botones redondos: modo claro/oscuro y ajustes de lectura (texto y contraste). */
export default function BotonTema({ flotante = false }: { flotante?: boolean }) {
  const { tema, alternar } = useTema();
  const aOscuro = tema === 'claro';
  const boton = (
    <button
      type="button"
      className="icono-btn"
      onClick={alternar}
      aria-label={aOscuro ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}
      title={aOscuro ? 'Modo oscuro' : 'Modo claro'}
    >
      {aOscuro ? <IconoLuna /> : <IconoSol />}
    </button>
  );
  // Junto al botón de tema va el de ajustes de lectura, así aparece en todas las pantallas que ya tienen tema.
  return flotante
    ? <div className="tema-flotante grupo-ajustes">{boton}<BotonAjustes /></div>
    : <>{boton}<BotonAjustes /></>;
}
