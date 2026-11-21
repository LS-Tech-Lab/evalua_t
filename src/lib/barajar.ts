// Orden aleatorio ESTABLE: la misma semilla da siempre el mismo orden (al retomar el examen
// el estudiante ve lo mismo). La semilla la fija el servidor al iniciar el intento.

function mulberry32(a: number): () => number {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates con semilla. No modifica el arreglo original. */
export function barajar<T>(items: readonly T[], semilla: number): T[] {
  const r = mulberry32(semilla);
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Semilla distinta por pregunta, para que las opciones de cada una se mezclen distinto. */
export function semillaDe(base: number, texto: string): number {
  let h = base | 0;
  for (let i = 0; i < texto.length; i++) h = (Math.imul(h, 31) + texto.charCodeAt(i)) | 0;
  return h;
}
