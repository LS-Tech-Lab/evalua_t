// Nombre de archivo de una clase subida desde el panel: «título-en-minúsculas-ab12cd».
// Cumple la regla de la tabla `clase` (minúsculas, números y guiones; hasta 61 caracteres). El sufijo aleatorio
// evita que choque con una clase del repositorio o con otra del mismo curso.

/** 6 caracteres hexadecimales al azar. */
export function sufijoAleatorio(): string {
  const b = crypto.getRandomValues(new Uint8Array(3));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function archivoDe(titulo: string, sufijo: string): string {
  const base = String(titulo ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 40).replace(/-+$/g, '');
  return `${base || 'clase'}-${sufijo}`;
}
