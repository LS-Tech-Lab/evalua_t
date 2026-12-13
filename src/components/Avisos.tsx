import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

/* Avisos flotantes (toasts). Siempre se ven en pantalla, sin importar cuánto se haya bajado la página.
   - Los de éxito se van solos (5 s). Los de error duran más (12 s) y se pueden cerrar.
   - Se pausan al pasar el mouse o al enfocarlos con el teclado.
   - Los de error se anuncian como alerta; los demás, como estado (lectores de pantalla). */

export type TipoAviso = 'ok' | 'error' | 'info' | 'alerta';

export interface OpcionesAviso {
  titulo?: string;
  /** Milisegundos hasta que se cierra solo. 0 = no se cierra solo. */
  duracion?: number;
  accion?: { texto: string; alHacerClic: () => void };
}

interface Aviso extends OpcionesAviso {
  id: number;
  tipo: TipoAviso;
  texto: string;
}

interface Ctx {
  mostrar: (tipo: TipoAviso, texto: string, op?: OpcionesAviso) => number;
  cerrar: (id: number) => void;
}

const Contexto = createContext<Ctx | null>(null);

const DURACION: Record<TipoAviso, number> = { ok: 5000, info: 6000, alerta: 9000, error: 12000 };
const TITULO: Record<TipoAviso, string> = { ok: 'Listo', info: 'Aviso', alerta: 'Atención', error: 'No se pudo' };
const MAXIMO = 4;

let contador = 0;

export function AvisosProvider({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<Aviso[]>([]);

  const cerrar = useCallback((id: number) => setLista((l) => l.filter((a) => a.id !== id)), []);

  const mostrar = useCallback((tipo: TipoAviso, texto: string, op: OpcionesAviso = {}) => {
    const limpio = texto.trim();
    if (!limpio) return -1;
    const id = ++contador;
    setLista((l) => {
      // Si ya hay uno igual, se reemplaza por el nuevo (reinicia el tiempo) en vez de apilar copias.
      const sin = l.filter((a) => !(a.tipo === tipo && a.texto === limpio));
      return [...sin, { id, tipo, texto: limpio, ...op }].slice(-MAXIMO);
    });
    return id;
  }, []);

  const valor = useMemo(() => ({ mostrar, cerrar }), [mostrar, cerrar]);

  return (
    <Contexto.Provider value={valor}>
      {children}
      <div className="avisos-flotantes" role="region" aria-label="Notificaciones">
        {lista.map((a) => <TarjetaAviso key={a.id} aviso={a} alCerrar={() => cerrar(a.id)} />)}
      </div>
    </Contexto.Provider>
  );
}

function Icono({ tipo }: { tipo: TipoAviso }) {
  const props = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (tipo === 'ok') return <svg {...props}><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.8 2.8L16 9.5" /></svg>;
  if (tipo === 'error') return <svg {...props}><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.6v.01" /></svg>;
  if (tipo === 'alerta') return <svg {...props}><path d="M12 3.5 2.8 19.5h18.4L12 3.5Z" /><path d="M12 10v4.5M12 17.4v.01" /></svg>;
  return <svg {...props}><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.9v.01" /></svg>;
}

function TarjetaAviso({ aviso, alCerrar }: { aviso: Aviso; alCerrar: () => void }) {
  const duracion = aviso.duracion ?? DURACION[aviso.tipo];
  const [pausado, setPausado] = useState(false);
  const restante = useRef(duracion);
  const inicio = useRef(0);

  useEffect(() => {
    if (duracion <= 0 || pausado) return;
    inicio.current = Date.now();
    const t = window.setTimeout(alCerrar, restante.current);
    return () => {
      window.clearTimeout(t);
      restante.current = Math.max(1500, restante.current - (Date.now() - inicio.current));
    };
  }, [pausado, duracion, alCerrar]);

  const esError = aviso.tipo === 'error';
  return (
    <div
      className={`aviso-flotante aviso-${aviso.tipo}${pausado ? ' pausado' : ''}`}
      role={esError ? 'alert' : 'status'}
      aria-live={esError ? 'assertive' : 'polite'}
      onMouseEnter={() => setPausado(true)}
      onMouseLeave={() => setPausado(false)}
      onFocus={() => setPausado(true)}
      onBlur={() => setPausado(false)}
    >
      <span className="aviso-icono"><Icono tipo={aviso.tipo} /></span>
      <div className="aviso-cuerpo">
        <strong>{aviso.titulo ?? TITULO[aviso.tipo]}</strong>
        <span>{aviso.texto}</span>
        {aviso.accion && (
          <button type="button" className="aviso-accion" onClick={() => { aviso.accion!.alHacerClic(); alCerrar(); }}>
            {aviso.accion.texto}
          </button>
        )}
      </div>
      <button type="button" className="aviso-cerrar" onClick={alCerrar} aria-label="Cerrar aviso">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
      {duracion > 0 && <span className="aviso-barra" style={{ animationDuration: `${duracion}ms` }} aria-hidden="true" />}
    </div>
  );
}

export function useAvisos(): Ctx {
  const c = useContext(Contexto);
  if (!c) throw new Error('useAvisos debe usarse dentro de <AvisosProvider>');
  return c;
}

/** Muestra el texto como aviso flotante cada vez que cambia (y no está vacío). No pinta nada en la página.
 *  Sirve para los mensajes que ya viven en el estado de cada pantalla: <Mensaje tipo="error" texto={error} /> */
export function Mensaje({ tipo, texto, titulo }: { tipo: TipoAviso; texto?: string | null; titulo?: string }) {
  const { mostrar } = useAvisos();
  useEffect(() => {
    if (texto) mostrar(tipo, texto, { titulo });
  }, [texto, tipo, titulo, mostrar]);
  return null;
}
