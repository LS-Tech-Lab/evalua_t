// Prepara el HTML de una clase al subirla desde el panel. Es la misma preparación de scripts/preparar-clase.mjs:
//   · quita las fuentes de Google y pone las alojadas en /clases-fuentes (la clase corre sin conexiones externas),
//   · se asegura de que tenga <meta charset> y <meta viewport> (para que se vea bien en el celular),
//   · acepta la diapositiva en la dirección como #N y también #sN,
//   · los enlaces externos abren aparte y sin pasar datos.
// No toca el diseño ni el código de la clase. Prepararla dos veces da el mismo resultado.

export const MAX_BYTES_CLASE = 5 * 1024 * 1024;

export type ClasePreparada = {
  html: string;
  /** Lo que se hizo o lo que conviene saber, en lenguaje simple. */
  avisos: string[];
  /** Cosas que hacen que la clase no funcione bien; el panel las muestra aparte. */
  problemas: string[];
  /** Diapositivas detectadas (meta «total-diapositivas», secciones del formato unificado o marcas «slide»); null si no se pudo saber (la persona la escribe). */
  total: number | null;
  /** De dónde salió el número anterior, para decírselo a la persona. */
  origenTotal: 'meta' | 'secciones' | 'marcas' | null;
  /** Texto de <meta name="description">, ya limpio y de hasta 400 caracteres, para sugerir el resumen. */
  resumen: string | null;
  /** Texto de <title>, para sugerir el título. */
  titulo: string | null;
  /** true si la clase guarda la diapositiva en la dirección (#N): sin eso no se puede retomar ni medir el avance. */
  guardaDiapositiva: boolean;
};

export function prepararClase(original: string): ClasePreparada {
  let html = original;
  const avisos: string[] = [];
  const problemas: string[] = [];

  // 1. Fuentes de Google fuera; una sola hoja propia.
  const antes = html.length;
  html = html.replace(/<link\b[^>]*(?:fonts\.googleapis\.com|fonts\.gstatic\.com)[^>]*>\s*/gi, '');
  const quitadas = antes !== html.length;
  const hojaFuentes = '<link rel="stylesheet" href="/clases-fuentes/fuentes.css">';
  const yaTraeFuentes = /@font-face[^}]*url\(\s*["']?data:/i.test(html);
  if (yaTraeFuentes) {
    avisos.push('Ya traía sus fuentes dentro; no se agregó nada.');
  } else {
    if (!html.includes(hojaFuentes)) html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${hojaFuentes}\n</head>`) : hojaFuentes + html;
    avisos.push(quitadas ? 'Las fuentes de Google se reemplazaron por las de la plataforma.' : 'Se agregaron las fuentes de la plataforma.');
  }

  // 2. charset y viewport.
  const metas: string[] = [];
  if (!/<meta[^>]+charset=/i.test(html)) metas.push('<meta charset="utf-8">');
  if (!/<meta[^>]+name=["']viewport["']/i.test(html)) {
    metas.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
    avisos.push('Se agregó lo necesario para que se vea bien en el celular.');
  }
  if (metas.length) html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => `${m}\n${metas.join('\n')}`) : metas.join('\n') + html;

  // 3. Posición en la dirección (#N). La plataforma retoma y mide el avance leyendo ese #N.
  const guardaDiapositiva = /history\.replaceState/.test(html);
  if (!guardaDiapositiva) {
    problemas.push('Esta clase no guarda la diapositiva en la dirección (#N): los estudiantes podrán verla, pero su avance no se guardará ni se podrá retomar.');
  }
  // 3b. Algunas clases guardan «#sN» en vez de «#N»: la plataforma les pasa «#N», así que también deben leerlo.
  const viejo = '/^#s(\\d+)$/.exec(location.hash)';
  if (html.split(viejo).length === 2) html = html.replace(viejo, '/^#s?(\\d+)$/.exec(location.hash)');

  // 4. Enlaces externos: que abran aparte y sin pasar datos.
  html = html.replace(/<a\b([^>]*\btarget="_blank"[^>]*)>/gi, (m, a: string) => (/\brel=/.test(a) ? m : `<a${a} rel="noopener noreferrer">`));

  // Lo que la clase no podrá hacer dentro del recuadro aislado (sin conexiones).
  if (/<(?:script|img|iframe|source|video|audio)\b[^>]*\bsrc=["']\s*(?:https?:)?\/\//i.test(html) || /<link\b[^>]*\bhref=["']\s*(?:https?:)?\/\//i.test(html)) {
    problemas.push('Carga recursos de internet (scripts, imágenes o estilos externos). La plataforma bloquea las conexiones externas, así que esas partes no se verán: ponlas dentro del archivo.');
  }

  // Diapositivas, de la fuente más fiable a la menos:
  //   1) <meta name="total-diapositivas" content="N">: la clase misma lo declara (sirve aunque arme sus diapositivas con código),
  //   2) las <section class="s…"> del formato unificado (clases-src/),
  //   3) las marcas class="slide…" de las clases HTML escritas a mano.
  // Si nada da al menos 2, la persona escribe el número.
  const detectado = contarDiapositivas(html);
  const titulo = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1].replace(/\s+/g, ' ').trim() || null;
  const resumen = leerMeta(html, 'description');

  return { html, avisos, problemas, total: detectado.total, origenTotal: detectado.origen, resumen, titulo, guardaDiapositiva };
}

/** Valor de <meta name="…" content="…"> (en cualquier orden de atributos), sin entidades ni saltos; null si no hay o está vacío. */
function leerMeta(html: string, nombre: string): string | null {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const t = m[0];
    const n = /\bname=(["'])(.*?)\1/i.exec(t)?.[2];
    if (!n || n.toLowerCase() !== nombre) continue;
    const c = /\bcontent=(["'])([\s\S]*?)\1/i.exec(t)?.[2];
    if (c === undefined) continue;
    const limpio = c
      .replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ').trim().slice(0, 400);
    return limpio || null;
  }
  return null;
}

function contarDiapositivas(html: string): { total: number | null; origen: 'meta' | 'secciones' | 'marcas' | null } {
  const enRango = (n: number) => Number.isInteger(n) && n >= 2 && n <= 500;
  const declarado = Number(leerMeta(html, 'total-diapositivas'));
  if (enRango(declarado)) return { total: declarado, origen: 'meta' };
  const secciones = html.match(/<section\b[^>]*\bclass=["']s(?:\s[^"']*)?["']/g)?.length ?? 0;
  if (enRango(secciones)) return { total: secciones, origen: 'secciones' };
  const marcas = html.match(/class=["'](?:[^"']*\s)?slide(?:\s[^"']*)?["']/g)?.length ?? 0;
  if (enRango(marcas)) return { total: marcas, origen: 'marcas' };
  return { total: null, origen: null };
}

/** Qué se puede decir de un archivo antes de prepararlo; null si está bien. */
export function revisarArchivoClase(nombre: string, bytes: number, texto: string): string | null {
  if (!/\.html?$/i.test(nombre)) return 'El archivo debe ser un .html.';
  if (bytes < 200) return 'El archivo está vacío o es demasiado pequeño para ser una clase.';
  if (bytes > MAX_BYTES_CLASE) return 'El archivo pesa más de 5 MB. Reduce las imágenes o ponlas más livianas.';
  if (!/<(?:html|body|head|div|section|script)\b/i.test(texto)) return 'No parece una página HTML.';
  return null;
}
