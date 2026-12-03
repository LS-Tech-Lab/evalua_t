import { useEffect } from 'react';

/**
 * En pantallas angostas las tablas se muestran como tarjetas (ver styles.css). Para eso cada celda necesita
 * el nombre de su columna: aquí se copia el texto de la cabecera a `data-label`, en todas las tablas de la app.
 * La primera celda de cada fila hace de título de la tarjeta y no lleva etiqueta.
 */
// El texto de la cabecera sin la flechita de orden (▲ ▼ ↕).
function textoSinFlecha(th: HTMLElement): string {
  const copia = th.cloneNode(true) as HTMLElement;
  copia.querySelectorAll('.th-flecha').forEach((e) => e.remove());
  return (copia.textContent ?? '').trim();
}

function etiquetar(tabla: HTMLTableElement) {
  const cabeceras = Array.from(tabla.querySelectorAll<HTMLTableCellElement>('thead th')).map((th) =>
    th.querySelector('.solo-lectores') ? '' : textoSinFlecha(th),
  );
  if (cabeceras.length === 0) return;
  tabla.querySelectorAll<HTMLTableRowElement>('tbody tr').forEach((fila) => {
    Array.from(fila.cells).forEach((celda, i) => {
      const texto = i === 0 ? '' : cabeceras[i] ?? '';
      if (texto) {
        if (celda.getAttribute('data-label') !== texto) celda.setAttribute('data-label', texto);
      } else if (celda.hasAttribute('data-label')) celda.removeAttribute('data-label');
    });
  });
}

export default function EtiquetasTablas() {
  useEffect(() => {
    let pendiente = 0;
    const revisar = () => {
      pendiente = 0;
      document.querySelectorAll<HTMLTableElement>('table').forEach(etiquetar);
    };
    const programar = () => { if (!pendiente) pendiente = requestAnimationFrame(revisar); };
    const observador = new MutationObserver(programar);
    observador.observe(document.body, { childList: true, subtree: true });
    programar();
    return () => { observador.disconnect(); if (pendiente) cancelAnimationFrame(pendiente); };
  }, []);
  return null;
}
