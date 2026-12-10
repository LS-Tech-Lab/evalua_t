import { useCallback, useState } from 'react';

export type TamanoTexto = 'normal' | 'grande' | 'enorme';
export const TAMANOS: Record<TamanoTexto, string> = { normal: 'Normal', grande: 'Grande', enorme: 'Muy grande' };

const h = () => document.documentElement;

export function tamanoActual(): TamanoTexto {
  const v = h().getAttribute('data-texto');
  return v === 'grande' || v === 'enorme' ? v : 'normal';
}
export const contrasteActual = (): boolean => h().getAttribute('data-contraste') === 'alto';

function guardar(clave: string, valor: string) {
  try { localStorage.setItem(clave, valor); } catch { /* sin almacenamiento: vale solo por esta visita */ }
}

/** Ajustes de lectura (tamaño de texto y alto contraste). Se guardan en este navegador; public/tema.js los aplica antes de pintar. */
export function useAjustes() {
  const [tamano, setTamano] = useState<TamanoTexto>(tamanoActual);
  const [alto, setAlto] = useState<boolean>(contrasteActual);

  const elegirTamano = useCallback((t: TamanoTexto) => {
    h().setAttribute('data-texto', t);
    guardar('texto', t);
    setTamano(t);
  }, []);
  const fijarContraste = useCallback((v: boolean) => {
    if (v) h().setAttribute('data-contraste', 'alto'); else h().removeAttribute('data-contraste');
    guardar('contraste', v ? 'alto' : 'normal');   // «normal» explícito: gana sobre la preferencia del sistema
    setAlto(v);
  }, []);
  const restablecer = useCallback(() => {
    h().setAttribute('data-texto', 'normal'); guardar('texto', 'normal'); setTamano('normal');
    h().removeAttribute('data-contraste'); guardar('contraste', 'normal'); setAlto(false);
  }, []);

  return { tamano, alto, elegirTamano, fijarContraste, restablecer };
}
