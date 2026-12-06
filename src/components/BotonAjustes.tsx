import { useEffect, useId, useRef, useState } from 'react';
import { TAMANOS, useAjustes, type TamanoTexto } from '../lib/ajustes';

/** Botón «Aa» con un panel para cambiar el tamaño del texto y activar el alto contraste. */
export default function BotonAjustes() {
  const [abierto, setAbierto] = useState(false);
  const { tamano, alto, elegirTamano, fijarContraste, restablecer } = useAjustes();
  const raiz = useRef<HTMLSpanElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAbierto(false); boton.current?.focus(); } };
    const alPulsar = (e: MouseEvent) => { if (raiz.current && !raiz.current.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener('keydown', alTeclear);
    document.addEventListener('mousedown', alPulsar);
    return () => { document.removeEventListener('keydown', alTeclear); document.removeEventListener('mousedown', alPulsar); };
  }, [abierto]);

  return (
    <span className="ajustes" ref={raiz}>
      <button ref={boton} type="button" className="icono-btn" aria-expanded={abierto} aria-controls={id}
        aria-label="Ajustes de lectura: tamaño del texto y contraste" title="Texto y contraste" onClick={() => setAbierto((v) => !v)}>
        <span aria-hidden="true" className="ajustes-aa">Aa</span>
      </button>
      {abierto && (
        <div id={id} className="ajustes-panel" role="group" aria-label="Ajustes de lectura">
          <fieldset>
            <legend>Tamaño del texto</legend>
            {(Object.keys(TAMANOS) as TamanoTexto[]).map((t) => (
              <label key={t} className="radio-linea">
                <input type="radio" name={`${id}-tam`} checked={tamano === t} onChange={() => elegirTamano(t)} /> {TAMANOS[t]}
              </label>
            ))}
          </fieldset>
          <label className="radio-linea">
            <input type="checkbox" checked={alto} onChange={(e) => fijarContraste(e.target.checked)} /> Alto contraste
          </label>
          <button type="button" className="chico" onClick={restablecer}>Restablecer</button>
        </div>
      )}
    </span>
  );
}
