import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import EditorPregunta, { type DatosPregunta } from '../../components/EditorPregunta';
import { supabase } from '../../lib/supabase';
import type { Curso, Evaluacion, EvaluacionPregunta, Pregunta, Universidad } from '../../lib/tipos';
import { TIPOS, aLocal, deLocal, mensajeError, numero, respuestaEsperada } from '../../lib/util';

type Config = {
  titulo: string; instrucciones: string; abre: string; cierra: string;
  tiempo: string; intentos: string; notaMax: string; aleatPreg: boolean; aleatOpc: boolean;
  maxArch: string; tamMax: string; detalle: boolean;
  notaAlEntregar: boolean; correctas: Evaluacion['mostrar_correctas'];
};

const aConfig = (e: Evaluacion): Config => ({
  titulo: e.titulo, instrucciones: e.instrucciones, abre: aLocal(e.abre_en), cierra: aLocal(e.cierra_en),
  tiempo: e.tiempo_limite_min ? String(e.tiempo_limite_min) : '', intentos: String(e.intentos), notaMax: String(e.nota_maxima),
  aleatPreg: e.aleatorio_preguntas, aleatOpc: e.aleatorio_opciones,
  maxArch: String(e.max_archivos), tamMax: String(e.tam_max_mb), detalle: e.mostrar_detalle,
  notaAlEntregar: e.nota_al_entregar, correctas: e.mostrar_correctas,
});

export default function EvaluacionDetalle() {
  const uni = useOutletContext<Universidad>();
  const { eid } = useParams<{ eid: string }>();
  const [ev, setEv] = useState<Evaluacion | null | undefined>(undefined);
  const [curso, setCurso] = useState<Curso | null>(null);
  const [preguntas, setPreguntas] = useState<EvaluacionPregunta[]>([]);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [modo, setModo] = useState<null | 'nueva' | 'banco' | { editar: EvaluacionPregunta }>(null);

  const cargar = useCallback(async () => {
    // Siempre por id Y universidad: un examen de la otra universidad nunca aparece.
    const { data: e } = await supabase.from('evaluacion').select('*').eq('id', eid ?? '').eq('universidad_id', uni.id).maybeSingle();
    setEv((e as Evaluacion | null) ?? null);
    if (!e) return;
    setCfg(aConfig(e as Evaluacion));
    const [{ data: c }, { data: p }] = await Promise.all([
      supabase.from('curso').select('*').eq('id', e.curso_id).eq('universidad_id', uni.id).maybeSingle(),
      supabase.from('evaluacion_pregunta').select('*').eq('evaluacion_id', e.id).eq('universidad_id', uni.id).order('orden').order('id'),
    ]);
    setCurso((c as Curso | null) ?? null);
    setPreguntas((p ?? []) as EvaluacionPregunta[]);
  }, [eid, uni.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  if (ev === undefined) return <p role="status">Cargando…</p>;
  if (ev === null || !cfg) return <><h1>Evaluación no encontrada</h1><p>No existe en {uni.nombre}.</p><Link to="../evaluaciones">Volver</Link></>;

  const borrador = ev.estado === 'borrador';
  const taller = ev.tipo === 'taller';
  const nombre = taller ? 'taller' : 'examen';
  const editable = borrador && !ev?.plantilla;
  const total = preguntas.reduce((s, p) => s + Number(p.puntaje), 0);

  async function guardarConfig(e: FormEvent) {
    e.preventDefault();
    if (!ev || !cfg) return;
    setError(''); setAviso('');
    const campos: Record<string, unknown> = {
      titulo: cfg.titulo.trim(), instrucciones: cfg.instrucciones,
      abre_en: deLocal(cfg.abre), cierra_en: deLocal(cfg.cierra),
    };
    if (ev.tipo === 'examen') Object.assign(campos, { mostrar_detalle: cfg.detalle, nota_al_entregar: cfg.notaAlEntregar, mostrar_correctas: cfg.correctas });
    if (borrador && ev.tipo === 'taller') {
      Object.assign(campos, {
        max_archivos: Number(cfg.maxArch) || 1, tam_max_mb: Number(cfg.tamMax) || 10, nota_maxima: Number(cfg.notaMax.replace(',', '.')) || 20,
      });
    } else if (borrador) {
      Object.assign(campos, {
        tiempo_limite_min: cfg.tiempo ? Number(cfg.tiempo) : null, intentos: Number(cfg.intentos) || 1,
        nota_maxima: Number(cfg.notaMax.replace(',', '.')) || 20, aleatorio_preguntas: cfg.aleatPreg, aleatorio_opciones: cfg.aleatOpc,
      });
    }
    const { error: er } = await supabase.from('evaluacion').update(campos).eq('id', ev.id).eq('universidad_id', uni.id);
    if (er) setError(mensajeError(er)); else { setAviso('Cambios guardados.'); await cargar(); }
  }

  async function cambiarEstado(estado: 'publicada' | 'borrador') {
    if (!ev) return;
    setError(''); setAviso('');
    if (estado === 'publicada' && !confirm('¿Publicar el examen? Los estudiantes del curso podrán verlo desde la fecha de apertura.')) return;
    const { error: er } = await supabase.from('evaluacion').update({ estado }).eq('id', ev.id).eq('universidad_id', uni.id);
    if (er) setError(mensajeError(er, 'No se pudo cambiar el estado.'));
    else { setAviso(estado === 'publicada' ? 'Examen publicado.' : 'El examen volvió a borrador.'); await cargar(); }
  }

  async function alternarNotas(publicar: boolean) {
    if (!ev) return;
    setError(''); setAviso('');
    if (publicar && !confirm('¿Publicar las notas? Los estudiantes las verán y recibirán un aviso en la plataforma.')) return;
    const { data, error: er } = await supabase.rpc('publicar_notas', { p_evaluacion: ev.id, p_publicar: publicar });
    if (er) setError(mensajeError(er, 'No se pudo cambiar la publicación de notas.'));
    else { setAviso(publicar ? `Notas publicadas (${data ?? 0} estudiantes avisados).` : 'Notas ocultas.'); await cargar(); }
  }

  async function agregarNueva(d: DatosPregunta): Promise<string | null> {
    if (!ev) return null;
    const orden = preguntas.length ? Math.max(...preguntas.map((p) => p.orden)) + 1 : 1;
    const { error: er } = await supabase.from('evaluacion_pregunta').insert({
      universidad_id: uni.id, evaluacion_id: ev.id, orden, tipo: d.tipo, enunciado: d.enunciado, puntaje: d.puntaje,
      opciones: d.opciones, respuestas_aceptadas: d.respuestas_aceptadas,
    });
    if (er) return mensajeError(er);
    setModo(null); await cargar(); return null;
  }

  async function editarExistente(p: EvaluacionPregunta, d: DatosPregunta): Promise<string | null> {
    const { error: er } = await supabase.from('evaluacion_pregunta').update({
      tipo: d.tipo, enunciado: d.enunciado, puntaje: d.puntaje, opciones: d.opciones, respuestas_aceptadas: d.respuestas_aceptadas,
    }).eq('id', p.id).eq('universidad_id', uni.id);
    if (er) return mensajeError(er);
    setModo(null); await cargar(); return null;
  }

  async function quitar(p: EvaluacionPregunta) {
    if (!confirm('¿Quitar esta pregunta del examen?')) return;
    const { error: er } = await supabase.from('evaluacion_pregunta').delete().eq('id', p.id).eq('universidad_id', uni.id);
    if (er) setError(mensajeError(er, 'No se pudo quitar.')); else await cargar();
  }

  async function mover(i: number, delta: -1 | 1) {
    const j = i + delta;
    if (j < 0 || j >= preguntas.length) return;
    const orden = preguntas.map((_, k) => k + 1);
    [orden[i], orden[j]] = [orden[j], orden[i]];
    const cambios = preguntas.map((p, k) => ({ p, nuevo: orden[k] })).filter((x) => x.p.orden !== x.nuevo);
    const res = await Promise.all(cambios.map((x) => supabase.from('evaluacion_pregunta').update({ orden: x.nuevo }).eq('id', x.p.id).eq('universidad_id', uni.id)));
    if (res.some((r) => r.error)) setError('No se pudo reordenar.');
    await cargar();
  }

  const set = <K extends keyof Config>(k: K, v: Config[K]) => setCfg({ ...cfg, [k]: v });

  return (
    <>
      <p><Link to="../evaluaciones">← Evaluaciones</Link></p>
      <h1>{ev.titulo}</h1>
      <p className="suave">
        {curso ? `${curso.codigo} · ${curso.nombre}` : ''} · <span className={`etiqueta ${borrador ? '' : 'ok'}`}>{borrador ? 'Borrador' : ev.estado === 'publicada' ? 'Publicada' : 'Cerrada'}</span>
        {!borrador && <> · {taller ? <Link to="entregas">Ver entregas y calificar</Link> : <Link to="calificar">Ver intentos y calificar</Link>} · <Link to="reporte">Reporte</Link>{!taller && <> · <Link to="en-vivo">Panel en vivo</Link></>}</>}
      </p>
      <p className="error" role="alert">{error}</p>
      <p className="ok" role="status">{aviso}</p>
      {!borrador && <p className="vacio">Está publicado: solo puedes cambiar el título, las instrucciones y las fechas. Para cambiar preguntas o configuración, vuelve a borrador (solo si nadie lo ha empezado).</p>}

      <section className="panel" aria-labelledby="cfg">
        <h2 id="cfg">Configuración</h2>
        <form onSubmit={guardarConfig}>
          <label htmlFor="c-tit">Título</label>
          <input id="c-tit" value={cfg.titulo} onChange={(e) => set('titulo', e.target.value)} required maxLength={160} />
          <label htmlFor="c-ins">Instrucciones</label>
          <textarea id="c-ins" rows={3} value={cfg.instrucciones} onChange={(e) => set('instrucciones', e.target.value)} maxLength={5000} />
          <div className="formulario fila">
            <div><label htmlFor="c-ab">Abre</label><input id="c-ab" type="datetime-local" value={cfg.abre} onChange={(e) => set('abre', e.target.value)} /></div>
            <div><label htmlFor="c-ci">Cierra</label><input id="c-ci" type="datetime-local" value={cfg.cierra} onChange={(e) => set('cierra', e.target.value)} /></div>
            {taller ? (
              <>
                <div><label htmlFor="c-ma">Archivos máximos (1–5)</label><input id="c-ma" inputMode="numeric" value={cfg.maxArch} onChange={(e) => set('maxArch', e.target.value)} disabled={!borrador} /></div>
                <div><label htmlFor="c-tm">Tamaño máximo por archivo (MB, 1–25)</label><input id="c-tm" inputMode="numeric" value={cfg.tamMax} onChange={(e) => set('tamMax', e.target.value)} disabled={!borrador} /></div>
              </>
            ) : (
              <>
                <div><label htmlFor="c-ti">Tiempo límite (min)</label><input id="c-ti" inputMode="numeric" value={cfg.tiempo} onChange={(e) => set('tiempo', e.target.value)} disabled={!borrador} placeholder="Sin límite" /></div>
                <div><label htmlFor="c-in">Intentos</label><input id="c-in" inputMode="numeric" value={cfg.intentos} onChange={(e) => set('intentos', e.target.value)} disabled={!borrador} /></div>
              </>
            )}
            <div><label htmlFor="c-nm">Nota máxima</label><input id="c-nm" inputMode="decimal" value={cfg.notaMax} onChange={(e) => set('notaMax', e.target.value)} disabled={!borrador} /></div>
          </div>
          {!taller && <label className="radio-linea"><input type="checkbox" checked={cfg.detalle} onChange={(e) => set('detalle', e.target.checked)} /> Cuando publique las notas, el estudiante puede ver sus respuestas y el puntaje por pregunta (la respuesta correcta solo si lo permites abajo)</label>}
          {!taller && <label className="radio-linea"><input type="checkbox" checked={cfg.notaAlEntregar} onChange={(e) => set('notaAlEntregar', e.target.checked)} /> El estudiante ve su nota y su resultado por partes apenas entrega (sin esperar a «Publicar notas»)</label>}
          {!taller && (
            <>
              <label htmlFor="cor">Respuestas correctas de sus errores</label>
              <select id="cor" value={cfg.correctas} onChange={(e) => set('correctas', e.target.value as Config['correctas'])}>
                <option value="nunca">Nunca se muestran</option>
                <option value="al_entregar">Al entregar</option>
                <option value="al_cerrar">Después del cierre del examen</option>
              </select>
              <p className="suave">Elige «después del cierre» si algún estudiante aún puede rendir: así nadie ve las respuestas antes de tiempo.</p>
            </>
          )}
          {!taller && <label className="radio-linea"><input type="checkbox" checked={cfg.aleatPreg} onChange={(e) => set('aleatPreg', e.target.checked)} disabled={!borrador} /> Orden aleatorio de preguntas</label>}
          {!taller && <label className="radio-linea"><input type="checkbox" checked={cfg.aleatOpc} onChange={(e) => set('aleatOpc', e.target.checked)} disabled={!borrador} /> Orden aleatorio de opciones</label>}
          {!taller && <p className="suave">El tiempo corre desde que el estudiante comienza y nunca pasa de la hora de cierre.</p>}
          <button className="primario">Guardar configuración</button>
        </form>
      </section>

      {!taller && <section className="panel" aria-labelledby="pre">
        <h2 id="pre">Preguntas ({preguntas.length}) · {numero(total)} puntos</h2>
        <p className="suave">La nota se calcula sobre {numero(ev.nota_maxima)}: puntos obtenidos ÷ {numero(total)} × {numero(ev.nota_maxima)}.</p>

        {ev.plantilla && <p className="vacio">Esta evaluación viene de una plantilla: cada estudiante recibe sus propios números y un grupo de preguntas distinto. Para cambiarla, importa la plantilla de nuevo.</p>}

        {preguntas.length === 0 ? <p className="vacio">Aún no hay preguntas.</p> : (
          <ol className="lista-preguntas">
            {preguntas.map((p, i) => (
              <li key={p.id}>
                <div className="meta"><span className="etiqueta">{TIPOS[p.tipo]}</span><span className="suave">{numero(p.puntaje)} pt</span></div>
                <p className="enunciado">{p.enunciado}</p>
                <p className="suave">Correcta: {respuestaEsperada(p)}</p>
                {editable && (
                  <div className="acciones">
                    <button onClick={() => void mover(i, -1)} disabled={i === 0} aria-label="Subir pregunta">↑</button>
                    <button onClick={() => void mover(i, 1)} disabled={i === preguntas.length - 1} aria-label="Bajar pregunta">↓</button>
                    <button onClick={() => setModo({ editar: p })}>Editar</button>
                    <button onClick={() => void quitar(p)}>Quitar</button>
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}

        {editable && modo === null && (
          <p className="acciones">
            <button onClick={() => setModo('nueva')}>+ Nueva pregunta</button>
            <button onClick={() => setModo('banco')}>+ Agregar del banco</button>
          </p>
        )}
        {editable && modo === 'nueva' && (
          <EditorPregunta conEtiquetas={false} etiquetaBoton="Agregar al examen" onGuardar={agregarNueva} onCancelar={() => setModo(null)} />
        )}
        {editable && modo && typeof modo === 'object' && 'editar' in modo && (
          <EditorPregunta key={modo.editar.id} inicial={modo.editar} conEtiquetas={false} etiquetaBoton="Guardar cambios"
            onGuardar={(d) => editarExistente(modo.editar, d)} onCancelar={() => setModo(null)} />
        )}
        {editable && modo === 'banco' && (
          <SelectorBanco uni={uni} cursoId={ev.curso_id} yaUsadas={preguntas.map((p) => p.pregunta_origen_id).filter(Boolean) as string[]}
            siguienteOrden={preguntas.length ? Math.max(...preguntas.map((p) => p.orden)) + 1 : 1} evaluacionId={ev.id}
            onListo={async () => { setModo(null); await cargar(); }} onCancelar={() => setModo(null)} />
        )}
      </section>}

      <section className="panel" aria-labelledby="pub">
        <h2 id="pub">Publicación</h2>
        {borrador ? (
          <>
            <p>Al publicar, los estudiantes matriculados en el curso verán {nombre === 'taller' ? 'el taller' : 'el examen'} desde la fecha de apertura y recibirán un aviso. {taller ? 'Debe tener fechas de apertura y cierre.' : 'Debe tener al menos una pregunta y fechas de apertura y cierre.'}</p>
            <button className="primario" onClick={() => void cambiarEstado('publicada')}>Publicar {nombre}</button>
          </>
        ) : (
          <button onClick={() => void cambiarEstado('borrador')} disabled={ev.notas_publicadas}>Volver a borrador</button>
        )}
      </section>

      {!borrador && (
        <section className="panel" aria-labelledby="notas">
          <h2 id="notas">Notas</h2>
          {ev.notas_publicadas ? (
            <>
              <p className="ok">Las notas están publicadas: los estudiantes ya las ven.</p>
              <button onClick={() => void alternarNotas(false)}>Ocultar notas</button>
            </>
          ) : (
            <>
              <p>Cuando termines de calificar, publica las notas. {taller ? 'Todas las entregas deben estar calificadas.' : 'El examen debe haber cerrado y no tener respuestas sin calificar.'}</p>
              <button className="primario" onClick={() => void alternarNotas(true)}>Publicar notas</button>
            </>
          )}
        </section>
      )}
    </>
  );
}

// -------------------------------------------------------------- del banco

function SelectorBanco({ uni, cursoId, yaUsadas, siguienteOrden, evaluacionId, onListo, onCancelar }: {
  uni: Universidad; cursoId: string; yaUsadas: string[]; siguienteOrden: number; evaluacionId: string;
  onListo: () => Promise<void>; onCancelar: () => void;
}) {
  const [lista, setLista] = useState<Pregunta[] | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    // Solo el banco de ESTE curso y ESTA universidad.
    supabase.from('pregunta').select('*').eq('universidad_id', uni.id).eq('curso_id', cursoId).order('tema').order('creado_en')
      .then(({ data }) => setLista((data ?? []) as Pregunta[]));
  }, [uni.id, cursoId]);

  async function agregar() {
    const elegidas = (lista ?? []).filter((p) => marcadas.has(p.id));
    if (!elegidas.length) return;
    setEnviando(true); setError('');
    // Se COPIA el contenido: el examen no depende del banco después.
    const filas = elegidas.map((p, i) => ({
      universidad_id: uni.id, evaluacion_id: evaluacionId, orden: siguienteOrden + i, pregunta_origen_id: p.id,
      tipo: p.tipo, enunciado: p.enunciado, puntaje: p.puntaje, opciones: p.opciones, respuestas_aceptadas: p.respuestas_aceptadas,
    }));
    const { error: er } = await supabase.from('evaluacion_pregunta').insert(filas);
    setEnviando(false);
    if (er) setError(mensajeError(er)); else await onListo();
  }

  return (
    <div className="panel interno">
      <h3>Agregar del banco</h3>
      {!lista ? <p role="status">Cargando…</p> : lista.length === 0 ? <p className="vacio">El banco de este curso está vacío.</p> : (
        <ul className="lista-seleccion">
          {lista.map((p) => {
            const usada = yaUsadas.includes(p.id);
            return (
              <li key={p.id}>
                <label className="radio-linea">
                  <input type="checkbox" disabled={usada} checked={marcadas.has(p.id)}
                    onChange={(e) => setMarcadas((s) => { const n = new Set(s); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })} />
                  <span><span className="etiqueta">{TIPOS[p.tipo]}</span> {p.enunciado.slice(0, 140)}{usada && <em className="suave"> (ya está en el examen)</em>}</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <p className="error" role="alert">{error}</p>
      <button className="primario" onClick={() => void agregar()} disabled={enviando || marcadas.size === 0}>Agregar {marcadas.size || ''}</button>{' '}
      <button onClick={onCancelar} disabled={enviando}>Cancelar</button>
    </div>
  );
}
