// Calculadora de la página: así el estudiante no necesita salir del examen.
// Evaluador propio (sin eval): números, + − × ÷, paréntesis y signo. Acepta coma o punto decimal.

/** Calcula la expresión; lanza un Error si no es válida. */
export function calcular(entrada: string): number {
  const t = entrada.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.');
  if (!t.trim() || !/^[\d.+\-*/()\s]+$/.test(t)) throw new Error('operación inválida');
  const fichas = t.match(/\d+\.?\d*|\.\d+|[-+*/()]/g) ?? [];
  if (fichas.join('').length !== t.replace(/\s+/g, '').length) throw new Error('operación inválida');

  let i = 0;
  const suma = (): number => {
    let v = producto();
    while (fichas[i] === '+' || fichas[i] === '-') {
      const o = fichas[i++];
      const r = producto();
      v = o === '+' ? v + r : v - r;
    }
    return v;
  };
  const producto = (): number => {
    let v = unario();
    while (fichas[i] === '*' || fichas[i] === '/') {
      const o = fichas[i++];
      const r = unario();
      v = o === '*' ? v * r : v / r;
    }
    return v;
  };
  const unario = (): number => {
    if (fichas[i] === '-') { i++; return -unario(); }
    if (fichas[i] === '+') { i++; return unario(); }
    return primario();
  };
  const primario = (): number => {
    if (fichas[i] === '(') {
      i++;
      const v = suma();
      if (fichas[i++] !== ')') throw new Error('falta un paréntesis');
      return v;
    }
    const n = parseFloat(fichas[i++] ?? '');
    if (Number.isNaN(n)) throw new Error('operación inválida');
    return n;
  };

  const v = suma();
  if (i !== fichas.length || !Number.isFinite(v)) throw new Error('operación inválida');
  return v;
}

/** Cierra los paréntesis que falten, para mostrar el resultado mientras se escribe. */
export function cerrarParentesis(x: string): string {
  const a = (x.match(/\(/g) ?? []).length;
  const b = (x.match(/\)/g) ?? []).length;
  return x + ')'.repeat(Math.max(0, a - b));
}

/** 12.5 -> "12,5" (coma decimal, sin ceros de más). */
export const formatear = (v: number, decimales = 6): string => String(Number(v.toFixed(decimales))).replace('.', ',');
