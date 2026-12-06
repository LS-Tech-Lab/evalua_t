import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Enlace «Saltar al contenido» para las pantallas del estudiante y las públicas: con el teclado se llega
 * directo a lo principal sin pasar por la cabecera. El marco del docente tiene el suyo.
 */
export default function SaltarAlContenido() {
  const { pathname } = useLocation();
  // El destino del salto es el <main> de cada pantalla: se marca (id y foco programático) cuando aparece.
  useEffect(() => {
    const marcar = () => {
      const principal = document.querySelector<HTMLElement>('main');
      // Sin tocar los <main> que ya traen su propio id (el marco del docente tiene el suyo).
      if (principal && !principal.id) { principal.id = 'principal'; principal.tabIndex = -1; }
    };
    marcar();
    const observador = new MutationObserver(marcar);
    observador.observe(document.body, { childList: true, subtree: true });
    return () => observador.disconnect();
  }, []);
  if (pathname.startsWith('/u/')) return null;
  return (
    <a
      className="saltar"
      href="#principal"
      onClick={(e) => {
        e.preventDefault();
        const principal = document.querySelector<HTMLElement>('main');
        if (!principal) return;
        principal.focus();
        principal.scrollIntoView();
      }}
    >
      Saltar al contenido
    </a>
  );
}
