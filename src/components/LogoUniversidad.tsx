/**
 * Logo de cada universidad. Se elige por la sigla o por el nombre (el estudiante solo recibe el nombre),
 * así que no hace falta tocar la base ni las funciones. Si la universidad no tiene logo, no se muestra nada.
 * Los archivos viven en /public/marca/uni/. Se dibujan sobre un recuadro blanco porque las imágenes tienen fondo blanco
 * y así se ven igual en tema claro y oscuro.
 */
const LOGOS: { patron: RegExp; src: string }[] = [
  { patron: /unermb|baralt/i, src: '/marca/uni/unermb.jpg' },
  { patron: /\bpsm\b|santiago\s+mari/i, src: '/marca/uni/psm.png' },
];

export function logoDeUniversidad(...textos: (string | null | undefined)[]): string | null {
  const t = textos.filter(Boolean).join(' ');
  return LOGOS.find((l) => l.patron.test(t))?.src ?? null;
}

export default function LogoUniversidad({ sigla, nombre, grande = false, className = '' }: { sigla?: string | null; nombre?: string | null; grande?: boolean; className?: string }) {
  const src = logoDeUniversidad(sigla, nombre);
  if (!src) return null;
  // alt vacío: el nombre de la universidad ya está escrito al lado, no se repite para el lector de pantalla.
  return (
    <span className={`logo-uni${grande ? ' logo-uni-grande' : ''} ${className}`.trim()}>
      <img src={src} alt="" loading="lazy" decoding="async" />
    </span>
  );
}
