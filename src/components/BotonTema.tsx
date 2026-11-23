import { useTema } from '../lib/tema';
import { IconoLuna, IconoSol } from './Iconos';

/** Botón redondo para cambiar entre modo claro y oscuro. */
export default function BotonTema({ flotante = false }: { flotante?: boolean }) {
  const { tema, alternar } = useTema();
  const aOscuro = tema === 'claro';
  return (
    <button
      type="button"
      className={`icono-btn${flotante ? ' tema-flotante' : ''}`}
      onClick={alternar}
      aria-label={aOscuro ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}
      title={aOscuro ? 'Modo oscuro' : 'Modo claro'}
    >
      {aOscuro ? <IconoLuna /> : <IconoSol />}
    </button>
  );
}
