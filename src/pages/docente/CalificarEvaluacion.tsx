import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { Encabezado, MenuEvaluacion } from '../../components/Encabezado';
import { supabase } from '../../lib/supabase';
import { iaNotaApi } from '../../lib/api';
import type { Evaluacion, EvaluacionPregunta, IntentoDocente, RespuestaDocente, SugerenciaNota, Universidad } from '../../lib/tipos';
import { TIPOS, fecha, mensajeError, numero, plural, respuestaEsperada } from '../../lib/util';
import Cargando from '../../components/Cargando';
import { useTabla } from '../../lib/useTabla';
import { BuscarTabla, ThOrden } from '../../components/TablaTools';
import { Mensaje } from '../../components/Avisos';

export default function CalificarEvaluacion() {
  const uni = useOutletContext<Universidad>();
  const { eid } = useParams<{ eid: string }>();
  const [ev, setEv] = useState<Evaluacion | null | undefined>(undefined);
  const [preguntas, setPreguntas] = useState<EvaluacionPregunta[]>([]);
  const [intentos, setIntentos] = useState<IntentoDocente[]>([]);
  const [nombres, setNombres] = useState<Record<string, string>>({});
  const [soloPendientes, setSoloPendientes] = useState(false);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    const { data: e } = await supabase.from('evaluacion').select('*').eq('id', eid ?? '').eq('universidad_id', uni.id).maybeSingle();
    setEv((e as Evaluacion | null) ?? null);
    if (!e) return;
    const [{ data: p }, { data: i }] = await Promise.all([
      supabase.from('evaluacion_pregunta').select('*').eq('evaluacion_id', e.id).eq('universidad_id', uni.id).order('orden').order('id'),
      supabase.from('intento_examen').select('*').eq('evaluacion_id', e.id).eq('universidad_id', uni.id).order('iniciado_en', { ascending: false }),
    ]);
    setPreguntas((p ?? []) as EvaluacionPregunta[]);
    const lista = (i ?? []) as IntentoDocente[];
    setIntentos(lista);
    const ids = [...new Set(lista.map((x) => x.membresia_id))];
    if (ids.length) {
      const { data: m } = await supabase.from('membresia').select('id, nombre').in('id', ids).eq('universidad_id', uni.id);
      setNombres(Object.fromEntries((m ?? []).map((x) => [x.id, x.nombre])));
    }
  }, [eid, uni.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  const base = soloPendientes ? intentos.filter((i) => i.pendientes > 0) : intentos;
  const t = useTabla<IntentoDocente>(base, {
    nombre: (i) => nombres[i.membresia_id] ?? '', numero: (i) => i.numero, estado: (i) => i.estado,
    enviado: (i) => (i.enviado_en ? Date.parse(i.enviado_en) : null), puntos: (i) => Number(i.puntos_obtenidos),
    pendientes: (i) => i.pendientes, nota: (i) => (i.nota == null ? null : Number(i.nota)),
  }, (i) => `${nombres[i.membresia_id] ?? ''} ${i.estado === 'en_curso' ? 'en curso' : 'enviado'}`);
  if (ev === undefined) return <Cargando />;
  if (ev === null) return <><h1>Examen no encontrado</h1><Link className="boton" to="../evaluaciones">Volver a evaluaciones</Link></>;

  const enviados = intentos.filter((i) => i.estado === 'enviado');
  const conNota = enviados.filter((i) => i.nota != null);
  const promedio = conNota.length ? conNota.reduce((s, i) => s + Number(i.nota), 0) / conNota.length : null;
  const visibles = intentos.filter((i) => !soloPendientes || i.pendientes > 0);

  // Cola para calificar seguido: estudiantes con respuestas pendientes, por nombre y a partir del que está abierto.
  const nombreDe = (i: IntentoDocente) => nombres[i.membresia_id] ?? '';
  const porNombre = [...enviados].sort((a, b) => nombreDe(a).localeCompare(nombreDe(b), 'es') || a.numero - b.numero);
  const pos = porNombre.findIndex((i) => i.id === abierto);
  const otros = [...porNombre.slice(pos + 1), ...porNombre.slice(0, Math.max(pos, 0))].filter((i) => i.pendientes > 0);
  const conPendientes = enviados.filter((i) => i.pendientes > 0);
  const cola = { siguiente: otros[0]?.id ?? null, respuestas: conPendientes.reduce((s, i) => s + i.pendientes, 0), estudiantes: conPendientes.length };

  return (
    <>
      <Encabezado migas={[{ texto: 'Evaluaciones', a: `/u/${uni.id}/evaluaciones` }, { texto: ev.titulo, a: `/u/${uni.id}/evaluaciones/${ev.id}` }, { texto: 'Calificar' }]}
        titulo={ev.titulo} sub="Calificar intentos" />
      <MenuEvaluacion base={`/u/${uni.id}/evaluaciones/${ev.id}`} tipo="examen" />
      <p className="suave">
        {plural(intentos.length, 'intento', 'intentos')} · {plural(enviados.length, 'enviado', 'enviados')} · {enviados.filter((i) => i.pendientes > 0).length} por calificar
        {promedio != null && <> · promedio {numero(promedio)} / {numero(ev.nota_maxima)}</>}
      </p>
      <Mensaje tipo="error" texto={error} />
      <label className="radio-linea">
        <input type="checkbox" checked={soloPendientes} onChange={(e) => setSoloPendientes(e.target.checked)} /> Solo los que tienen respuestas por calificar
      </label>

      {visibles.length === 0 ? <p className="vacio">No hay intentos para mostrar.</p> : (
        <>
        <BuscarTabla valor={t.consulta} onCambio={t.setConsulta} total={visibles.length} mostrados={t.visibles.length} etiqueta="Buscar estudiante" />
        <div className="tabla-envoltura tabla-fija">
          <table><caption className="solo-lectores">Intentos por calificar</caption>
            <thead><tr>
              <ThOrden clave="nombre" orden={t.orden} onOrden={t.alternar}>Estudiante</ThOrden>
              <ThOrden clave="numero" orden={t.orden} onOrden={t.alternar}>N°</ThOrden>
              <ThOrden clave="estado" orden={t.orden} onOrden={t.alternar}>Estado</ThOrden>
              <ThOrden clave="enviado" orden={t.orden} onOrden={t.alternar}>Enviado</ThOrden>
              <ThOrden clave="puntos" orden={t.orden} onOrden={t.alternar}>Puntos</ThOrden>
              <ThOrden clave="pendientes" orden={t.orden} onOrden={t.alternar}>Por calificar</ThOrden>
              <ThOrden clave="nota" orden={t.orden} onOrden={t.alternar}>Nota</ThOrden>
              <th scope="col"><span className="solo-lectores">Acciones</span></th>
            </tr></thead>
            <tbody>
              {t.visibles.map((i) => (
                <tr key={i.id}>
                  <td>{nombres[i.membresia_id] ?? '—'}</td>
                  <td>{i.numero}</td>
                  <td>{i.estado === 'en_curso' ? <span className="etiqueta">En curso</span> : 'Enviado'}</td>
                  <td>{fecha(i.enviado_en)}</td>
                  <td>{numero(i.puntos_obtenidos)} / {numero(i.puntos_posibles)}</td>
                  <td>{i.estado === 'enviado' && i.pendientes > 0 ? <span className="etiqueta alerta">{i.pendientes}</span> : '—'}</td>
                  <td>{i.nota == null ? '—' : numero(i.nota)}</td>
                  <td>{i.estado === 'enviado' && <button onClick={() => setAbierto(abierto === i.id ? null : i.id)}>{abierto === i.id ? 'Cerrar' : 'Revisar'}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}

      {abierto && (
        <RevisionIntento key={abierto} cola={cola} onAbrir={setAbierto} uni={uni} intento={intentos.find((i) => i.id === abierto)!} nombre={nombres[intentos.find((i) => i.id === abierto)!.membresia_id] ?? ''}
          preguntas={preguntas} onCambio={cargar} onError={setError} onCerrar={() => setAbierto(null)} />
      )}
    </>
  );
}

// ----------------------------------------------------------------- revisión

function RevisionIntento({ uni, intento, nombre, preguntas, cola, onAbrir, onCambio, onError, onCerrar }: {
  uni: Universidad; intento: IntentoDocente; nombre: string; preguntas: EvaluacionPregunta[];
  cola: { siguiente: string | null; respuestas: number; estudiantes: number }; onAbrir: (id: string) => void;
  onCambio: () => Promise<void>; onError: (m: string) => void; onCerrar: () => void;
}) {
  const [resp, setResp] = useState<Record<string, RespuestaDocente> | null>(null);
  const [criterios, setCriterios] = useState<Record<string, string>>({});
  const [sugeridas, setSugeridas] = useState<Record<string, SugerenciaNota>>({});
  const panel = useRef<HTMLElement>(null);
  // Solo las preguntas que le tocaron a este estudiante (en exámenes con sorteo) y con sus números propios.
  const sorteadas = intento.variables?.preguntas;
  const lista = sorteadas && sorteadas.length ? preguntas.filter((p) => sorteadas.includes(p.id)) : preguntas;
  const vars = intento.variables?.vars ?? {};

  // Al abrir, baja hasta la revisión: aparece debajo de la tabla y podía quedar fuera de la pantalla.
  useEffect(() => { panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, []);

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('respuesta').select('*').eq('intento_id', intento.id).eq('universidad_id', uni.id);
    if (error) { onError('No se pudieron cargar las respuestas.'); return; }
    const respuestas = data as RespuestaDocente[];
    // Criterios y sugerencias ya pedidas (así no se paga dos veces). Si fallan, se puede calificar a mano igual.
    const ensayos = preguntas.filter((p) => p.tipo === 'ensayo').map((p) => p.id);
    if (ensayos.length) {
      const [{ data: c }, { data: s }] = await Promise.all([
        supabase.from('criterio_correccion').select('evaluacion_pregunta_id, texto').in('evaluacion_pregunta_id', ensayos).eq('universidad_id', uni.id),
        supabase.from('ia_sugerencia').select('respuesta_id, resultado').in('respuesta_id', respuestas.map((r) => r.id))
          .eq('universidad_id', uni.id).eq('estado', 'listo').order('creado_en'),
      ]);
      setCriterios(Object.fromEntries((c ?? []).map((x) => [x.evaluacion_pregunta_id, x.texto])));
      setSugeridas(Object.fromEntries((s ?? []).map((x) => [x.respuesta_id, x.resultado as SugerenciaNota])));
    }
    setResp(Object.fromEntries(respuestas.map((r) => [r.evaluacion_pregunta_id, r])));
  }, [intento.id, uni.id, preguntas, onError]);
  useEffect(() => { void cargar(); }, [cargar]);

  // Guarda los criterios en la pregunta o en todas las de desarrollo de su grupo (por ejemplo, los casos sorteados).
  async function guardarCriterios(p: EvaluacionPregunta, texto: string, todoElGrupo: boolean): Promise<boolean> {
    const ids = todoElGrupo && p.grupo ? preguntas.filter((q) => q.tipo === 'ensayo' && q.grupo === p.grupo).map((q) => q.id) : [p.id];
    const limpio = texto.trim();
    const { error } = limpio
      ? await supabase.from('criterio_correccion').upsert(ids.map((id) => ({ evaluacion_pregunta_id: id, universidad_id: uni.id, texto: limpio })))
      : await supabase.from('criterio_correccion').delete().in('evaluacion_pregunta_id', ids).eq('universidad_id', uni.id);
    if (error) { onError(mensajeError(error, 'No se pudieron guardar los criterios.')); return false; }
    setCriterios((c) => ({ ...c, ...Object.fromEntries(ids.map((id) => [id, limpio])) }));
    return true;
  }

  // Arriba lo que se corrige a mano (desarrollo, pendientes y lo ya calificado por el docente); lo automático, plegado.
  const aMano = (p: EvaluacionPregunta) => p.tipo === 'ensayo' || (!!resp?.[p.id] && (resp[p.id].puntaje == null || !!resp[p.id].calificado_en));
  const manuales = lista.filter(aMano);
  const automaticas = lista.filter((p) => !aMano(p));
  const tarjetas = (ps: EvaluacionPregunta[]) => (
    <ol className="lista-preguntas">
      {ps.map((p) => (
        <TarjetaRespuesta key={p.id} uni={uni} pregunta={p} respuesta={resp?.[p.id]} vars={vars}
          criterios={criterios[p.id] ?? ''} sugerida={resp?.[p.id] ? sugeridas[resp[p.id].id] : undefined} onCriterios={guardarCriterios}
          onGuardado={async () => { await cargar(); await onCambio(); }} onError={onError} />
      ))}
    </ol>
  );
  const barra = (
    <div className="acciones">
      {cola.siguiente && (
        <button className={intento.pendientes === 0 ? 'primario' : undefined} onClick={() => { onError(''); onAbrir(cola.siguiente!); }}>Siguiente por calificar</button>
      )}
      <button onClick={onCerrar}>Cerrar revisión</button>
      <span className="suave" role="status">
        {cola.respuestas === 0 ? 'No queda nada por calificar.'
          : `Por calificar: ${plural(cola.respuestas, 'respuesta', 'respuestas')} de ${plural(cola.estudiantes, 'intento', 'intentos')}.`}
      </span>
    </div>
  );

  return (
    <section className="panel" ref={panel} aria-label={`Respuestas de ${nombre}`}>
      <h2>{nombre} · intento {intento.numero}</h2>
      {barra}
      <p className="suave">
        {numero(intento.puntos_obtenidos)} de {numero(intento.puntos_posibles)} puntos
        {intento.nota != null ? ` · nota ${numero(intento.nota)}` : ' · la nota se calcula al terminar de calificar'}
      </p>
      {!resp ? <Cargando /> : manuales.length === 0 ? tarjetas(automaticas) : (
        <>
          {tarjetas(manuales)}
          {automaticas.length > 0 && (
            <details>
              <summary>Ver las automáticas ({automaticas.length})</summary>
              {tarjetas(automaticas)}
            </details>
          )}
          {barra}
        </>
      )}
    </section>
  );
}

function TarjetaRespuesta({ uni, pregunta: p, respuesta: r, vars, criterios, sugerida, onCriterios, onGuardado, onError }: {
  uni: Universidad; pregunta: EvaluacionPregunta; respuesta?: RespuestaDocente; vars: Record<string, number>;
  criterios: string; sugerida?: SugerenciaNota; onCriterios: (p: EvaluacionPregunta, texto: string, todoElGrupo: boolean) => Promise<boolean>;
  onGuardado: () => Promise<void>; onError: (m: string) => void;
}) {
  const [puntaje, setPuntaje] = useState(r?.puntaje == null ? '' : String(r.puntaje));
  const [comentario, setComentario] = useState(r?.comentario ?? '');
  const [guardando, setGuardando] = useState(false);
  const [ok, setOk] = useState('');

  const textoRespuesta = !r ? '' : p.tipo === 'opcion_multiple' || p.tipo === 'verdadero_falso'
    ? (p.opciones.find((o) => o.id === r.valor.opcion)?.texto ?? '')
    : (r.valor.texto ?? '');

  async function guardar() {
    if (!r) return;
    const n = Number(puntaje.replace(',', '.'));
    if (puntaje.trim() === '' || !Number.isFinite(n)) { onError('Escribe un puntaje.'); return; }
    setGuardando(true); setOk(''); onError('');
    const { error } = await supabase.rpc('calificar_respuesta', { p_respuesta: r.id, p_puntaje: n, p_comentario: comentario || null });
    setGuardando(false);
    if (error) onError(mensajeError(error, 'No se pudo guardar la calificación.'));
    else { setOk('Guardado'); await onGuardado(); }
  }

  const pendiente = r && r.puntaje == null;
  return (
    <li className={pendiente ? 'pendiente' : undefined}>
      <div className="meta">
        <span className="etiqueta">{TIPOS[p.tipo]}</span><span className="suave">máx. {numero(p.puntaje)} pt</span>
        {r?.es_correcta === true && <span className="etiqueta ok">Correcta</span>}
        {r?.es_correcta === false && p.tipo !== 'ensayo' && <span className="etiqueta alerta">Incorrecta</span>}
        {pendiente && <span className="etiqueta alerta">Por calificar</span>}
      </div>
      <p className="enunciado">{p.enunciado.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]).replace('.', ',') : m))}</p>
      <p><strong>Respuesta del estudiante:</strong></p>
      <blockquote className="respuesta-estudiante">{textoRespuesta.trim() ? textoRespuesta : <em className="suave">(en blanco)</em>}</blockquote>
      {p.tipo !== 'ensayo' && <p className="suave">Esperada: {respuestaEsperada(p)}</p>}
      {r?.calificado_en && <p className="suave">Calificada a mano el {fecha(r.calificado_en)}</p>}

      {p.tipo === 'ensayo' && r && (
        <SugerenciaIA uni={uni} pregunta={p} respuesta={r} criterios={criterios} inicial={sugerida} hayTexto={!!textoRespuesta.trim()}
          onCriterios={onCriterios} onError={onError}
          onUsar={(s) => { setPuntaje(String(s.puntaje).replace('.', ',')); if (!comentario.trim()) setComentario(s.comentario); setOk(''); }} />
      )}

      <div className="formulario calificar-campos">
        <div>
          <label htmlFor={`pt-${p.id}`}>Puntaje (0 a {numero(p.puntaje)})</label>
          <input id={`pt-${p.id}`} inputMode="decimal" value={puntaje} onChange={(e) => setPuntaje(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`co-${p.id}`}>Comentario para el estudiante</label>
          <textarea id={`co-${p.id}`} rows={4} value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={2000} />
        </div>
        <div className="acciones">
          <button className="primario" onClick={() => void guardar()} disabled={guardando}>{pendiente ? 'Calificar' : 'Cambiar'}</button>
          <span className="suave" role="status">{ok}</span>
        </div>
      </div>
    </li>
  );
}

// ----------------------------------------------------------------- sugerencia de la IA

function SugerenciaIA({ uni, pregunta: p, respuesta: r, criterios, inicial, hayTexto, onCriterios, onUsar, onError }: {
  uni: Universidad; pregunta: EvaluacionPregunta; respuesta: RespuestaDocente; criterios: string; inicial?: SugerenciaNota; hayTexto: boolean;
  onCriterios: (p: EvaluacionPregunta, texto: string, todoElGrupo: boolean) => Promise<boolean>;
  onUsar: (s: SugerenciaNota) => void; onError: (m: string) => void;
}) {
  const [texto, setTexto] = useState(criterios);
  const [grupo, setGrupo] = useState(!!p.grupo);
  const [sug, setSug] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  const [ok, setOk] = useState('');
  useEffect(() => { setTexto(criterios); }, [criterios]);

  async function guardar() {
    setOk(''); onError('');
    if (await onCriterios(p, texto, grupo)) setOk('Criterios guardados');
  }
  async function sugerir() {
    setOcupado(true); setOk(''); onError('');
    try { setSug(await iaNotaApi.sugerir(uni.id, r.id)); }
    catch (e) { onError(e instanceof Error ? e.message : 'No se pudo pedir la sugerencia.'); }
    setOcupado(false);
  }

  return (
    <div className="formulario">
      <details open={!criterios}>
        <summary>Criterios de corrección (el estudiante no los ve)</summary>
        <label htmlFor={`cr-${p.id}`}>Puntos de cada criterio y qué se espera</label>
        <textarea id={`cr-${p.id}`} rows={5} maxLength={4000} value={texto} onChange={(e) => setTexto(e.target.value)} />
        {p.grupo && (
          <label className="radio-linea">
            <input type="checkbox" checked={grupo} onChange={(e) => setGrupo(e.target.checked)} /> Guardar en todas las preguntas de desarrollo de este grupo
          </label>
        )}
        <div className="acciones">
          <button onClick={() => void guardar()}>Guardar criterios</button>
          <span className="suave" role="status">{ok}</span>
        </div>
      </details>
      <p>
        <button onClick={() => void sugerir()} disabled={ocupado || !hayTexto || !criterios}>
          {ocupado ? 'Revisando…' : sug ? 'Sugerir de nuevo' : 'Sugerir nota con IA'}
        </button>
      </p>
      <p className="suave">Se envían la pregunta, los criterios y la respuesta, sin nombre ni cédula. La nota la decides tú.</p>
      {sug && (
        <div role="status">
          <p><strong>Sugerencia: {numero(sug.puntaje)} de {numero(p.puntaje)}</strong> (sin guardar)</p>
          {sug.alerta && <p><span className="etiqueta alerta">Revisar</span> {sug.alerta}</p>}
          <ul>{sug.criterios.map((c, n) => <li key={n}>{c.criterio}: {numero(c.puntos)} / {numero(c.maximo)}. {c.razon}</li>)}</ul>
          <p>Comentario propuesto: {sug.comentario || '(ninguno)'}</p>
          <p><button onClick={() => onUsar(sug)}>Usar esta nota</button></p>
        </div>
      )}
    </div>
  );
}
