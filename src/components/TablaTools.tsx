import type { ReactNode } from 'react';
import type { Orden } from '../lib/useTabla';

// Encabezado de columna que ordena al tocarlo (ascendente, descendente, sin orden).
export function ThOrden({ clave, orden, onOrden, children }: { clave: string; orden: Orden; onOrden: (c: string) => void; children: ReactNode }) {
  const activo = orden?.clave === clave;
  return (
    <th scope="col" aria-sort={activo ? (orden!.asc ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="th-orden" onClick={() => onOrden(clave)}>
        {children}<span aria-hidden="true" className="th-flecha">{activo ? (orden!.asc ? '▲' : '▼') : '↕'}</span>
      </button>
    </th>
  );
}

export function BuscarTabla({ valor, onCambio, total, mostrados, etiqueta = 'Buscar' }: { valor: string; onCambio: (v: string) => void; total: number; mostrados: number; etiqueta?: string }) {
  return (
    <div className="buscar-tabla">
      <input type="search" value={valor} onChange={(e) => onCambio(e.target.value)} placeholder="Buscar…" aria-label={etiqueta} autoComplete="off" />
      {valor.trim() && <span className="suave" role="status">{mostrados} de {total}</span>}
    </div>
  );
}
