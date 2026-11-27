import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Calculadora from '../../components/Calculadora';
import ResultadoIntento from '../../components/ResultadoIntento';
import { ErrorApi, examenApi, type Respuestas } from '../../lib/api';
import { barajar, semillaDe } from '../../lib/barajar';
import type { DatosIntento, PreguntaEstudiante, ResultadoIntento as Resultado, ValorRespuesta } from '../../lib/tipos';
import { DIFICULTADES } from '../../lib/util';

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

export default function RendirExamen() {
  const { intentoId = '' } = useParams<{ intentoId: string }>();
  const navegar = useNavigate();

  const [datos, setDatos] = useState<DatosIntento | null>(null);
  const [error, setError] = useState('');
  const [resp, setResp] = useState<Record<string, Valor>>({});
  const [idx, setIdx] = useState(0);
  const [restante, setRestante] = useState<number | null>(null);
  const [guardado, setGuardado] = useState<'nada' | 'guardando' | 'ok' | 'error'>('nada');
  const [confirmando, setConfirmando] = useState(false);
  const [cierre, setCierre] = useState<Cierre>(null);
  const [enviandoPend, setEnviandoPend] = useState(false);   // el envío no llegó: se reintenta solo
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [sinResultado, setSinResultado] = useState(false);

  // Estado "de fondo": no provoca renderizados y evita datos viejos dentro de los temporizadores.
  const respRef = useRef<Record<string, Valor>>({});
  const sucios = useRef<Set<string>>(new Set());
  const offset = useRef(0);           // reloj del servidor - reloj del teléfono
  const venceMs = useRef(0);
  const finalizando = useRef(false);
  const debounce = useRef<ReturnType<typeof setTimeout>>();
  const dialogo = useRef<HTMLDialogElement>(null);

  // ------------------------------------------------------------- carga
  useEffect(() => {
    examenApi.intento(intentoId).then((d) => {
      if (d.estado !== 'en_curso') { borrarLocal(claveResp(intentoId)); borrarLocal(claveEnvio(intentoId)); setCierre('enviado'); setDatos(d); return; }
      offset.current = Date.parse(d.ahora) - Date.now();
      venceMs.current = Date.parse(d.vence_en);
      // Lo guardado en el teléfono es lo más reciente que escribió este estudiante: gana sobre lo del servidor.
      const local = leerLocal<Record<string, Valor>>(claveResp(intentoId)) ?? {};
      const mezcla = { ...(d.respuestas ?? {}), ...local };
      for (const id of Object.keys(local)) if (JSON.stringify(local[id]) !== JSON.stringify(d.respuestas?.[id])) sucios.current.add(id);
      respRef.current = mezcla;
      setResp(mezcla);
      setRestante(venceMs.current - (Date.now() + offset.current));
      setDatos(d);
      if (localStorage.getItem(claveEnvio(intentoId))) setEnviandoPend(true);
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

  // ------------------------------------------------------------ guardar
  const guardar = useCallback(async () => {
    if (finalizando.current || sucios.current.size === 0) return;
    const enviados: Respuestas = [...sucios.current].map((id) => ({ pregunta: id, valor: respRef.current[id] }));
    setGuardado('guardando');
    try {
      const r = await examenApi.guardar(intentoId, enviados);
      offset.current = Date.parse(r.ahora) - Date.now();
      for (const x of enviados) if (respRef.current[x.pregunta] === x.valor) sucios.current.delete(x.pregunta);
      setGuardado(sucios.current.size ? 'nada' : 'ok');
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true });
      else if (e instanceof ErrorApi && e.estado === 409) {
        finalizando.current = true;
        setCierre((e as ErrorApi & { tiempoAgotado?: boolean }).tiempoAgotado ? 'tiempo' : 'enviado');
      } else setGuardado('error');   // sin conexión: se reintenta solo
    }
  }, [intentoId, navegar]);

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
      borrarLocal(claveEnvio(intentoId)); borrarLocal(claveResp(intentoId));
      setEnviandoPend(false); setError('');
      setCierre(porTiempo ? 'tiempo' : 'enviado');
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 401) { navegar('/', { replace: true }); return; }
      if (e instanceof ErrorApi && e.estado === 409) { borrarLocal(claveEnvio(intentoId)); setEnviandoPend(false); setCierre('enviado'); return; }
      setEnviandoPend(true);
      setError('El examen aún no llegó al servidor. No cierres esta página: se enviará solo cuando vuelva la señal.');
      finalizando.current = false;
    }
  }, [intentoId, navegar]);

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
      if (rest <= 0) void finalizar(true);
    }, 1000);
    return () => clearInterval(t);
  }, [datos, cierre, finalizar]);

  // Guardado periódico (30 s), al ocultar la pantalla, y aviso al intentar salir con cambios sin guardar
  useEffect(() => {
    if (!datos || cierre) return;
    const cada = setInterval(() => void guardar(), 30_000);
    const oculto = () => { if (document.visibilityState === 'hidden') void guardar(); };
    const salir = (ev: BeforeUnloadEvent) => { if (sucios.current.size > 0 || enviandoPend) { ev.preventDefault(); ev.returnValue = ''; } };
    document.addEventListener('visibilitychange', oculto);
    window.addEventListener('beforeunload', salir);
    return () => { clearInterval(cada); document.removeEventListener('visibilitychange', oculto); window.removeEventListener('beforeunload', salir); };
  }, [datos, cierre, guardar, enviandoPend]);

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

  // ------------------------------------------------------------ pantallas
  if (error && !datos) {
    return <main className="tarjeta-centrada"><p className="error" role="alert">{error}</p><button onClick={() => navegar('/mis-evaluaciones')}>Volver</button></main>;
  }
  if (!datos) return <p className="centrado" role="status">Cargando…</p>;

  if (cierre) {
    return (
      <main className="tarjeta-centrada resultado-examen">
        {resultado ? <ResultadoIntento r={resultado} porTiempo={cierre === 'tiempo'} /> : (
          <>
            <h1>{cierre === 'tiempo' ? 'Se acabó el tiempo' : 'Examen enviado'}</h1>
            <p>{sinResultado ? 'Recibimos tus respuestas. Verás tu resultado cuando tu profesor lo publique.' : 'Preparando tu resultado…'}</p>
          </>
        )}
        <button className="primario" onClick={() => navegar('/mis-evaluaciones', { replace: true, state: { aviso: `«${datos.titulo}» enviado.` } })}>
          Volver a mis evaluaciones
        </button>
      </main>
    );
  }

  const p = preguntas[idx];
  const sec = p.seccion ? secciones.find((s) => s.id === p.seccion) : undefined;
  const primeraDeSeccion = !!sec && preguntas.findIndex((q) => q.seccion === sec.id) === idx;
  const sinResponder = preguntas.filter((q) => !respondida(q, resp[q.id])).length;
  const hechas = preguntas.length - sinResponder;
  const urgente = restante != null && restante <= 5 * 60 * 1000;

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
          <span className="suave" role="status">
            {guardado === 'guardando' ? 'Guardando…' : guardado === 'ok' ? 'Guardado' : guardado === 'error' ? 'Sin conexión: reintentando' : ''}
          </span>
        </div>
        <div className={`temporizador ${urgente ? 'urgente' : ''}`} role="timer" aria-label="Tiempo restante">
          {restante == null ? '' : reloj(restante)}
        </div>
      </header>
      {urgente && <p className="aviso-tiempo" role="status">Te quedan menos de 5 minutos.</p>}
      {enviandoPend && <p className="aviso-tiempo" role="alert">Enviando tu examen… No cierres esta página: si no hay señal, se enviará solo cuando vuelva.</p>}

      <div className="progreso" role="progressbar" aria-label="Progreso del examen" aria-valuemin={0} aria-valuemax={preguntas.length} aria-valuenow={hechas}>
        <i style={{ width: `${preguntas.length ? (hechas / preguntas.length) * 100 : 0}%` }} />
      </div>
      <p className="suave">{hechas} de {preguntas.length} respondidas</p>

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
            className={`${i === idx ? 'actual' : ''} ${respondida(q, resp[q.id]) ? 'hecha' : ''}`}
            aria-label={`Pregunta ${i + 1}, ${respondida(q, resp[q.id]) ? 'respondida' : 'sin responder'}`}>{i + 1}</button>
        ))}
      </nav>

      {sec && (sec.instrucciones || sec.ejemplo) && (
        <details key={sec.id + idx} className="instrucciones seccion-info" open={primeraDeSeccion}>
          <summary>{sec.titulo}: cómo se responde</summary>
          {sec.instrucciones && <p>{sec.instrucciones}</p>}
          {sec.ejemplo && <p className="ejemplo"><strong>Ejemplo.</strong> {sec.ejemplo}</p>}
        </details>
      )}

      <section className="pregunta-activa" aria-labelledby="enun">
        <p className="suave">
          Pregunta {idx + 1} de {preguntas.length} · {Number(p.puntaje).toLocaleString('es-VE')} pt
          {p.dificultad && <> · <span className={`etiqueta dif-${p.dificultad}`}>{DIFICULTADES[p.dificultad]}</span></>}
        </p>
        <h1 id="enun" className="enunciado-grande">{p.enunciado}</h1>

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
            <p className="suave">Escribe solo el número, sin unidades. Puedes usar coma o punto.{datos.calculadora ? ' Puedes usar la calculadora (botón de abajo).' : ''}</p>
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

      <p className="error" role="alert">{error}</p>

      <div className="navegacion-examen">
        <button onClick={() => setIdx((i) => i - 1)} disabled={idx === 0}>← Anterior</button>
        {idx < preguntas.length - 1
          ? <button className="primario" onClick={() => setIdx((i) => i + 1)}>Siguiente →</button>
          : <button className="primario" onClick={() => { void guardar(); setConfirmando(true); }}>Revisar y enviar</button>}
      </div>
      <p className="centrado-texto"><button className="enlace" onClick={() => { void guardar(); setConfirmando(true); }}>Enviar examen</button></p>

      {datos.calculadora && (
        <Calculadora puedeUsar={p.tipo === 'numerica'} onUsar={(t) => cambiar(p.id, { texto: t })} />
      )}

      <dialog ref={dialogo} onClose={() => setConfirmando(false)} aria-labelledby="dlg-t" className="dialogo">
        <h2 id="dlg-t">¿Enviar el examen?</h2>
        <p>{sinResponder === 0 ? 'Respondiste todas las preguntas.' : `Te faltan ${sinResponder} pregunta${sinResponder === 1 ? '' : 's'} por responder.`}</p>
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
