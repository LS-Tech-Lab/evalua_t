import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { Encabezado, MenuEvaluacion } from '../../components/Encabezado';
import { supabase } from '../../lib/supabase';
import type { Evaluacion, EvaluacionPregunta, IntentoDocente, RespuestaDocente, Universidad } from '../../lib/tipos';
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
        <RevisionIntento key={abierto} uni={uni} intento={intentos.find((i) => i.id === abierto)!} nombre={nombres[intentos.find((i) => i.id === abierto)!.membresia_id] ?? ''}
          preguntas={preguntas} onCambio={cargar} onError={setError} onCerrar={() => setAbierto(null)} />
      )}
    </>
  );
}

// ----------------------------------------------------------------- revisión

function RevisionIntento({ uni, intento, nombre, preguntas, onCambio, onError, onCerrar }: {
  uni: Universidad; intento: IntentoDocente; nombre: string; preguntas: EvaluacionPregunta[];
  onCambio: () => Promise<void>; onError: (m: string) => void; onCerrar: () => void;
}) {
  const [resp, setResp] = useState<Record<string, RespuestaDocente> | null>(null);
  const panel = useRef<HTMLElement>(null);
  // Solo las preguntas que le tocaron a este estudiante (en exámenes con sorteo) y con sus números propios.
  const sorteadas = intento.variables?.preguntas;
  const lista = sorteadas && sorteadas.length ? preguntas.filter((p) => sorteadas.includes(p.id)) : preguntas;
  const vars = intento.variables?.vars ?? {};

  // Al abrir, baja hasta la revisión: aparece debajo de la tabla y podía quedar fuera de la pantalla.
  useEffect(() => { panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, []);

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('respuesta').select('*').eq('intento_id', intento.id).eq('universidad_id', uni.id);
    if (error) onError('No se pudieron cargar las respuestas.');
    else setResp(Object.fromEntries((data as RespuestaDocente[]).map((r) => [r.evaluacion_pregunta_id, r])));
  }, [intento.id, uni.id, onError]);
  useEffect(() => { void cargar(); }, [cargar]);

  return (
    <section className="panel" ref={panel} aria-label={`Respuestas de ${nombre}`}>
      <h2>{nombre} · intento {intento.numero}</h2>
      <p><button onClick={onCerrar}>Cerrar revisión</button></p>
      <p className="suave">
        {numero(intento.puntos_obtenidos)} de {numero(intento.puntos_posibles)} puntos
        {intento.nota != null ? ` · nota ${numero(intento.nota)}` : ' · la nota se calcula al terminar de calificar'}
      </p>
      {!resp ? <Cargando /> : (
        <ol className="lista-preguntas">
          {lista.map((p) => (
            <TarjetaRespuesta key={p.id} pregunta={p} respuesta={resp[p.id]} vars={vars}
              onGuardado={async () => { await cargar(); await onCambio(); }} onError={onError} />
          ))}
        </ol>
      )}
    </section>
  );
}

function TarjetaRespuesta({ pregunta: p, respuesta: r, vars, onGuardado, onError }: {
  pregunta: EvaluacionPregunta; respuesta?: RespuestaDocente; vars: Record<string, number>; onGuardado: () => Promise<void>; onError: (m: string) => void;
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

      <div className="formulario fila">
        <div>
          <label htmlFor={`pt-${p.id}`}>Puntaje (0 a {numero(p.puntaje)})</label>
          <input id={`pt-${p.id}`} inputMode="decimal" value={puntaje} onChange={(e) => setPuntaje(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`co-${p.id}`}>Comentario para el estudiante</label>
          <input id={`co-${p.id}`} value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={2000} />
        </div>
        <button className="primario" onClick={() => void guardar()} disabled={guardando}>{pendiente ? 'Calificar' : 'Cambiar'}</button>
      </div>
      <Mensaje tipo="ok" texto={ok} />
    </li>
  );
}
