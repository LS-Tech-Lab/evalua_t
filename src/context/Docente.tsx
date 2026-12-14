import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';

type Estado = {
  cargando: boolean;
  /** Hay sesión Y el segundo factor ya se verificó (aal2). Sin esto, la base no devuelve nada. */
  autorizado: boolean;
  correo: string | null;
  refrescar: () => Promise<void>;
  salir: () => Promise<void>;
};

const Ctx = createContext<Estado | null>(null);

export function DocenteProvider({ children }: { children: ReactNode }) {
  const [cargando, setCargando] = useState(true);
  const [autorizado, setAutorizado] = useState(false);
  const [correo, setCorreo] = useState<string | null>(null);

  const refrescar = useCallback(async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setAutorizado(false);
        setCorreo(null);
      } else {
        const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        setAutorizado(aal?.currentLevel === 'aal2');
        setCorreo(data.session.user.email ?? null);
      }
    } catch {
      // Sin red: se conserva lo último que se sabía (al abrir, nada: pasa a la pantalla de ingreso) en vez de un spinner eterno
      // o de sacar al docente de su sesión por un fallo pasajero.
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void refrescar();
    const { data } = supabase.auth.onAuthStateChange(() => void refrescar());
    return () => data.subscription.unsubscribe();
  }, [refrescar]);

  const salir = useCallback(async () => {
    await supabase.auth.signOut();
    await refrescar();
  }, [refrescar]);

  const valor = useMemo(() => ({ cargando, autorizado, correo, refrescar, salir }), [cargando, autorizado, correo, refrescar, salir]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useDocente(): Estado {
  const v = useContext(Ctx);
  if (!v) throw new Error('useDocente fuera de DocenteProvider');
  return v;
}
