import type { ReactNode } from 'react';

/** Ayuda corta y plegada junto a lo complejo: se abre solo si el docente la necesita (no estorba a quien ya sabe). */
export default function AyudaBreve({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="ayuda-breve">
      <summary>{titulo}</summary>
      <div className="ayuda-cuerpo">{children}</div>
    </details>
  );
}
