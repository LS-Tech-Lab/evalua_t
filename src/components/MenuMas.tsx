import { useEffect, useId, useRef, useState } from 'react';

type Item = { texto: string; alElegir: () => void; peligro?: boolean; deshabilitado?: boolean };

/**
 * Botón «⋯» con un menú corto. Sirve para esconder acciones poco frecuentes o peligrosas (Borrar, Revocar…)
 * sin quitarlas. Se puede usar con teclado: flechas arriba/abajo para moverse, Esc para cerrar.
 * El menú es «fixed» para que no lo corte el recuadro con scroll de las tablas.
 */
export default function MenuMas({ etiqueta, items }: { etiqueta: string; items: Item[] }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const id = useId();
  const abierto = pos !== null;

  function cerrar(devolverFoco = true) {
    setPos(null);
    if (devolverFoco) boton.current?.focus({ preventScroll: true });
  }
  function alternar() {
    if (abierto) return cerrar(false);
    const r = boton.current?.getBoundingClientRect();
    if (!r) return;
    const abajo = r.bottom + 4;
    // Si no cabe debajo, se abre hacia arriba.
    const alto = items.length * 46 + 12;
    const top = abajo + alto > window.innerHeight ? Math.max(8, r.top - alto - 4) : abajo;
    setPos({ top, right: Math.max(8, window.innerWidth - r.right) });
  }

  useEffect(() => {
    if (!abierto) return;
    lista.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    const fuera = (e: Event) => {
      const t = e.target as Node;
      if (!lista.current?.contains(t) && !boton.current?.contains(t)) setPos(null);
    };
    // Con scroll solo se cierra si el botón se movió de verdad (algunos navegadores disparan «scroll» sin mover nada).
    const y0 = boton.current?.getBoundingClientRect().top ?? 0;
    const cierra = (e?: Event) => {
      if (e && e.type === 'scroll') {
        if (e.target instanceof Node && lista.current?.contains(e.target)) return;
        if (Math.abs((boton.current?.getBoundingClientRect().top ?? 0) - y0) < 1) return;
      }
      setPos(null);
    };
    document.addEventListener('pointerdown', fuera);
    window.addEventListener('scroll', cierra, true);
    window.addEventListener('resize', cierra);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      window.removeEventListener('scroll', cierra, true);
      window.removeEventListener('resize', cierra);
    };
  }, [abierto]);

  function teclas(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); cerrar(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const bs = [...(lista.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    const i = bs.indexOf(document.activeElement as HTMLButtonElement);
    bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length]?.focus({ preventScroll: true });
  }

  return (
    <>
      <button ref={boton} type="button" className="menu-mas-boton" aria-label={etiqueta} aria-haspopup="menu" aria-expanded={abierto} aria-controls={abierto ? id : undefined} onClick={alternar}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
      </button>
      {abierto && (
        <div ref={lista} id={id} className="menu-mas" role="menu" aria-label={etiqueta} style={{ top: pos.top, right: pos.right }} onKeyDown={teclas}>
          {items.map((it) => (
            <button key={it.texto} type="button" role="menuitem" className={it.peligro ? 'peligro' : undefined} disabled={it.deshabilitado}
              onClick={() => { setPos(null); it.alElegir(); }}>{it.texto}</button>
          ))}
        </div>
      )}
    </>
  );
}
