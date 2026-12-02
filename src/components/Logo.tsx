/**
 * Marca Evalúa-T. Se dibujan las dos versiones (para fondo claro y para fondo oscuro) y el CSS muestra la que
 * corresponde al tema activo (data-tema en <html>), así no hay parpadeo al cambiar de tema.
 * `sobreOscuro` fuerza la versión para fondo oscuro (por ejemplo sobre una banda azul marino, aunque el tema sea claro).
 * `solo` muestra únicamente el ícono (la T con la palomita); sin `solo`, el logo completo con el nombre.
 */
export default function Logo({ solo = false, sobreOscuro = false, className = '' }: { solo?: boolean; sobreOscuro?: boolean; className?: string }) {
  const base = solo ? '/marca/icono' : '/marca/logo';
  return (
    <span className={`logo ${solo ? 'logo-icono' : 'logo-completo'}${sobreOscuro ? ' sobre-oscuro' : ''} ${className}`.trim()}>
      <img className="claro" src={`${base}-claro.svg`} alt="Evalúa-T" />
      <img className="oscuro" src={`${base}-oscuro.svg`} alt="Evalúa-T" />
    </span>
  );
}
