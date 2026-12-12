import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorApi, practicaApi } from '../../lib/api';
import type { PracticaCorreccion, PracticaResumen, PracticaSesion as Sesion } from '../../lib/tipos';
import Cargando from '../../components/Cargando';
import { Mensaje } from '../../components/Avisos';

/** Una pregunta por pantalla, con corrección inmediata. Al terminar, resumen y repaso de fallos. */
export default function PracticaSesion() {
  const { sesionId = '' } = useParams<{ sesionId: string }>();
  const navegar = useNavigate();
  const [ses, setSes] = useState<Sesion | null>(null);
  const [error, setError] = useState('');
  const [fatal, setFatal] = useState(false);
  const [actual, setActual] = useState(0);
  const [correccion, setCorreccion] = useState<PracticaCorreccion | null>(null);
  const [elegida, setElegida] = useState('');
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [resumen, setResumen] = useState<PracticaResumen | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

  const cargar = useCallback(async () => {
    try {
      const s = await practicaApi.ver(sesionId);
      setSes(s);
      const hechas = new Set(s.respondidas.map((r) => r.pregunta));
      const sig = s.preguntas.findIndex((p) => !hechas.has(p.id));
      if (sig === -1) setResumen(await practicaApi.resumen(sesionId));
      else setActual(sig);
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true });
      else { setFatal(true); setError(e instanceof Error ? e.message : 'No se pudo abrir la sesión.'); }
    }
  }, [sesionId, navegar]);
  useEffect(() => { void cargar(); }, [cargar]);
  // Al cambiar de pregunta, el lector de pantalla y el teclado vuelven al enunciado.
  useEffect(() => { titulo.current?.focus(); }, [actual, resumen]);

  if (fatal || !ses) {
    if (!fatal) return <Cargando pantalla />;
    return (
      <main className="tarjeta-centrada">
        <Mensaje tipo="error" texto={error} />
        <Link className="boton" to="/mis-evaluaciones">Volver a mis unidades curriculares</Link>
      </main>
    );
  }

  if (resumen) return <Final ses={ses} r={resumen} />;

  const p = ses.preguntas[actual];
  if (!p) return <Cargando pantalla />;
  const esCorta = p.tipo === 'respuesta_corta';
  const valor = esCorta ? { texto: texto.trim() } : { opcion: elegida };
  const lista = !esCorta && (elegida !== '') || esCorta && texto.trim() !== '';

  async function responder(ev: FormEvent) {
    ev.preventDefault();
    if (!lista || correccion || enviando) return;
    setError(''); setEnviando(true);
    try {
      const r = await practicaApi.responder(sesionId, p.id, valor);
      setCorreccion(r);
    } catch (e) {
      if (e instanceof ErrorApi && e.codigo === 'practica_ya_respondida') await cargar();
      else setError(e instanceof Error ? e.message : 'No se pudo guardar tu respuesta. Intenta de nuevo.');
    } finally { setEnviando(false); }
  }

  async function siguiente() {
    setCorreccion(null); setElegida(''); setTexto(''); setError('');
    if (actual + 1 < ses!.total) setActual(actual + 1);
    else {
      try { setResumen(await practicaApi.resumen(sesionId)); }
      catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar el resumen.'); }
    }
  }

  const bloqueado = correccion !== null;
  return (
    <main className="practica">
      <Link className="est-volver est-volver-claro" to={`/curso/${ses.curso_id}`}>← Salir de la práctica</Link>
      <div className="practica-prog" role="progressbar" aria-label="Avance de la práctica" aria-valuemin={1} aria-valuemax={ses.total} aria-valuenow={actual + 1}>
        <i style={{ width: `${((actual + (bloqueado ? 1 : 0)) / ses.total) * 100}%` }} />
      </div>
      <p className="practica-contador">Pregunta {actual + 1} de {ses.total}</p>
      <h1 className="practica-enunciado" tabIndex={-1} ref={titulo}>{p.enunciado}</h1>

      <form onSubmit={responder}>
        {esCorta ? (
          <label>Tu respuesta
            <input type="text" value={texto} maxLength={500} disabled={bloqueado} autoComplete="off"
              onChange={(e) => setTexto(e.target.value)} />
          </label>
        ) : (
          <fieldset disabled={bloqueado}>
            <legend className="solo-lectores">Elige una opción</legend>
            {p.opciones.map((o) => (
              <label key={o.id} className={`radio-linea practica-opcion${elegida === o.id ? ' elegida' : ''}`}>
                <input type="radio" name="opcion" value={o.id} checked={elegida === o.id} onChange={() => setElegida(o.id)} /> {o.texto}
              </label>
            ))}
          </fieldset>
        )}
        <Mensaje tipo="error" texto={error} />
        {!bloqueado && <button className="boton primario" type="submit" disabled={!lista || enviando}>{enviando ? 'Comprobando…' : 'Comprobar'}</button>}
      </form>

      {correccion && (
        <section className={`practica-correccion ${correccion.correcta ? 'ok' : 'mal'}`} role="status" aria-live="polite">
          <strong>{correccion.correcta ? '¡Correcto!' : 'Todavía no'}</strong>
          {!correccion.correcta && correccion.respuesta_correcta && <p>Respuesta correcta: <b>{correccion.respuesta_correcta}</b></p>}
          {correccion.feedback_tu_respuesta && !correccion.correcta && <p className="est-feedback">Sobre tu respuesta: {correccion.feedback_tu_respuesta}</p>}
          {correccion.feedback_correcta && <p className="est-feedback">{correccion.correcta ? 'Explicación' : 'Por qué es la correcta'}: {correccion.feedback_correcta}</p>}
          <button className="boton primario" type="button" onClick={() => void siguiente()} autoFocus>
            {actual + 1 < ses.total ? 'Siguiente' : 'Ver resumen'}
          </button>
        </section>
      )}
    </main>
  );
}

function Final({ ses, r }: { ses: Sesion; r: PracticaResumen }) {
  const pct = r.respondidas ? Math.round((r.aciertos / r.respondidas) * 100) : 0;
  return (
    <main className="practica">
      <h1>Práctica terminada</h1>
      <p className="practica-total" role="status">Acertaste {r.aciertos} de {r.respondidas} ({pct}%).</p>
      <p className="practica-nota">Esto es solo para que practiques: no afecta tus notas.</p>
      {r.por_tema.length > 0 && (
        <ul className="practica-temas">
          {r.por_tema.map((t) => (
            <li key={t.tema ?? 'sin'}><span>{t.tema ?? 'Sin tema'}</span><b>{t.aciertos}/{t.respondidas}</b></li>
          ))}
        </ul>
      )}
      <div className="practica-acciones">
        {r.fallos > 0 && <Link className="boton primario" to={`/curso/${ses.curso_id}/practica?repasar=${ses.sesion_id}`}>Repasar lo que fallé ({r.fallos})</Link>}
        <Link className="boton" to={`/curso/${ses.curso_id}/practica`}>Otra práctica</Link>
        <Link className="boton" to={`/curso/${ses.curso_id}`}>Volver a la unidad curricular</Link>
      </div>
    </main>
  );
}
