import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ErrorApi, examenApi, type Respuestas } from '../../lib/api';
import { barajar, semillaDe } from '../../lib/barajar';
import type { DatosIntento, PreguntaEstudiante } from '../../lib/tipos';

type Valor = { opcion?: string; texto?: string };
type Cierre = null | 'enviado' | 'tiempo';

const respondida = (p: PreguntaEstudiante, v?: Valor) =>
  p.tipo === 'opcion_multiple' || p.tipo === 'verdadero_falso' || p.tipo === 'calculada_opcion' ? Boolean(v?.opcion) : Boolean(v?.texto?.trim());

function reloj(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`;
}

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
      if (d.estado !== 'en_curso') { setCierre('enviado'); setDatos(d); return; }
      offset.current = Date.parse(d.ahora) - Date.now();
      venceMs.current = Date.parse(d.vence_en);
      respRef.current = d.respuestas ?? {};
      setResp(respRef.current);
      setRestante(venceMs.current - (Date.now() + offset.current));
      setDatos(d);
    }).catch((e) => {
      if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true });
      else setError(e instanceof Error ? e.message : 'No se pudo abrir el examen.');
    });
  }, [intentoId, navegar]);

  // Orden estable (misma semilla = mismo orden al retomar)
  const preguntas = useMemo(() => {
    if (!datos) return [];
    const base = datos.aleatorio_preguntas ? barajar(datos.preguntas, datos.semilla) : datos.preguntas;
    return base.map((p) => ({
      ...p,
      opciones: datos.aleatorio_opciones && (p.tipo === 'opcion_multiple' || p.tipo === 'calculada_opcion') ? barajar(p.opciones, semillaDe(datos.semilla, p.id)) : p.opciones,
    }));
  }, [datos]);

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
    const todas: Respuestas = Object.entries(respRef.current).map(([pregunta, valor]) => ({ pregunta, valor }));
    try {
      await examenApi.enviar(intentoId, todas);
      sucios.current.clear();
      setCierre(porTiempo ? 'tiempo' : 'enviado');
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 401) { navegar('/', { replace: true }); return; }
      if (e instanceof ErrorApi && e.estado === 409) { setCierre('enviado'); return; }
      setError('No se pudo enviar. Revisa tu conexión; tus respuestas siguen guardadas en pantalla.');
      // Si fue por tiempo, reintenta solo; si no, el estudiante vuelve a pulsar «Enviar».
      setTimeout(() => { finalizando.current = false; }, 5000);
    }
  }, [intentoId, navegar]);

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
    const salir = (ev: BeforeUnloadEvent) => { if (sucios.current.size > 0) { ev.preventDefault(); ev.returnValue = ''; } };
    document.addEventListener('visibilitychange', oculto);
    window.addEventListener('beforeunload', salir);
    return () => { clearInterval(cada); document.removeEventListener('visibilitychange', oculto); window.removeEventListener('beforeunload', salir); };
  }, [datos, cierre, guardar]);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (confirmando && !d.open) d.showModal();
    if (!confirmando && d.open) d.close();
  }, [confirmando]);

  function cambiar(id: string, valor: Valor) {
    respRef.current = { ...respRef.current, [id]: valor };
    sucios.current.add(id);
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
      <main className="tarjeta-centrada">
        <h1>{cierre === 'tiempo' ? 'Se acabó el tiempo' : 'Examen enviado'}</h1>
        <p>{cierre === 'tiempo'
          ? 'Tu examen se envió con lo que tenías guardado.'
          : 'Recibimos tus respuestas. Verás tu resultado cuando tu profesor lo publique.'}</p>
        <button className="primario" onClick={() => navegar('/mis-evaluaciones', { replace: true, state: { aviso: `«${datos.titulo}» enviado.` } })}>
          Volver a mis evaluaciones
        </button>
      </main>
    );
  }

  const p = preguntas[idx];
  const sinResponder = preguntas.filter((q) => !respondida(q, resp[q.id])).length;
  const urgente = restante != null && restante <= 5 * 60 * 1000;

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

      {idx === 0 && datos.instrucciones.trim() && (
        <details className="instrucciones" open><summary>Instrucciones</summary><p>{datos.instrucciones}</p></details>
      )}

      {datos.caso && <details className="instrucciones caso" open><summary>Caso</summary><p>{datos.caso}</p></details>}

      <nav className="chips-pregunta" aria-label="Preguntas">
        {preguntas.map((q, i) => (
          <button key={q.id} onClick={() => setIdx(i)} aria-current={i === idx ? 'step' : undefined}
            className={`${i === idx ? 'actual' : ''} ${respondida(q, resp[q.id]) ? 'hecha' : ''}`}
            aria-label={`Pregunta ${i + 1}, ${respondida(q, resp[q.id]) ? 'respondida' : 'sin responder'}`}>{i + 1}</button>
        ))}
      </nav>

      <section className="pregunta-activa" aria-labelledby="enun">
        <p className="suave">Pregunta {idx + 1} de {preguntas.length} · {Number(p.puntaje).toLocaleString('es-VE')} pt</p>
        <h1 id="enun" className="enunciado-grande">{p.enunciado}</h1>

        {(p.tipo === 'opcion_multiple' || p.tipo === 'verdadero_falso' || p.tipo === 'calculada_opcion') && (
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
            <p className="suave">Escribe solo el número, sin unidades. Puedes usar coma o punto.</p>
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
      </section>

      <p className="error" role="alert">{error}</p>

      <div className="navegacion-examen">
        <button onClick={() => setIdx((i) => i - 1)} disabled={idx === 0}>← Anterior</button>
        {idx < preguntas.length - 1
          ? <button className="primario" onClick={() => setIdx((i) => i + 1)}>Siguiente →</button>
          : <button className="primario" onClick={() => { void guardar(); setConfirmando(true); }}>Revisar y enviar</button>}
      </div>
      <p className="centrado-texto"><button className="enlace" onClick={() => { void guardar(); setConfirmando(true); }}>Enviar examen</button></p>

      <dialog ref={dialogo} onClose={() => setConfirmando(false)} aria-labelledby="dlg-t" className="dialogo">
        <h2 id="dlg-t">¿Enviar el examen?</h2>
        <p>{sinResponder === 0 ? 'Respondiste todas las preguntas.' : `Te faltan ${sinResponder} pregunta${sinResponder === 1 ? '' : 's'} por responder.`}</p>
        <p>Después de enviar no podrás cambiar tus respuestas.</p>
        <div className="acciones">
          <button onClick={() => setConfirmando(false)}>Seguir revisando</button>
          <button className="primario" onClick={() => void finalizar(false)}>Enviar ahora</button>
        </div>
      </dialog>
    </main>
  );
}
