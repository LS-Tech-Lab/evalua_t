import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Calculadora from '../../components/Calculadora';
import ResultadoIntento from '../../components/ResultadoIntento';
import { ErrorApi, examenApi, type Respuestas } from '../../lib/api';
import { barajar, semillaDe } from '../../lib/barajar';
import type { Bloqueo, DatosIntento, PreguntaEstudiante, ResultadoIntento as Resultado, ValorRespuesta } from '../../lib/tipos';
import { DIFICULTADES, fecha } from '../../lib/util';
import { avisoNumero } from '../../lib/numero';
import Cargando from '../../components/Cargando';
import { Mensaje } from '../../components/Avisos';
import { esperaReintento, textoGuardado } from '../../lib/reintento';

type Valor = ValorRespuesta;
type Cierre = null | 'enviado' | 'tiempo';

const esOpcion = (p: PreguntaEstudiante) => p.tipo === 'opcion_multiple' || p.tipo === 'verdadero_falso' || p.tipo === 'calculada_opcion';
const respondida = (p: PreguntaEstudiante, v?: Valor) => (esOpcion(p) ? Boolean(v?.opcion) : Boolean(v?.texto?.trim()));

function reloj(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`;
}

// Copia en el teléfono: si se cae la señal o se cierra la pestaña, no se pierde nada.
const claveResp = (id: string) => `ev:resp:${id}`;
const claveEnvio = (id: string) => `ev:envio:${id}`;
const leerLocal = <T,>(k: string): T | null => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : null; } catch { return null; } };
const escribirLocal = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento: se sigue sin copia */ } };
const borrarLocal = (k: string) => { try { localStorage.removeItem(k); } catch { /* nada */ } };
const claveSalida = (id: string) => `ev:salida:${id}`;   // salida que aún no llegó al servidor (sin señal)
const clavePos = (id: string) => `ev:pos:${id}`;         // pregunta en la que iba (para retomar tras recargar)
const claveMarcas = (id: string) => `ev:marc:${id}`;     // preguntas marcadas para revisar

/** Un caso o una consigna con varios puntos se lee como texto, no como titular. */
const esLargo = (texto: string) => texto.length > 160 || texto.includes('\n');

export default function RendirExamen() {
  const { intentoId = '' } = useParams<{ intentoId: string }>();
  const navegar = useNavigate();

  const [datos, setDatos] = useState<DatosIntento | null>(null);
  const [error, setError] = useState('');
  const [resp, setResp] = useState<Record<string, Valor>>({});
  const [idx, setIdx] = useState(0);
  const [marcadas, setMarcadas] = useState<string[]>([]);   // ids de preguntas marcadas para revisar
  const [enLinea, setEnLinea] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [ayuda, setAyuda] = useState(false);
  const [restante, setRestante] = useState<number | null>(null);
  const [anuncio, setAnuncio] = useState('');          // aviso de tiempo (10, 5 y 1 minuto)
  const [guardado, setGuardado] = useState<'nada' | 'guardando' | 'ok' | 'error'>('nada');
  const [confirmando, setConfirmando] = useState(false);
  const [cierre, setCierre] = useState<Cierre>(null);
  const [enviandoPend, setEnviandoPend] = useState(false);   // el envío no llegó: se reintenta solo
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [sinResultado, setSinResultado] = useState(false);
  const [comprobante, setComprobante] = useState<{ hora: number; respondidas: number; total: number } | null>(null);   // lo que el estudiante ve al terminar
  const [bloqueo, setBloqueo] = useState<Bloqueo>({ salidas: 0, maximo_salidas: 1, bloqueado: false, pendiente_justificacion: false });
  const [textoJust, setTextoJust] = useState('');
  const [errorJust, setErrorJust] = useState('');
  const [enviandoJust, setEnviandoJust] = useState(false);

  // Estado "de fondo": no provoca renderizados y evita datos viejos dentro de los temporizadores.
  const respRef = useRef<Record<string, Valor>>({});
  const sucios = useRef<Set<string>>(new Set());
  const offset = useRef(0);           // reloj del servidor - reloj del teléfono
  const venceMs = useRef(0);
  const finalizando = useRef(false);
  const umbralAvisado = useRef<number | null>(null);   // último aviso de tiempo ya dado (en minutos)
  const vivo = useRef<{ idx: number; preguntas: PreguntaEstudiante[]; activo: boolean; cambiar: (id: string, v: Valor) => void; marcar: (id: string) => void; revisar: () => void; ayuda: () => void }>({ idx: 0, preguntas: [], activo: false, cambiar: () => {}, marcar: () => {}, revisar: () => {}, ayuda: () => {} });
  const debounce = useRef<ReturnType<typeof setTimeout>>();
  const dialogo = useRef<HTMLDialogElement>(null);
  const dlgJust = useRef<HTMLDialogElement>(null);
  const dlgAyuda = useRef<HTMLDialogElement>(null);
  const guardarRef = useRef<() => Promise<void>>(async () => {});
  const reintento = useRef<ReturnType<typeof setTimeout>>();
  const enVuelo = useRef(false);          // un solo guardado a la vez
  const fallos = useRef(0);               // guardados seguidos que fallaron (para la espera creciente)
  const bloqueoRef = useRef<Bloqueo>(bloqueo);
  const salidaEnVuelo = useRef(false);   // evita avisar dos veces la misma salida
  const [sinCopia, setSinCopia] = useState(false);          // el docente bloqueó copiar y pegar en este examen
  const [avisoCopia, setAvisoCopia] = useState('');
  const ultimoCopia = useRef<Record<string, number>>({});

  // ------------------------------------------------------------- carga
  useEffect(() => {
    examenApi.intento(intentoId).then((d) => {
      if (d.estado !== 'en_curso') { borrarLocal(claveResp(intentoId)); borrarLocal(claveEnvio(intentoId)); borrarLocal(clavePos(intentoId)); borrarLocal(claveMarcas(intentoId)); setCierre('enviado'); setDatos(d); return; }
      offset.current = Date.parse(d.ahora) - Date.now();
      venceMs.current = Date.parse(d.vence_en);
      // Lo guardado en el teléfono es lo más reciente que escribió este estudiante: gana sobre lo del servidor.
      const local = leerLocal<Record<string, Valor>>(claveResp(intentoId)) ?? {};
      const mezcla = { ...(d.respuestas ?? {}), ...local };
      for (const id of Object.keys(local)) if (JSON.stringify(local[id]) !== JSON.stringify(d.respuestas?.[id])) sucios.current.add(id);
      respRef.current = mezcla;
      setResp(mezcla);
      setRestante(venceMs.current - (Date.now() + offset.current));
      const pos = leerLocal<number>(clavePos(intentoId));
      if (typeof pos === 'number' && Number.isInteger(pos) && pos > 0) setIdx(Math.min(pos, Math.max(0, d.preguntas.length - 1)));
      const marc = leerLocal<string[]>(claveMarcas(intentoId));
      if (Array.isArray(marc)) setMarcadas(marc.filter((x) => typeof x === 'string' && d.preguntas.some((q) => q.id === x)));
      setDatos(d);
      if (d.bloqueo) { bloqueoRef.current = d.bloqueo; setBloqueo(d.bloqueo); }
      if (leerLocal(claveEnvio(intentoId))) setEnviandoPend(true);
    }).catch((e) => {
      if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true });
      else setError(e instanceof Error ? e.message : 'No se pudo abrir el examen.');
    });
  }, [intentoId, navegar]);

  // Orden estable (misma semilla = mismo orden al retomar). Con secciones, las preguntas quedan agrupadas por sección.
  const preguntas = useMemo(() => {
    if (!datos) return [];
    const mezclarOpc = (p: PreguntaEstudiante) =>
      datos.aleatorio_opciones && (p.tipo === 'opcion_multiple' || p.tipo === 'calculada_opcion') ? barajar(p.opciones, semillaDe(datos.semilla, p.id)) : p.opciones;
    const ordenar = (lista: PreguntaEstudiante[], sem: number) => (datos.aleatorio_preguntas ? barajar(lista, sem) : lista);

    let base: PreguntaEstudiante[];
    if (datos.secciones.length === 0) base = ordenar(datos.preguntas, datos.semilla);
    else {
      const ids = datos.secciones.map((s) => s.id);
      base = [
        ...datos.secciones.flatMap((s) => ordenar(datos.preguntas.filter((p) => p.seccion === s.id), semillaDe(datos.semilla, s.id))),
        ...datos.preguntas.filter((p) => !p.seccion || !ids.includes(p.seccion)),
      ];
    }
    return base.map((p) => ({ ...p, opciones: mezclarOpc(p) }));
  }, [datos]);

  // Secciones que realmente tienen preguntas, en orden.
  const secciones = useMemo(() => {
    if (!datos) return [];
    return datos.secciones.filter((s) => preguntas.some((p) => p.seccion === s.id));
  }, [datos, preguntas]);

  // Si la consulta falla, no se bloquea nada (el examen nunca queda trabado por esto).
  useEffect(() => {
    let vivo = true;
    examenApi.integridad(intentoId).then((r) => { if (vivo) setSinCopia(r.bloquear_copia_pega === true); }).catch(() => { /* sin bloqueo */ });
    return () => { vivo = false; };
  }, [intentoId]);

  /** Copiar, cortar o pegar en las respuestas: se impide y se anota (una vez cada 3 s por tipo). */
  const frenarCopia = useCallback((tipo: 'copia' | 'pegado' | 'corte') => (ev: { preventDefault: () => void }) => {
    if (!sinCopia) return;
    ev.preventDefault();
    setAvisoCopia('En este examen no se puede copiar ni pegar.');
    const ahora = Date.now();
    if (ahora - (ultimoCopia.current[tipo] ?? 0) < 3000) return;
    ultimoCopia.current[tipo] = ahora;
    examenApi.evento(intentoId, tipo).catch(() => { /* sin señal: se pierde la anotación, no el bloqueo */ });
  }, [sinCopia, intentoId]);

  // ------------------------------------------------- salidas y bloqueo
  const aplicarBloqueo = useCallback((estado: number) => {
    const nuevo = { ...bloqueoRef.current, bloqueado: estado === 423 ? true : bloqueoRef.current.bloqueado, pendiente_justificacion: estado === 428 ? true : bloqueoRef.current.pendiente_justificacion };
    bloqueoRef.current = nuevo; setBloqueo(nuevo);
  }, []);

  /** Avisa al servidor que salió de la página. Si no hay señal, queda anotado y se reenvía al volver. */
  const avisarSalida = useCallback(async () => {
    if (finalizando.current || bloqueoRef.current.bloqueado || salidaEnVuelo.current) return;
    salidaEnVuelo.current = true;
    escribirLocal(claveSalida(intentoId), Date.now());
    try {
      const r = await examenApi.salida(intentoId);
      borrarLocal(claveSalida(intentoId));
      if (r.estado === 'ignorada') return;
      const nuevo = { ...bloqueoRef.current, salidas: r.salidas, bloqueado: r.estado === 'bloqueado', pendiente_justificacion: r.estado === 'justificar' };
      bloqueoRef.current = nuevo; setBloqueo(nuevo);
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true });
      else if (e instanceof ErrorApi && (e.estado === 409 || e.estado === 404)) borrarLocal(claveSalida(intentoId));   // ya enviado
      /* sin conexión: queda anotado */
    } finally { salidaEnVuelo.current = false; }
  }, [intentoId, navegar]);

  // ------------------------------------------------------------ guardar
  const guardar = useCallback(async () => {
    if (finalizando.current || sucios.current.size === 0 || enVuelo.current) return;
    enVuelo.current = true;
    clearTimeout(reintento.current);
    const enviados: Respuestas = [...sucios.current].map((id) => ({ pregunta: id, valor: respRef.current[id] }));
    setGuardado('guardando');
    try {
      const r = await examenApi.guardar(intentoId, enviados);
      offset.current = Date.parse(r.ahora) - Date.now();
      fallos.current = 0;
      for (const x of enviados) if (respRef.current[x.pregunta] === x.valor) sucios.current.delete(x.pregunta);
      setGuardado(sucios.current.size ? 'nada' : 'ok');
      // Si el estudiante escribió mientras se guardaba, queda pendiente: se guarda enseguida.
      if (sucios.current.size > 0) { clearTimeout(debounce.current); debounce.current = setTimeout(() => void guardarRef.current(), 1000); }
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true });
      else if (e instanceof ErrorApi && (e.estado === 423 || e.estado === 428)) { aplicarBloqueo(e.estado); setGuardado('nada'); }
      else if (e instanceof ErrorApi && e.estado === 409) {
        finalizando.current = true;
        setCierre((e as ErrorApi & { tiempoAgotado?: boolean }).tiempoAgotado ? 'tiempo' : 'enviado');
      } else {
        // Sin conexión o error del servidor: lo escrito sigue en el teléfono y se reintenta con espera creciente (1, 2, 4… hasta 30 s).
        setGuardado('error');
        fallos.current += 1;
        reintento.current = setTimeout(() => void guardarRef.current(), esperaReintento(fallos.current));
      }
    } finally { enVuelo.current = false; }
  }, [intentoId, navegar, aplicarBloqueo]);
  guardarRef.current = guardar;

  const finalizar = useCallback(async (porTiempo: boolean) => {
    if (finalizando.current) return;
    finalizando.current = true;
    setConfirmando(false);
    clearTimeout(debounce.current);
    // Si el envío no llega, queda anotado en el teléfono y se reintenta solo.
    escribirLocal(claveEnvio(intentoId), { porTiempo, en: Date.now() });
    const todas: Respuestas = Object.entries(respRef.current).map(([pregunta, valor]) => ({ pregunta, valor }));
    try {
      await examenApi.enviar(intentoId, todas);
      sucios.current.clear();
      borrarLocal(claveEnvio(intentoId)); borrarLocal(claveResp(intentoId)); borrarLocal(clavePos(intentoId)); borrarLocal(claveMarcas(intentoId));
      clearTimeout(reintento.current);
      setEnviandoPend(false); setError('');
      setComprobante({ hora: Date.now(), total: preguntas.length, respondidas: preguntas.filter((q) => respondida(q, respRef.current[q.id])).length });
      setCierre(porTiempo ? 'tiempo' : 'enviado');
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 401) { navegar('/', { replace: true }); return; }
      if (e instanceof ErrorApi && (e.estado === 423 || e.estado === 428)) {
        // No se envió: el examen está bloqueado o falta justificar. Se envía cuando el estudiante lo pida de nuevo.
        borrarLocal(claveEnvio(intentoId)); setEnviandoPend(false); setError(''); finalizando.current = false;
        aplicarBloqueo(e.estado);
        return;
      }
      if (e instanceof ErrorApi && e.estado === 409) { borrarLocal(claveEnvio(intentoId)); setEnviandoPend(false); setCierre('enviado'); return; }
      setEnviandoPend(true);
      setError('El examen aún no llegó al servidor. No cierres esta página: se enviará solo cuando vuelva la señal.');
      finalizando.current = false;
    }
  }, [intentoId, navegar, aplicarBloqueo, preguntas]);

  // Reintento automático del envío pendiente: cada 6 s y apenas vuelve la conexión.
  useEffect(() => {
    if (!enviandoPend || cierre) return;
    const intentar = () => void finalizar(Boolean(leerLocal<{ porTiempo?: boolean }>(claveEnvio(intentoId))?.porTiempo));
    const t = setInterval(intentar, 6000);
    window.addEventListener('online', intentar);
    intentar();
    return () => { clearInterval(t); window.removeEventListener('online', intentar); };
  }, [enviandoPend, cierre, finalizar, intentoId]);

  // ------------------------------------------------------- temporizador
  useEffect(() => {
    if (!datos || cierre) return;
    const t = setInterval(() => {
      const rest = venceMs.current - (Date.now() + offset.current);
      setRestante(rest);
      // Aviso al cruzar 10, 5 y 1 minuto. En la primera lectura solo se anota dónde está, para no avisar de lo ya pasado.
      const cruzado = [1, 5, 10].find((m) => rest <= m * 60000);
      if (umbralAvisado.current === null) umbralAvisado.current = cruzado ?? 99;
      else if (cruzado !== undefined && cruzado < umbralAvisado.current && rest > 0) {
        umbralAvisado.current = cruzado;
        setAnuncio(cruzado === 1 ? 'Te queda 1 minuto. Revisa y envía tu examen.' : `Te quedan ${cruzado} minutos.`);
      }
      if (rest <= 0) void finalizar(true);
    }, 1000);
    return () => clearInterval(t);
  }, [datos, cierre, finalizar]);

  useEffect(() => {
    if (!anuncio) return;
    const t = setTimeout(() => setAnuncio(''), 12000);
    return () => clearTimeout(t);
  }, [anuncio]);

  // Guardado periódico (30 s), al ocultar la pantalla, y aviso al intentar salir con cambios sin guardar
  useEffect(() => {
    if (!datos || cierre) return;
    const cada = setInterval(() => void guardar(), 30_000);
    const oculto = () => { if (document.visibilityState === 'hidden') void guardar(); else { fallos.current = 0; void guardar(); } };   // al recuperar el foco se reintenta ya
    const conectado = () => { setEnLinea(true); fallos.current = 0; void guardar(); };
    const desconectado = () => setEnLinea(false);
    const salir = (ev: BeforeUnloadEvent) => { if (sucios.current.size > 0 || enviandoPend) { ev.preventDefault(); ev.returnValue = ''; } };
    document.addEventListener('visibilitychange', oculto);
    window.addEventListener('beforeunload', salir);
    window.addEventListener('online', conectado);
    window.addEventListener('offline', desconectado);
    return () => {
      clearInterval(cada);
      document.removeEventListener('visibilitychange', oculto); window.removeEventListener('beforeunload', salir);
      window.removeEventListener('online', conectado); window.removeEventListener('offline', desconectado);
    };
  }, [datos, cierre, guardar, enviandoPend]);

  useEffect(() => () => clearTimeout(reintento.current), []);

  // Salir de la página: pestaña oculta o ventana sin foco. Al volver, se reenvía lo que no llegó.
  useEffect(() => {
    if (!datos || cierre) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const alOcultar = () => { if (document.visibilityState === 'hidden') void avisarSalida(); };
    // En celulares y tabletas la ventana pierde el foco sin que el estudiante salga (barra de notificaciones,
    // pantalla dividida, menú de compartir, teclado). Allí solo cuenta cuando la pestaña queda oculta.
    const tactil = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const alPerderFoco = () => {
      if (tactil) return;
      clearTimeout(t);
      t = setTimeout(() => { if (!document.hasFocus()) void avisarSalida(); }, 300);
    };
    const alVolver = () => { if (document.visibilityState === 'visible' && leerLocal(claveSalida(intentoId))) void avisarSalida(); };
    document.addEventListener('visibilitychange', alOcultar);
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('blur', alPerderFoco);
    window.addEventListener('online', alVolver);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', alOcultar);
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('blur', alPerderFoco);
      window.removeEventListener('online', alVolver);
    };
  }, [datos, cierre, avisarSalida, intentoId]);

  // Bloqueado: se consulta cada 8 s si el profesor ya lo desbloqueó (o si el tiempo se acabó).
  useEffect(() => {
    if (!bloqueo.bloqueado || cierre) return;
    const t = setInterval(() => {
      examenApi.intento(intentoId).then((d) => {
        if (d.estado !== 'en_curso') { setCierre('enviado'); return; }
        if (d.bloqueo) { bloqueoRef.current = d.bloqueo; setBloqueo(d.bloqueo); }
      }).catch((e) => { if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true }); });
    }, 8000);
    return () => clearInterval(t);
  }, [bloqueo.bloqueado, cierre, intentoId, navegar]);

  // Recuerda en qué pregunta iba y cuáles marcó, para retomar igual si recarga la página.
  useEffect(() => { if (datos && !cierre) escribirLocal(clavePos(intentoId), idx); }, [idx, datos, cierre, intentoId]);
  useEffect(() => { if (datos && !cierre) escribirLocal(claveMarcas(intentoId), marcadas); }, [marcadas, datos, cierre, intentoId]);

  const alternarMarca = useCallback((id: string) => {
    setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  }, []);

  // Ventana de ayuda de atajos (el <dialog> ya maneja Esc y el foco).
  useEffect(() => {
    const d = dlgAyuda.current;
    if (!d) return;
    if (ayuda && !d.open) d.showModal();
    if (!ayuda && d.open) d.close();
  }, [ayuda]);

  // Ventana de justificación: no se puede cerrar sin escribirla.
  useEffect(() => {
    const d = dlgJust.current;
    if (!d) return;
    const abrir = bloqueo.pendiente_justificacion && !bloqueo.bloqueado && !cierre;
    if (abrir && !d.open) d.showModal();
    if (!abrir && d.open) d.close();
  }, [bloqueo.pendiente_justificacion, bloqueo.bloqueado, cierre, datos]);

  async function enviarJustificacion() {
    const t = textoJust.trim();
    if (t.length < 10) { setErrorJust('Escribe al menos 10 caracteres.'); return; }
    setEnviandoJust(true); setErrorJust('');
    try {
      await examenApi.justificar(intentoId, t);
      const nuevo = { ...bloqueoRef.current, pendiente_justificacion: false };
      bloqueoRef.current = nuevo; setBloqueo(nuevo); setTextoJust('');
      void guardar();
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 423) aplicarBloqueo(423);
      else setErrorJust(e instanceof Error ? e.message : 'No se pudo enviar. Intenta de nuevo.');
    } finally { setEnviandoJust(false); }
  }

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (confirmando && !d.open) d.showModal();
    if (!confirmando && d.open) d.close();
  }, [confirmando]);

  // Al entregar: pide el resultado (la base decide qué mostrar).
  useEffect(() => {
    if (!cierre || resultado || sinResultado) return;
    examenApi.resultado(intentoId).then(setResultado).catch((e) => {
      if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true });
      else setSinResultado(true);
    });
  }, [cierre, resultado, sinResultado, intentoId, navegar]);

  function cambiar(id: string, parcial: Valor) {
    const nuevo = { ...respRef.current[id], ...parcial };
    // Al cambiar de opción se conserva lo que escribió como justificación.
    respRef.current = { ...respRef.current, [id]: nuevo };
    sucios.current.add(id);
    escribirLocal(claveResp(intentoId), respRef.current);
    setResp(respRef.current);
    setGuardado('nada');
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => void guardar(), 3000);
  }

  // Atajos de teclado (computadora): ← → cambian de pregunta; A–D o 1–4 eligen la opción. No actúan al escribir ni con otra ventana abierta.
  vivo.current = {
    idx, preguntas, activo: !!datos && !cierre && !bloqueo.bloqueado, cambiar,
    marcar: alternarMarca,
    revisar: () => { void guardar(); setConfirmando(true); },
    ayuda: () => setAyuda(true),
  };
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const v = vivo.current;
      if (!v.activo || e.ctrlKey || e.metaKey || e.altKey || (e.shiftKey && e.key !== '?') || document.querySelector('dialog[open]')) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      const esRadio = el instanceof HTMLInputElement && el.type === 'radio';
      if (el && !esRadio && (el.matches('input, textarea, select, [contenteditable="true"]'))) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        if (esRadio) return;   // en las opciones, las flechas ya mueven la selección
        e.preventDefault();
        setIdx((i) => Math.max(0, Math.min(v.preguntas.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1))));
        return;
      }
      const k = e.key.toLowerCase();
      if (k === '?') { e.preventDefault(); v.ayuda(); return; }
      if (k === 's') { e.preventDefault(); setIdx((i) => Math.min(v.preguntas.length - 1, i + 1)); return; }
      if (k === 'r') { e.preventDefault(); v.revisar(); return; }
      const q = v.preguntas[v.idx];
      if (!q) return;
      if (k === 'm') { e.preventDefault(); v.marcar(q.id); return; }
      if (!esOpcion(q)) return;
      const n = /^[a-d]$/.test(k) ? k.charCodeAt(0) - 97 : /^[1-4]$/.test(k) ? Number(k) - 1 : -1;
      if (n >= 0 && q.opciones[n]) { e.preventDefault(); v.cambiar(q.id, { opcion: q.opciones[n].id }); }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  // ------------------------------------------------------------ pantallas
  if (error && !datos) {
    return <main className="tarjeta-centrada"><p className="error" role="alert">{error}</p><button onClick={() => navegar('/mis-evaluaciones')}>Volver</button></main>;
  }
  if (!datos) return <Cargando pantalla />;

  if (cierre) {
    return (
      <main className="tarjeta-centrada resultado-examen">
        {resultado ? <ResultadoIntento r={resultado} porTiempo={cierre === 'tiempo'} /> : (
          <>
            <h1>{cierre === 'tiempo' ? 'Se acabó el tiempo' : 'Examen enviado'}</h1>
            <p>{sinResultado ? 'Recibimos tus respuestas. Verás tu resultado cuando tu profesor lo publique.' : 'Preparando tu resultado…'}</p>
          </>
        )}
        {comprobante && (
          <dl className="comprobante" aria-label="Comprobante de envío">
            <div><dt>Evaluación</dt><dd>{datos.titulo}</dd></div>
            <div><dt>Enviado</dt><dd>{fecha(new Date(comprobante.hora).toISOString())} <span className="suave">(hora de tu teléfono)</span></dd></div>
            <div><dt>Respondiste</dt><dd>{comprobante.respondidas} de {comprobante.total} {comprobante.total === 1 ? 'pregunta' : 'preguntas'}</dd></div>
          </dl>
        )}
        <button className="primario" onClick={() => navegar('/mis-evaluaciones', { replace: true, state: { aviso: `«${datos.titulo}» enviado.` } })}>
          Volver a mis evaluaciones
        </button>
      </main>
    );
  }

  if (bloqueo.bloqueado) {
    return (
      <main className="tarjeta-centrada bloqueo-examen" role="alert">
        <h1>Tu examen está bloqueado</h1>
        <p>Saliste de la página por segunda vez. Tus respuestas guardadas están a salvo.</p>
        <p><strong>Avisa a tu profesor</strong> para que lo desbloquee. Esta pantalla se actualiza sola.</p>
        <p className="suave">El tiempo del examen sigue corriendo{restante != null ? `: te quedan ${reloj(restante)}` : ''}.</p>
      </main>
    );
  }

  const p = preguntas[idx];
  const sec = p.seccion ? secciones.find((s) => s.id === p.seccion) : undefined;
  const primeraDeSeccion = !!sec && preguntas.findIndex((q) => q.seccion === sec.id) === idx;
  const sinResponder = preguntas.filter((q) => !respondida(q, resp[q.id])).length;
  const hechas = preguntas.length - sinResponder;
  const urgente = restante != null && restante <= 5 * 60 * 1000;
  const listaSin = preguntas.map((q, i) => (respondida(q, resp[q.id]) ? 0 : i + 1)).filter(Boolean);
  const listaMarcadas = preguntas.map((q, i) => (marcadas.includes(q.id) ? i + 1 : 0)).filter(Boolean);

  const resumenSecciones = secciones.map((s) => {
    const qs = preguntas.filter((q) => q.seccion === s.id);
    const primera = qs.findIndex((q) => !respondida(q, resp[q.id]));
    return { s, total: qs.length, hechas: qs.filter((q) => respondida(q, resp[q.id])).length, irA: preguntas.indexOf(qs[primera >= 0 ? primera : 0]) };
  });

  // Justificación en vivo: arma el texto con lo que el estudiante va eligiendo.
  const just = datos.justificacion;
  const textoDe = (clave: string): string | null => {
    const q = preguntas.find((x) => x.clave === clave);
    const v = q && resp[q.id];
    if (!q || !v) return null;
    if (esOpcion(q)) return q.opciones.find((o) => o.id === v.opcion)?.texto ?? null;
    return v.texto?.trim() || null;
  };
  const justListo = !!just && just.requiere.every((c) => textoDe(c) !== null);
  const justTexto = just ? just.texto.replace(/\{([a-z][a-z0-9_]*)\}/g, (m, c: string) => textoDe(c) ?? m) : '';
  const muestraJust = !!just && !!p.clave && just.requiere.includes(p.clave);

  return (
    <main className="examen">
      <header className="barra-examen">
        <div className="titulo-examen">
          <strong>{datos.titulo}</strong>
          <span className={`suave estado-guardado ${!enLinea || guardado === 'error' ? 'problema' : ''}`} role="status" aria-live="polite">
            {textoGuardado(guardado, enLinea)}
          </span>
        </div>
        <div className={`temporizador ${urgente ? 'urgente' : ''}`} role="timer" aria-label="Tiempo restante">
          {restante == null ? '' : reloj(restante)}
        </div>
      </header>
      <p className={anuncio ? 'aviso-tiempo' : 'solo-lectores'} role="status" aria-live="polite">{anuncio}</p>
      {urgente && !anuncio && <p className="aviso-tiempo">Te quedan menos de 5 minutos.</p>}
      <p className={avisoCopia ? 'aviso-tiempo' : 'solo-lectores'} role="status" aria-live="polite">{avisoCopia}</p>
      {/* Lo esencial se lee sin abrir; en el teléfono así la pregunta queda más arriba. */}
      <details className="reglas-examen aviso-salidas">
        <summary><span>Si sales de la página dos veces, tu examen se bloquea.{sinCopia && ' No se puede copiar ni pegar.'} <u>Ver más</u></span></summary>
        <p>Puedes salir de esta página 1 vez si lo justificas al volver. La segunda vez, tu examen se bloquea.</p>
        {sinCopia && <p>En este examen no se puede copiar ni pegar en las respuestas; los intentos quedan anotados.</p>}
      </details>
      {enviandoPend && <p className="aviso-tiempo" role="alert">Enviando tu examen… No cierres esta página: si no hay señal, se enviará solo cuando vuelva.</p>}

      <div className="progreso" role="progressbar" aria-label="Progreso del examen" aria-valuemin={0} aria-valuemax={preguntas.length} aria-valuenow={hechas}>
        <i style={{ width: `${preguntas.length ? (hechas / preguntas.length) * 100 : 0}%` }} />
      </div>
      <p className="suave">{hechas} de {preguntas.length} respondidas</p>
      <p className="suave atajos">Atajos: ← → cambian de pregunta · A, B, C, D eligen la opción · M marca · S siguiente · R revisar · ? ayuda.</p>

      {idx === 0 && datos.instrucciones.trim() && (
        <details className="instrucciones" open><summary>Instrucciones</summary><p>{datos.instrucciones}</p></details>
      )}

      {datos.caso && <details className="instrucciones caso" open><summary>Caso</summary><p>{datos.caso}</p></details>}

      {secciones.length > 1 && (
        <nav className="secciones" aria-label="Secciones">
          {resumenSecciones.map(({ s, total, hechas: h, irA }) => (
            <button key={s.id} onClick={() => setIdx(irA)} aria-current={s.id === p.seccion ? 'step' : undefined}
              className={`${s.id === p.seccion ? 'actual' : ''} ${h === total ? 'hecha' : ''}`}>
              {s.titulo} <span className="mono">{h}/{total}</span>
            </button>
          ))}
        </nav>
      )}

      <nav className="chips-pregunta" aria-label="Preguntas">
        {preguntas.map((q, i) => (
          <button key={q.id} onClick={() => setIdx(i)} aria-current={i === idx ? 'step' : undefined}
            className={`${i === idx ? 'actual' : ''} ${respondida(q, resp[q.id]) ? 'hecha' : ''} ${marcadas.includes(q.id) ? 'marcada' : ''}`}
            aria-label={`Pregunta ${i + 1}, ${respondida(q, resp[q.id]) ? 'respondida' : 'sin responder'}${marcadas.includes(q.id) ? ', marcada para revisar' : ''}`}>{i + 1}</button>
        ))}
      </nav>

      {sec && (sec.instrucciones || sec.ejemplo) && (
        <details key={sec.id + idx} className="instrucciones seccion-info" open={primeraDeSeccion}>
          <summary>{sec.titulo}: cómo se responde</summary>
          {sec.instrucciones && <p>{sec.instrucciones}</p>}
          {sec.ejemplo && <p className="ejemplo"><strong>Ejemplo.</strong> {sec.ejemplo}</p>}
        </details>
      )}

      <section className="pregunta-activa" aria-labelledby="enun"
        onCopy={frenarCopia('copia')} onCut={frenarCopia('corte')} onPaste={frenarCopia('pegado')} onDrop={sinCopia ? (ev) => ev.preventDefault() : undefined}>
        <h1 className="numero-pregunta">
          Pregunta {idx + 1} de {preguntas.length} · {Number(p.puntaje).toLocaleString('es-VE')} pt
          {p.dificultad && <> · <span className={`etiqueta dif-${p.dificultad}`}>{DIFICULTADES[p.dificultad]}</span></>}
        </h1>
        <p id="enun" className={`enunciado-grande ${esLargo(p.enunciado) ? 'largo' : ''}`}>{p.enunciado}</p>

        {esOpcion(p) && (
          <div role="radiogroup" aria-labelledby="enun" className="opciones">
            {p.opciones.map((o) => (
              <label key={o.id} className={`opcion ${resp[p.id]?.opcion === o.id ? 'elegida' : ''}`}>
                <input type="radio" name={`p-${p.id}`} checked={resp[p.id]?.opcion === o.id} onChange={() => cambiar(p.id, { opcion: o.id })} />
                <span>{o.texto}</span>
              </label>
            ))}
          </div>
        )}
        {p.tipo === 'numerica' && (
          <>
            <input aria-labelledby="enun" className="numero" value={resp[p.id]?.texto ?? ''} maxLength={20} autoComplete="off"
              inputMode="decimal" onChange={(e) => cambiar(p.id, { texto: e.target.value.replace(/[^0-9.,-]/g, '') })} placeholder="Solo el número" />
            <p className="suave">Escribe solo el número, sin unidades y sin separador de miles. Puedes usar coma o punto para los decimales.{datos.calculadora ? ' Puedes usar la calculadora (botón de abajo).' : ''}</p>
            {avisoNumero(resp[p.id]?.texto ?? '') && <p className="aviso" role="status">{avisoNumero(resp[p.id]?.texto ?? '')}</p>}
          </>
        )}
        {p.tipo === 'respuesta_corta' && (
          <input aria-labelledby="enun" value={resp[p.id]?.texto ?? ''} maxLength={500} autoComplete="off" autoCapitalize="none"
            onChange={(e) => cambiar(p.id, { texto: e.target.value })} placeholder="Escribe tu respuesta" />
        )}
        {p.tipo === 'ensayo' && (
          <>
            <textarea aria-labelledby="enun" rows={10} value={resp[p.id]?.texto ?? ''} maxLength={20000}
              onChange={(e) => cambiar(p.id, { texto: e.target.value })} placeholder="Escribe tu respuesta" />
            <p className="suave">{(resp[p.id]?.texto ?? '').length} / 20000</p>
          </>
        )}

        <p>
          <button type="button" className="enlace" aria-pressed={marcadas.includes(p.id)} onClick={() => alternarMarca(p.id)}>
            {marcadas.includes(p.id) ? '★ Marcada para revisar (quitar)' : '☆ Marcar para revisar'}
          </button>
        </p>

        {p.pide_justificacion && p.tipo !== 'ensayo' && (
          <div className="justificar">
            <label htmlFor="just-libre">Justifica tu respuesta (opcional)</label>
            <textarea id="just-libre" rows={3} maxLength={1000} value={resp[p.id]?.justificacion ?? ''}
              onChange={(e) => cambiar(p.id, { justificacion: e.target.value })} placeholder="Explica en pocas palabras por qué." />
            <p className="suave">{(resp[p.id]?.justificacion ?? '').length} / 1000</p>
          </div>
        )}

        {muestraJust && just && (
          <div className="justificacion-viva" role="status" aria-live="polite">
            <strong>{just.titulo}</strong>
            <p>{justListo ? justTexto : 'Completa los datos pedidos y aquí verás tu justificación.'}</p>
          </div>
        )}
      </section>

      <Mensaje tipo="error" texto={error} />
      <div className="navegacion-examen">
        <button onClick={() => setIdx((i) => i - 1)} disabled={idx === 0}><span aria-hidden="true">← </span>Anterior</button>
        {idx < preguntas.length - 1
          ? <button className="primario" onClick={() => setIdx((i) => i + 1)}>Siguiente<span aria-hidden="true"> →</span></button>
          : <button className="primario" onClick={() => { void guardar(); setConfirmando(true); }}>Revisar y enviar</button>}
      </div>
      <p className="centrado-texto"><button className="enlace" onClick={() => { void guardar(); setConfirmando(true); }}>Enviar examen</button></p>

      {datos.calculadora && (
        <Calculadora puedeUsar={p.tipo === 'numerica'} onUsar={(t) => cambiar(p.id, { texto: t })} />
      )}

      <dialog ref={dlgAyuda} onClose={() => setAyuda(false)} aria-labelledby="dlg-a" className="dialogo">
        <h2 id="dlg-a">Atajos de teclado</h2>
        <ul>
          <li><kbd>←</kbd> <kbd>→</kbd> pregunta anterior o siguiente</li>
          <li><kbd>S</kbd> siguiente pregunta</li>
          <li><kbd>A</kbd>–<kbd>D</kbd> o <kbd>1</kbd>–<kbd>4</kbd> eligen la opción</li>
          <li><kbd>M</kbd> marcar o quitar la marca de revisión</li>
          <li><kbd>R</kbd> revisar y enviar</li>
          <li><kbd>?</kbd> abrir esta ayuda · <kbd>Esc</kbd> cerrarla</li>
        </ul>
        <p className="suave">Los atajos no funcionan mientras escribes en un campo de texto.</p>
        <div className="acciones"><button className="primario" onClick={() => setAyuda(false)}>Cerrar</button></div>
      </dialog>

      <dialog ref={dlgJust} onCancel={(ev) => ev.preventDefault()} aria-labelledby="dlg-j" className="dialogo">
        <h2 id="dlg-j">Saliste de la página</h2>
        <p>Cuéntale a tu profesor por qué saliste. Si vuelves a salir, tu examen se bloqueará.</p>
        <label htmlFor="just-salida">Motivo</label>
        <textarea id="just-salida" rows={3} maxLength={500} value={textoJust} onChange={(ev) => setTextoJust(ev.target.value)} />
        <Mensaje tipo="error" texto={errorJust} />
        <div className="acciones">
          <button className="primario" disabled={enviandoJust} onClick={() => void enviarJustificacion()}>Continuar con el examen</button>
        </div>
      </dialog>

      <dialog ref={dialogo} onClose={() => setConfirmando(false)} aria-labelledby="dlg-t" className="dialogo">
        <h2 id="dlg-t">¿Enviar el examen?</h2>
        <p role={sinResponder > 0 ? 'alert' : undefined}>{sinResponder === 0 ? 'Respondiste todas las preguntas.' : (sinResponder === 1 ? 'Te falta 1 pregunta por responder.' : `Te faltan ${sinResponder} preguntas por responder.`)}</p>
        {listaSin.length > 0 && (
          <p className="revision-numeros">Sin responder: {listaSin.map((n) => (
            <button key={n} className="enlace" aria-label={`Ir a la pregunta ${n}`} onClick={() => { setIdx(n - 1); setConfirmando(false); }}>{n}</button>
          ))}</p>
        )}
        {listaMarcadas.length > 0 && (
          <p className="revision-numeros">Marcadas para revisar: {listaMarcadas.map((n) => (
            <button key={n} className="enlace" aria-label={`Ir a la pregunta ${n}, marcada`} onClick={() => { setIdx(n - 1); setConfirmando(false); }}>{n}</button>
          ))}</p>
        )}
        {resumenSecciones.length > 1 && (
          <ul className="revision">
            {resumenSecciones.map(({ s, total, hechas: h, irA }) => (
              <li key={s.id}>
                <span>{s.titulo}</span>
                <span className="mono">{h}/{total}</span>
                {h < total && <button className="enlace" onClick={() => { setIdx(irA); setConfirmando(false); }}>Ir</button>}
              </li>
            ))}
          </ul>
        )}
        <p>Después de enviar no podrás cambiar tus respuestas.</p>
        <div className="acciones">
          <button onClick={() => setConfirmando(false)}>Seguir revisando</button>
          <button className="primario" onClick={() => void finalizar(false)}>Enviar ahora</button>
        </div>
      </dialog>
    </main>
  );
}
