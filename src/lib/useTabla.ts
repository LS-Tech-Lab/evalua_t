import { useMemo, useState } from 'react';

export type Orden = { clave: string; asc: boolean } | null;
type Valor = string | number | null | undefined;

const comparar = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

// Búsqueda por texto y orden por columna para las tablas del docente. Los vacíos siempre quedan al final.
export function useTabla<T>(filas: T[], columnas: Record<string, (f: T) => Valor>, texto: (f: T) => string) {
  const [consulta, setConsulta] = useState('');
  const [orden, setOrden] = useState<Orden>(null);

  const visibles = useMemo(() => {
    const q = consulta.trim().toLowerCase();
    let r = q ? filas.filter((f) => texto(f).toLowerCase().includes(q)) : filas;
    if (orden && columnas[orden.clave]) {
      const val = columnas[orden.clave];
      const vacio = (v: Valor) => v === null || v === undefined || v === '';
      r = [...r].sort((a, b) => {
        const x = val(a), y = val(b);
        if (vacio(x) && vacio(y)) return 0;
        if (vacio(x)) return 1;
        if (vacio(y)) return -1;
        const c = typeof x === 'number' && typeof y === 'number' ? x - y : comparar.compare(String(x), String(y));
        return orden.asc ? c : -c;
      });
    }
    return r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filas, consulta, orden]);

  const alternar = (clave: string) =>
    setOrden((o) => (o?.clave !== clave ? { clave, asc: true } : o.asc ? { clave, asc: false } : null));

  return { visibles, consulta, setConsulta, orden, alternar };
}
