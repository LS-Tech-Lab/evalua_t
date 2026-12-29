import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import Cargando from './Cargando';
import { IconoMostrarBarra, IconoOcultarBarra, IconoPantallaCompleta, IconoVolver } from './Iconos';
import type { PaseClase } from '../lib/tipos';

/**
 * Marco de la plataforma alrededor de una clase interactiva.
 * La clase conserva su diseño propio dentro de un recuadro aislado (sandbox: sin la cookie ni el almacenamiento
 * de la plataforma); el marco le pone lo que es de Evalúa‑T: volver al curso, título, avance y pantalla completa.
 * El único punto donde se tocan las dos identidades es la línea de avance, que usa el color de la clase.
 *
 * La clase avisa su diapositiva con postMessage (el puente lo inyecta /api/clase); aquí solo se acepta
 * lo que venga de ese recuadro y se guarda con un pequeño retraso para no saturar al servidor.
 *
 * En el teléfono la barra se esconde sola al pasar de la primera diapositiva (para dejar sitio a la clase) y se
 * vuelve a mostrar con el botón flotante. El tema claro/oscuro de la plataforma se le pasa a la clase.
 */
const CLAVE_AVISO_GIRO = 'aviso-giro-clase';
const esTelefono = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches;
const temaClase = () => (document.documentElement.getAttribute('data-tema') === 'oscuro' ? 'dark' : 'light');

export default function MarcoClase({ cargar, volverA, guardar, vistaDocente = false }: {
  cargar: () => Promise<PaseClase>;
  volverA: (cursoId?: string) => string;
  guardar?: (claseId: string, diapositiva: number, keepalive: boolean) => Promise<unknown>;
  vistaDocente?: boolean;
}) {
  const [datos, setDatos] = useState<PaseClase | null>(null);
  const [error, setError] = useState('');
  const [intento, setIntento] = useState(0);
  const [listo, setListo] = useState(false);
  const [d, setD] = useState(1);
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  const [barraOculta, setBarraOculta] = useState(false);
  const [avisoGiro, setAvisoGiro] = useState(false);

  const marcoRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const guardada = useRef(0);   // última diapositiva que el servidor ya tiene
  const pendiente = useRef(0);  // la que se quiere guardar
  const reloj = useRef<number | undefined>(undefined);
  const inicial = useRef(1);    // diapositiva con la que se abrió
  const guardarRef = useRef(guardar);
  guardarRef.current = guardar;

  const claseId = datos?.clase.id;
  const total = datos?.clase.total_diapositivas ?? 1;
  // La dirección del recuadro NO cambia mientras se navega (cambiarla recargaría la clase): se fija al abrir.
  const origen = useMemo(
    () => (datos ? `/api/clase?p=${encodeURIComponent(datos.pase)}#${datos.clase.diapositiva}` : ''),
    [datos],
  );

  useEffect(() => {
    let vivo = true;
    setDatos(null); setError(''); setListo(false);
    cargar()
      .then((r) => {
        if (!vivo) return;
        guardada.current = r.clase.diapositiva;
        pendiente.current = r.clase.diapositiva;
        inicial.current = r.clase.diapositiva;
        setBarraOculta(false);
        setD(r.clase.diapositiva);
        setDatos(r);
      })
      .catch((e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : 'No se pudo abrir la clase.'); });
    return () => { vivo = false; };
  }, [cargar, intento]);

  const volcar = useCallback((keepalive: boolean) => {
    window.clearTimeout(reloj.current);
    const g = guardarRef.current;
    const n = pendiente.current;
    if (!g || !claseId || n === guardada.current) return;
    guardada.current = n;
    // Si falla, se reintenta con el próximo cambio de diapositiva.
    g(claseId, n, keepalive).catch(() => { guardada.current = 0; });
  }, [claseId]);

  useEffect(() => {
    function alMensaje(e: MessageEvent) {
      if (e.source !== iframeRef.current?.contentWindow) return;   // solo lo que viene del recuadro de la clase
      const m = e.data as { plataforma?: unknown; tipo?: unknown; d?: unknown } | null;
      if (!m || m.plataforma !== 'clase' || m.tipo !== 'avance') return;
      const n = Number(m.d);
      if (!Number.isInteger(n) || n < 1) return;
      const dia = Math.min(n, total);
      setD(dia);
      if (dia !== inicial.current && esTelefono()) setBarraOculta(true);   // empezó a navegar: más sitio para la clase
      pendiente.current = dia;
      window.clearTimeout(reloj.current);
      reloj.current = window.setTimeout(() => volcar(false), 2500);
    }
    window.addEventListener('message', alMensaje);
    return () => window.removeEventListener('message', alMensaje);
  }, [total, volcar]);

  // Al salir (cerrar, ocultar la pestaña o cambiar de pantalla) se guarda lo pendiente.
  useEffect(() => {
    const alOcultar = () => { if (document.visibilityState === 'hidden') volcar(true); };
    const alSalir = () => volcar(true);
    document.addEventListener('visibilitychange', alOcultar);
    window.addEventListener('pagehide', alSalir);
    return () => {
      document.removeEventListener('visibilitychange', alOcultar);
      window.removeEventListener('pagehide', alSalir);
      volcar(true);
    };
  }, [volcar]);

  // Tema de la plataforma -> clase (al abrir y cada vez que cambie).
  const enviarTema = useCallback(() => {
    iframeRef.current?.contentWindow?.postMessage({ plataforma: 'tema', valor: temaClase() }, '*');
  }, []);
  useEffect(() => {
    const ob = new MutationObserver(enviarTema);
    ob.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
    return () => ob.disconnect();
  }, [enviarTema]);

  // Aviso (una sola vez) de que algunas diapositivas se ven mejor con el teléfono en horizontal.
  useEffect(() => {
    if (!listo || !esTelefono() || !window.matchMedia('(orientation: portrait)').matches) return;
    try { if (localStorage.getItem(CLAVE_AVISO_GIRO)) return; } catch { /* sin almacenamiento: se muestra igual */ }
    setAvisoGiro(true);
    const t = window.setTimeout(() => setAvisoGiro(false), 8000);
    return () => window.clearTimeout(t);
  }, [listo]);
  function cerrarAvisoGiro() {
    setAvisoGiro(false);
    try { localStorage.setItem(CLAVE_AVISO_GIRO, '1'); } catch { /* nada */ }
    iframeRef.current?.focus();
  }

  useEffect(() => {
    const cambio = () => {
      const completa = document.fullscreenElement === marcoRef.current;
      setPantallaCompleta(completa);
      if (completa) iframeRef.current?.focus(); // para que las flechas pasen las diapositivas
    };
    document.addEventListener('fullscreenchange', cambio);
    return () => document.removeEventListener('fullscreenchange', cambio);
  }, []);

  function alternarPantallaCompleta() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void marcoRef.current?.requestFullscreen?.().catch(() => undefined);
  }

  const estilo = { '--clase': datos?.clase.color ?? 'var(--uni)' } as CSSProperties;
  const titulo = datos?.clase.titulo ?? 'Clase';

  return (
    <div className="marco-clase" ref={marcoRef} style={estilo}>
      <h1 className="solo-lectores">{titulo}</h1>
      {barraOculta ? (
        <button type="button" className="marco-tira" onClick={() => setBarraOculta(false)} aria-label="Mostrar la barra superior">
          <IconoMostrarBarra />
        </button>
      ) : (
      <header className="marco-barra">
        <Link className="marco-volver" to={volverA(datos?.clase.curso_id)}><IconoVolver /><span>Unidad curricular</span></Link>
        <div className="marco-titulo">
          <strong>{titulo}</strong>
          {vistaDocente && <span className="marco-vista">Vista del docente</span>}
        </div>
        {datos && <span className="marco-contador" aria-hidden="true">{d} / {total}</span>}
        <button type="button" className="marco-ocultar" onClick={() => setBarraOculta(true)} aria-label="Ocultar la barra superior">
          <IconoOcultarBarra />
        </button>
        {typeof document !== 'undefined' && document.fullscreenEnabled && (
          <button type="button" className="chico marco-pc" onClick={alternarPantallaCompleta} aria-pressed={pantallaCompleta}>
            <IconoPantallaCompleta /><span>{pantallaCompleta ? 'Salir' : 'Pantalla completa'}</span>
          </button>
        )}
      </header>
      )}
      <div className="marco-progreso" role="progressbar" aria-label="Avance de la clase" aria-valuemin={1} aria-valuemax={total} aria-valuenow={d} aria-valuetext={`Diapositiva ${d} de ${total}`}>
        <i style={{ width: `${datos ? Math.round((d / total) * 100) : 0}%` }} />
      </div>
      <div className="marco-escenario">
        {error ? (
          <div className="marco-estado" role="alert">
            <strong>No se pudo abrir la clase</strong>
            <p>{error}</p>
            <div className="acciones">
              <button type="button" className="primario" onClick={() => setIntento((n) => n + 1)}>Intentar de nuevo</button>
              <Link className="boton" to={volverA()}>Volver a la unidad curricular</Link>
            </div>
          </div>
        ) : !datos ? (
          <div className="marco-estado"><Cargando /></div>
        ) : (
          <>
            <iframe
              ref={iframeRef}
              title={`Clase: ${datos.clase.titulo}`}
              src={origen}
              sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
              allow="fullscreen"
              referrerPolicy="no-referrer"
              onLoad={() => { setListo(true); enviarTema(); iframeRef.current?.focus(); }}
            />
            {!listo && (
              <div className="marco-estado" aria-live="polite">
                <strong className="marco-estado-titulo">{datos.clase.titulo}</strong>
                <div className="marco-esqueleto" aria-hidden="true"><i /><i /><i /></div>
                <p>Abriendo la clase…</p>
              </div>
            )}
            {avisoGiro && (
              <div className="marco-aviso" role="status">
                <span>Algunas diapositivas se ven mejor con el teléfono en horizontal.</span>
                <button type="button" onClick={cerrarAvisoGiro} aria-label="Cerrar aviso">Entendido</button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
