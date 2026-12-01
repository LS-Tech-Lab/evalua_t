// Código sugerido para un curso: siglas del nombre + período. Ejemplo: «Gerencia de Cómputo», 2026-2 → GEC-2026-2.
// Es solo una sugerencia: el docente puede cambiarlo, y si ya existe se le agrega -2, -3…

const PALABRAS_VACIAS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'a', 'al', 'para', 'con', 'por', 'o', 'u']);

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Siglas de 3 o 4 letras. Tres palabras o más: sus iniciales (máximo 4). Dos palabras: 2 letras de la primera + inicial de la segunda. Una: sus 3 primeras letras. */
export function siglasDeNombre(nombre: string): string {
  const palabras = sinTildes(nombre)
    .split(/[^A-Za-z0-9]+/)
    .filter((p) => p && !PALABRAS_VACIAS.has(p.toLowerCase()));
  if (palabras.length === 0) return '';
  const mayus = palabras.map((p) => p.toUpperCase());
  if (mayus.length >= 3) return mayus.slice(0, 4).map((p) => p[0]).join('');
  if (mayus.length === 2) return mayus[0].slice(0, 2) + mayus[1][0];
  return mayus[0].slice(0, 3);
}

/** Período limpio para ir dentro del código: letras, números y guiones. */
function periodoLimpio(periodo: string): string {
  return sinTildes(periodo).toUpperCase().replace(/[^A-Z0-9-]+/g, '-').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
}

/** Código sugerido, que no repite ninguno de `existentes` (se compara sin distinguir mayúsculas). Máximo 40 caracteres. */
export function codigoSugerido(nombre: string, periodo: string, existentes: string[] = []): string {
  const siglas = siglasDeNombre(nombre);
  if (!siglas) return '';
  const per = periodoLimpio(periodo);
  const base = (per ? `${siglas}-${per}` : siglas).slice(0, 36);
  const usados = new Set(existentes.map((c) => c.trim().toUpperCase()));
  if (!usados.has(base)) return base;
  for (let n = 2; n < 100; n++) {
    const c = `${base}-${n}`;
    if (!usados.has(c)) return c;
  }
  return base;
}
