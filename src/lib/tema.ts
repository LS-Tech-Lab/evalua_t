import { useCallback, useEffect, useState } from 'react';

export type Tema = 'claro' | 'oscuro';

function actual(): Tema {
  return document.documentElement.getAttribute('data-tema') === 'oscuro' ? 'oscuro' : 'claro';
}

/** Tema de la interfaz. Se guarda en este navegador; si nunca se eligió, sigue al sistema. */
export function useTema(): { tema: Tema; alternar: () => void } {
  const [tema, setTema] = useState<Tema>(actual);

  // Si la persona nunca eligió, acompaña los cambios del sistema.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const alCambiar = () => {
      let guardado: string | null = null;
      try { guardado = localStorage.getItem('tema'); } catch { /* ignorar */ }
      if (guardado === 'claro' || guardado === 'oscuro') return;
      const t: Tema = mq.matches ? 'oscuro' : 'claro';
      document.documentElement.setAttribute('data-tema', t);
      setTema(t);
    };
    mq.addEventListener('change', alCambiar);
    return () => mq.removeEventListener('change', alCambiar);
  }, []);

  const alternar = useCallback(() => {
    const nuevo: Tema = actual() === 'oscuro' ? 'claro' : 'oscuro';
    document.documentElement.setAttribute('data-tema', nuevo);
    try { localStorage.setItem('tema', nuevo); } catch { /* sin almacenamiento: vale solo por esta visita */ }
    setTema(nuevo);
  }, []);

  return { tema, alternar };
}
