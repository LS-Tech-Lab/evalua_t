import type { CSSProperties } from 'react';

/**
 * Logo de cada universidad. Se elige por la sigla o por el nombre (el estudiante solo recibe el nombre),
 * así que no cambia la base ni las funciones. Si la universidad no tiene logo, no se muestra nada.
 * Los archivos viven en /public/marca/uni/: cada logo tiene fondo transparente y dos versiones, `-claro` (colores
 * originales, para fondo claro) y `-oscuro` (un solo color claro, para fondo oscuro). Sin recuadro blanco: se ve
 * directo sobre la cabecera. `sobreOscuro` fuerza la versión para fondo oscuro (por ejemplo sobre una banda azul marino).
 */
const LOGOS: { patron: RegExp; base: string }[] = [
  { patron: /unermb|baralt/i, base: '/marca/uni/unermb' },
  { patron: /\bpsm\b|santiago\s+mari/i, base: '/marca/uni/psm' },
];

function baseDe(...textos: (string | null | undefined)[]): string | null {
  const t = textos.filter(Boolean).join(' ');
  return LOGOS.find((l) => l.patron.test(t))?.base ?? null;
}

export function logoDeUniversidad(...textos: (string | null | undefined)[]): string | null {
  const b = baseDe(...textos);
  return b ? `${b}-claro.png` : null;
}

/** Variables CSS para la marca de agua grande de los encabezados (.doc-saludo, .est-hero). Sin logo: no cambia nada y queda la de Evalúa-T. */
export function marcaDeAgua(sigla?: string | null, nombre?: string | null): CSSProperties | undefined {
  const b = baseDe(sigla, nombre);
  return b ? ({ '--marca': `url(${b}-oscuro.png)`, '--marca-op': '.11' } as CSSProperties) : undefined;
}

export default function LogoUniversidad({ sigla, nombre, grande = false, sobreOscuro = false, className = '' }: { sigla?: string | null; nombre?: string | null; grande?: boolean; sobreOscuro?: boolean; className?: string }) {
  const b = baseDe(sigla, nombre);
  if (!b) return null;
  // alt vacío: el nombre de la universidad ya está escrito al lado, no se repite para el lector de pantalla.
  return (
    <span className={`logo-uni${grande ? ' logo-uni-grande' : ''}${sobreOscuro ? ' sobre-oscuro' : ''} ${className}`.trim()}>
      <img className="claro" src={`${b}-claro.png`} alt="" decoding="async" />
      <img className="oscuro" src={`${b}-oscuro.png`} alt="" decoding="async" />
    </span>
  );
}
