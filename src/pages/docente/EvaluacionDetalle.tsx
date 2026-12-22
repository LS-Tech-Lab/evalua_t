import AyudaBreve from '../../components/AyudaBreve';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import EditorPregunta, { type DatosPregunta } from '../../components/EditorPregunta';
import { supabase } from '../../lib/supabase';
import type { Curso, Evaluacion, EvaluacionPregunta, Pregunta, Universidad } from '../../lib/tipos';
import { TIPOS, aLocal, deLocal, mensajeError, numero, plural, respuestaEsperada } from '../../lib/util';
import Cargando from '../../components/Cargando';
import ElegirEstudiantes from '../../components/ElegirEstudiantes';
import { estadoEfectivo } from '../../lib/estadoEvaluacion';
import { Mensaje } from '../../components/Avisos';
import { useConfirmar } from '../../components/Confirmar';

type Pestana = 'resumen' | 'preguntas' | 'config';

type Config = {
  titulo: string; instrucciones: string; abre: string; cierra: string;
  tiempo: string; intentos: string; notaMax: string; aleatPreg: boolean; aleatOpc: boolean; sinCopia: boolean;
  maxArch: string; tamMax: string; detalle: boolean;
  notaAlEntregar: boolean; correctas: Evaluacion['mostrar_correctas'];
};

const aConfig = (e: Evaluacion): Config => ({
  titulo: e.titulo, instrucciones: e.instrucciones, abre: aLocal(e.abre_en), cierra: aLocal(e.cierra_en),
  tiempo: e.tiempo_limite_min ? String(e.tiempo_limite_min) : '', intentos: String(e.intentos), notaMax: String(e.nota_maxima),
  aleatPreg: e.aleatorio_preguntas, aleatOpc: e.aleatorio_opciones, sinCopia: e.bloquear_copia_pega === true,
  maxArch: String(e.max_archivos), tamMax: String(e.tam_max_mb), detalle: e.mostrar_detalle,
  notaAlEntregar: e.nota_al_entregar, correctas: e.mostrar_correctas,
});

export default function EvaluacionDetalle() {
  const { confirmar, dialogo } = useConfirmar();
  const uni = useOutletContext<Universidad>();
  const { eid } = useParams<{ eid: string }>();
  const [ev, setEv] = useState<Evaluacion | null | undefined>(undefined);
  const [curso, setCurso] = useState<Curso | null>(null);
  const [preguntas, setPreguntas] = useState<EvaluacionPregunta[]>([]);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') ?? 'resumen') as Pestana;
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

  if (ev === undefined) return <Cargando />;
  if (ev === null || !cfg) return <><h1>Evaluación no encontrada</h1><p>No existe en {uni.nombre}.</p><Link className="boton" to="../evaluaciones">Volver a evaluaciones</Link></>;

  const borrador = ev.estado === 'borrador';
  const taller = ev.tipo === 'taller';
  const nombre = taller ? 'taller' : 'examen';
  const editable = borrador && !ev?.plantilla;
  const total = preguntas.reduce((s, p) => s + Number(p.puntaje), 0);
  // Con plantilla, cada estudiante recibe solo una parte de cada grupo: lo que vale SU examen es menor que el banco completo.
  const grupos = ev.plantilla?.grupos ?? {};
  const porEstudiante = ev.plantilla
    ? preguntas.reduce((s, p) => {
        if (!p.grupo || !grupos[p.grupo]) return s + Number(p.puntaje);
        const delGrupo = preguntas.filter((q) => q.grupo === p.grupo);
        return s + (Number(p.puntaje) * grupos[p.grupo].toma) / delGrupo.length;
      }, 0)
    : total;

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
        nota_maxima: Number(cfg.notaMax.replace(',', '.')) || 20, aleatorio_preguntas: cfg.aleatPreg, aleatorio_opciones: cfg.aleatOpc, bloquear_copia_pega: cfg.sinCopia,
      });
    }
    const { error: er } = await supabase.from('evaluacion').update(campos).eq('id', ev.id).eq('universidad_id', uni.id);
    if (er) setError(mensajeError(er)); else { setAviso('Cambios guardados.'); await cargar(); }
  }

  async function cambiarEstado(estado: 'publicada' | 'borrador') {
    if (!ev) return;
    setError(''); setAviso('');
    if (estado === 'publicada' && !(await confirmar({ titulo: 'Publicar el examen', texto: 'Los estudiantes de la unidad curricular podrán verlo desde la fecha de apertura.', boton: 'Publicar' }))) return;
    const { error: er } = await supabase.from('evaluacion').update({ estado }).eq('id', ev.id).eq('universidad_id', uni.id);
    if (er) setError(mensajeError(er, 'No se pudo cambiar el estado.'));
    else { setAviso(estado === 'publicada' ? 'Examen publicado.' : 'El examen volvió a borrador.'); await cargar(); }
  }

  async function alternarNotas(publicar: boolean) {
    if (!ev) return;
    setError(''); setAviso('');
    if (publicar && !(await confirmar({ titulo: 'Publicar las notas', texto: 'Los estudiantes las verán y recibirán un aviso en la plataforma.', boton: 'Publicar notas' }))) return;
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
    if (!(await confirmar({ titulo: 'Quitar pregunta', texto: 'La pregunta saldrá de este examen. Seguirá en el banco.', boton: 'Quitar', peligro: true }))) return;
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

  // Una evaluación publicada cuya hora de cierre ya pasó cuenta como cerrada (el campo `estado` no cambia solo).
  const paso = ev.notas_publicadas ? 3 : estadoEfectivo(ev) === 'publicada' ? 1 : borrador ? 0 : 2;
  const estadoTxt = ['Borrador', 'Publicada', 'Cerrada', 'Notas publicadas'][paso];
  const PASOS = ['Borrador', 'Publicada', 'Cerrada', 'Notas publicadas'];
  const fecha = (v: string | null) => (v ? new Date(v).toLocaleString('es-VE', { dateStyle: 'medium', timeStyle: 'short' }) : 'Sin definir');
  const pestanas: { id: Pestana; texto: string }[] = [
    { id: 'resumen', texto: 'Resumen' },
    ...(taller ? [] : [{ id: 'preguntas' as Pestana, texto: `Preguntas (${preguntas.length})` }]),
    { id: 'config', texto: 'Configuración' },
  ];
  const sec: Pestana = pestanas.some((p) => p.id === tab) ? tab : 'resumen';
  const irA = (t: Pestana) => setParams(t === 'resumen' ? {} : { tab: t }, { replace: true });

  // Siguiente paso recomendado, según el estado.
  let siguiente: { titulo: string; texto: string; boton: React.ReactNode };
  if (borrador) {
    const falta = !taller && preguntas.length === 0;
    siguiente = {
      titulo: `Prepara y publica el ${nombre}`,
      texto: falta ? 'Aún no tiene preguntas. Agrégalas y luego publica.'
        : `Revisa la configuración. Al publicar, los estudiantes de la unidad curricular lo verán desde la fecha de apertura y recibirán un aviso. ${taller ? 'Necesita fechas de apertura y cierre.' : 'Necesita fechas de apertura y cierre.'}`,
      boton: falta
        ? <button className="primario" onClick={() => irA('preguntas')}>Agregar preguntas</button>
        : <button className="primario" onClick={() => void cambiarEstado('publicada')}>Publicar {nombre}</button>,
    };
  } else if (paso === 1) {
    siguiente = {
      titulo: 'Los estudiantes ya pueden entregar',
      texto: taller ? 'Cuando cierre el plazo, califica las entregas y publica las notas.' : 'Sigue el avance en vivo. Cuando cierre el plazo, califica lo pendiente y publica las notas.',
      boton: taller ? <Link className="boton primario" to="entregas">Ver entregas</Link> : <Link className="boton primario" to="en-vivo">Abrir panel en vivo</Link>,
    };
  } else if (paso === 2) {
    siguiente = {
      titulo: 'Publica las notas cuando termines de calificar',
      texto: taller ? 'Todas las entregas deben estar calificadas.' : 'No puede haber respuestas sin calificar. Al publicar, los estudiantes reciben un aviso.',
      boton: <button className="primario" onClick={() => void alternarNotas(true)}>Publicar notas</button>,
    };
  } else {
    siguiente = {
      titulo: 'Las notas están publicadas',
      texto: 'Los estudiantes ya ven su resultado en «Mis notas». Puedes ocultarlas si necesitas corregir algo.',
      boton: <button onClick={() => void alternarNotas(false)}>Ocultar notas</button>,
    };
  }

  return (
    <>
      {dialogo}
      <nav aria-label="Ruta" className="migas"><Link to="../evaluaciones">Evaluaciones</Link><span aria-hidden="true">/</span><span>{ev.titulo}</span></nav>
      <header className="cab-pagina">
        <div>
          <h1>{ev.titulo}</h1>
          <p className="suave">{curso ? `${curso.codigo} · ${curso.nombre}` : ''}{' '}<span className={`etiqueta ${paso > 0 ? 'ok' : ''}`}>{estadoTxt}</span>{ev.solo_elegidos && <> <span className="etiqueta alerta">Solo estudiantes elegidos</span></>}</p>
        </div>
        {!borrador && (
          <div className="acciones-cab">
            <Link className="boton" to={taller ? 'entregas' : 'calificar'}>Calificar</Link>
            <Link className="boton" to="reporte">Reporte</Link>
            {!taller && <Link className="boton" to="en-vivo">En vivo</Link>}
          </div>
        )}
      </header>

      <ol className="pasos" aria-label="Avance de la evaluación">
        {PASOS.map((t, i) => (
          <li key={t} className={i < paso ? 'hecho' : i === paso ? 'actual' : ''} aria-current={i === paso ? 'step' : undefined}>
            <span className="punto" aria-hidden="true">{i < paso ? '✓' : i + 1}</span>{t}
          </li>
        ))}
      </ol>

      <div className="avisos" aria-live="polite">
        <Mensaje tipo="error" texto={error} />
        <Mensaje tipo="ok" texto={aviso} />
      </div>

      <div className="pestanas" role="tablist" aria-label="Secciones">
        {pestanas.map((p) => (
          <button key={p.id} role="tab" id={`t-${p.id}`} aria-selected={sec === p.id} aria-controls={`s-${p.id}`}
            className={sec === p.id ? 'activa' : ''} onClick={() => irA(p.id)}>{p.texto}</button>
        ))}
      </div>

      {sec === 'resumen' && (
        <div role="tabpanel" id="s-resumen" aria-labelledby="t-resumen">
          <section className="panel siguiente">
            <div>
              <h2>{siguiente.titulo}</h2>
              <p>{siguiente.texto}</p>
            </div>
            <div className="siguiente-boton">{siguiente.boton}</div>
          </section>

          <section className="panel" aria-labelledby="datos">
            <h2 id="datos">Datos clave</h2>
            <dl className="datos-clave datos-tiles">
              <div><dt>Abre</dt><dd>{fecha(ev.abre_en)}</dd></div>
              <div><dt>Cierra</dt><dd>{fecha(ev.cierra_en)}</dd></div>
              {taller ? (
                <>
                  <div><dt>Archivos por entrega</dt><dd>hasta {ev.max_archivos}</dd></div>
                  <div><dt>Tamaño por archivo</dt><dd>hasta {ev.tam_max_mb} MB</dd></div>
                </>
              ) : (
                <>
                  <div><dt>Tiempo límite</dt><dd>{ev.tiempo_limite_min ? `${ev.tiempo_limite_min} min` : 'Sin límite'}</dd></div>
                  <div><dt>Intentos</dt><dd>{ev.intentos}</dd></div>
                  <div><dt>Preguntas</dt><dd>{ev.plantilla ? `${preguntas.length} en el banco · cada estudiante recibe un examen de ${numero(porEstudiante)} puntos` : `${preguntas.length} · ${numero(total)} puntos`}</dd></div>
                </>
              )}
              <div><dt>Nota máxima</dt><dd>{numero(ev.nota_maxima)}</dd></div>
            </dl>
            <div className="acciones" style={{ marginTop: '1rem' }}><button className="chico" onClick={() => irA('config')}>Cambiar configuración</button></div>
          </section>

          <ElegirEstudiantes uni={uni} ev={ev} onGuardado={() => void cargar()} />

          {!borrador && (
            <section className="panel" aria-labelledby="mas">
              <h2 id="mas">Otras opciones</h2>
              <p className="suave">Volver a borrador solo es posible si nadie ha empezado y las notas no están publicadas. Así puedes cambiar preguntas y reglas.</p>
              <button onClick={() => void cambiarEstado('borrador')} disabled={ev.notas_publicadas}>Volver a borrador</button>
            </section>
          )}
        </div>
      )}

      {sec === 'preguntas' && !taller && (
        <section className="panel" role="tabpanel" id="s-preguntas" aria-labelledby="t-preguntas">
          {ev.plantilla ? (
            <>
              <h2>{plural(preguntas.length, 'pregunta', 'preguntas')} en el banco de la plantilla</h2>
              <p>No todos los estudiantes reciben las {preguntas.length}. En los grupos {Object.entries(grupos).map(([g, v]) => `«${g}» (toma ${v.toma})`).join(' y ') || '—'} se sortean algunas preguntas por estudiante; las demás las reciben todos. Por eso cada examen vale {numero(porEstudiante)} puntos y no {numero(total)}.</p>
              <p className="suave">Los {numero(total)} puntos son la suma de todo el banco, solo para referencia. La nota se calcula sobre {numero(ev.nota_maxima)} con los puntos del examen de cada estudiante.</p>
            </>
          ) : (
            <>
              <h2>{preguntas.length} {preguntas.length === 1 ? 'pregunta' : 'preguntas'} · {numero(total)} puntos</h2>
              <p className="suave">La nota se calcula sobre {numero(ev.nota_maxima)}: puntos obtenidos ÷ {numero(total)} × {numero(ev.nota_maxima)}.</p>
            </>
          )}

          {!borrador && !ev.plantilla && <p className="vacio">Las preguntas solo se pueden cambiar en borrador.</p>}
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
              <button className="primario" onClick={() => setModo('nueva')}>+ Nueva pregunta</button>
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
        </section>
      )}

      {sec === 'config' && (
        <form onSubmit={guardarConfig} role="tabpanel" id="s-config" aria-labelledby="t-config">
          {!borrador && <p className="vacio">Ya está publicado: solo puedes cambiar el título, las instrucciones, las fechas y lo que ven los estudiantes. Lo demás está bloqueado para que nadie sea evaluado con reglas distintas.</p>}

          <section className="panel">
            <h2>General</h2>
            <label htmlFor="c-tit">Título</label>
            <input id="c-tit" value={cfg.titulo} onChange={(e) => set('titulo', e.target.value)} required maxLength={160} />
            <label htmlFor="c-ins">Instrucciones para el estudiante</label>
            <textarea id="c-ins" rows={3} value={cfg.instrucciones} onChange={(e) => set('instrucciones', e.target.value)} maxLength={5000} />
          </section>

          <section className="panel">
            <h2>Fechas y reglas</h2>
            {!taller && (
              <AyudaBreve titulo="¿Cómo se combinan fechas, tiempo e intentos?">
                <p>El estudiante puede empezar entre «Abre» y «Cierra». Al empezar, su reloj corre por el tiempo límite, pero nunca pasa de la hora de cierre.</p>
                <p>Cada vez que empieza de nuevo gasta un intento. Si se acaba el tiempo, el examen se envía solo con lo que respondió.</p>
                <p>El orden aleatorio cambia por estudiante pero se mantiene si retoma su examen. Lo que no está bloqueado aquí se puede cambiar mientras sea borrador.</p>
              </AyudaBreve>
            )}
            <div className="formulario fila">
              <div><label htmlFor="c-ab">Abre</label><input id="c-ab" type="datetime-local" value={cfg.abre} onChange={(e) => set('abre', e.target.value)} /></div>
              <div><label htmlFor="c-ci">Cierra</label><input id="c-ci" type="datetime-local" value={cfg.cierra} onChange={(e) => set('cierra', e.target.value)} /></div>
              {taller ? (
                <>
                  <div><label htmlFor="c-ma">Archivos máximos (1–5)</label><input id="c-ma" inputMode="numeric" value={cfg.maxArch} onChange={(e) => set('maxArch', e.target.value)} disabled={!borrador} /></div>
                  <div><label htmlFor="c-tm">Tamaño por archivo (MB, 1–25)</label><input id="c-tm" inputMode="numeric" value={cfg.tamMax} onChange={(e) => set('tamMax', e.target.value)} disabled={!borrador} /></div>
                </>
              ) : (
                <>
                  <div><label htmlFor="c-ti">Tiempo límite (min)</label><input id="c-ti" inputMode="numeric" value={cfg.tiempo} onChange={(e) => set('tiempo', e.target.value)} disabled={!borrador} placeholder="Sin límite" /></div>
                  <div><label htmlFor="c-in">Intentos</label><input id="c-in" inputMode="numeric" value={cfg.intentos} onChange={(e) => set('intentos', e.target.value)} disabled={!borrador} /></div>
                </>
              )}
              <div><label htmlFor="c-nm">Nota máxima</label><input id="c-nm" inputMode="decimal" value={cfg.notaMax} onChange={(e) => set('notaMax', e.target.value)} disabled={!borrador} /></div>
            </div>
            {!taller && (
              <>
                <label className="radio-linea"><input type="checkbox" checked={cfg.aleatPreg} onChange={(e) => set('aleatPreg', e.target.checked)} disabled={!borrador} /> Orden aleatorio de preguntas</label>
                <label className="radio-linea"><input type="checkbox" checked={cfg.aleatOpc} onChange={(e) => set('aleatOpc', e.target.checked)} disabled={!borrador} /> Orden aleatorio de opciones</label>
                <label className="radio-linea"><input type="checkbox" checked={cfg.sinCopia} onChange={(e) => set('sinCopia', e.target.checked)} disabled={!borrador} /> Bloquear copiar y pegar en las respuestas</label>
                <p className="suave">Evita copiar, cortar y pegar dentro del examen y deja el intento anotado en el reporte de integridad. Apagado por defecto. El estudiante recibe un aviso antes de empezar.</p>
                <p className="suave">El tiempo corre desde que el estudiante comienza y nunca pasa de la hora de cierre.</p>
              </>
            )}
          </section>

          {!taller && (
            <section className="panel">
              <h2>Qué ve el estudiante</h2>
              <label className="radio-linea"><input type="checkbox" checked={cfg.notaAlEntregar} onChange={(e) => set('notaAlEntregar', e.target.checked)} /> Ver su nota apenas entrega, sin esperar a «Publicar notas»</label>
              <label className="radio-linea"><input type="checkbox" checked={cfg.detalle} onChange={(e) => set('detalle', e.target.checked)} /> Ver sus respuestas y el puntaje por pregunta cuando publique las notas</label>
              <label htmlFor="cor">Mostrar la respuesta correcta de sus errores</label>
              <select id="cor" value={cfg.correctas} onChange={(e) => set('correctas', e.target.value as Config['correctas'])}>
                <option value="nunca">Nunca</option>
                <option value="al_entregar">Al entregar</option>
                <option value="al_cerrar">Después del cierre</option>
              </select>
              <p className="suave">Elige «después del cierre» si algún estudiante aún puede rendir: así nadie ve las respuestas antes de tiempo.</p>
            </section>
          )}

          <div className="barra-guardar">
            <button type="button" onClick={() => setCfg(aConfig(ev))}>Descartar cambios</button>
            <button className="primario">Guardar cambios</button>
          </div>
        </form>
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
      .then(({ data, error: e }) => { if (e) { setError('No se pudo cargar el banco de preguntas.'); setLista([]); } else setLista((data ?? []) as Pregunta[]); });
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
      {!lista ? <Cargando /> : lista.length === 0 ? <p className="vacio">El banco de esta unidad curricular está vacío.</p> : (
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
      <Mensaje tipo="error" texto={error} />
      <button className="primario" onClick={() => void agregar()} disabled={enviando || marcadas.size === 0}>Agregar {marcadas.size || ''}</button>{' '}
      <button onClick={onCancelar} disabled={enviando}>Cancelar</button>
    </div>
  );
}
