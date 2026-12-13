import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { adminEvalApi } from '../../lib/api';
import { Encabezado, MenuEvaluacion } from '../../components/Encabezado';
import { supabase } from '../../lib/supabase';
import type { EntregaFila, Evaluacion, RubricaDocente, Universidad } from '../../lib/tipos';
import EditorRubrica from '../../components/EditorRubrica';
import CalificarRubrica from '../../components/CalificarRubrica';
import { aLocal, deLocal, fecha, mensajeError, numero } from '../../lib/util';
import Cargando from '../../components/Cargando';
import { useTabla } from '../../lib/useTabla';
import { BuscarTabla, ThOrden } from '../../components/TablaTools';
import { Mensaje } from '../../components/Avisos';
import { useConfirmar } from '../../components/Confirmar';

const mb = (b: number) => `${(b / 1048576).toFixed(b < 1048576 ? 2 : 1)} MB`;

export default function EntregasTaller() {
  const { confirmar, dialogo } = useConfirmar();
  const uni = useOutletContext<Universidad>();
  const { eid } = useParams<{ eid: string }>();
  const [ev, setEv] = useState<Evaluacion | null | undefined>(undefined);
  const [filas, setFilas] = useState<EntregaFila[]>([]);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [rubrica, setRubrica] = useState<RubricaDocente>({ criterios: [], usada: false, puntajes: [] });

  const cargar = useCallback(async () => {
    const { data: e } = await supabase.from('evaluacion').select('*').eq('id', eid ?? '').eq('universidad_id', uni.id).eq('tipo', 'taller').maybeSingle();
    setEv((e as Evaluacion | null) ?? null);
    if (!e) return;
    const { data, error: er } = await supabase.rpc('entregas_taller', { p_evaluacion: e.id });
    if (er) setError(mensajeError(er, 'No se pudieron cargar las entregas.')); else setFilas((data ?? []) as EntregaFila[]);
    const { data: r } = await supabase.rpc('rubrica_docente', { p_evaluacion: e.id });
    if (r) setRubrica(r as RubricaDocente);
  }, [eid, uni.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function descargar(id: string) {
    setError('');
    try { window.open(await adminEvalApi.urlArchivo(uni.id, id), '_blank', 'noopener'); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo descargar.'); }
  }

  async function publicar(publicar: boolean) {
    if (!ev) return;
    setError(''); setAviso('');
    if (publicar && !(await confirmar({ titulo: 'Publicar notas del taller', texto: 'Los estudiantes verán sus notas y recibirán un aviso en la plataforma.', boton: 'Publicar notas' }))) return;
    const { error: er } = await supabase.rpc('publicar_notas', { p_evaluacion: ev.id, p_publicar: publicar });
    if (er) setError(mensajeError(er, 'No se pudo cambiar la publicación.')); else { setAviso(publicar ? 'Notas publicadas.' : 'Notas ocultas.'); await cargar(); }
  }

  const t = useTabla<EntregaFila>(filas, {
    nombre: (f) => f.nombre, archivos: (f) => f.archivos.length, nota: (f) => f.nota,
  }, (f) => `${f.nombre} ${f.archivos.length === 0 ? 'no entregó' : ''}`);
  if (ev === undefined) return <Cargando />;
  if (ev === null) return <><h1>Taller no encontrado</h1><Link className="boton" to="../evaluaciones">Volver a evaluaciones</Link></>;

  const entregaron = filas.filter((f) => f.archivos.length > 0).length;
  return (
    <>
      {dialogo}
      <Encabezado migas={[{ texto: 'Evaluaciones', a: `/u/${uni.id}/evaluaciones` }, { texto: ev.titulo, a: `/u/${uni.id}/evaluaciones/${ev.id}` }, { texto: 'Entregas' }]}
        titulo={ev.titulo} sub="Entregas del taller" />
      <MenuEvaluacion base={`/u/${uni.id}/evaluaciones/${ev.id}`} tipo="taller" />
      <div className="tiles">
        <div className="tile destacado">
          <strong>{entregaron}<small> de {filas.length}</small></strong><span>Entregaron</span>
          <div className="progreso" role="progressbar" aria-valuemin={0} aria-valuemax={filas.length} aria-valuenow={entregaron} aria-label="Entregas recibidas">
            <i style={{ width: filas.length ? `${(100 * entregaron) / filas.length}%` : '0%' }} />
          </div>
        </div>
        <div className="tile"><strong>{numero(ev.nota_maxima)}</strong><span>Nota máxima</span></div>
        <div className="tile"><strong className="fecha">{fecha(ev.cierra_en)}</strong><span>Cierre</span></div>
      </div>
      <Mensaje tipo="error" texto={error} />
      <Mensaje tipo="ok" texto={aviso} />
      <details className="panel rubrica-panel" open={rubrica.criterios.length > 0 || undefined}>
        <summary><strong>Rúbrica</strong> <span className="suave">{rubrica.criterios.length === 0 ? 'Sin rúbrica' : `${rubrica.criterios.length} criterios`}</span></summary>
        <EditorRubrica key={JSON.stringify(rubrica.criterios) + String(rubrica.usada)} evaluacionId={ev.id}
          inicial={rubrica.criterios} bloqueada={rubrica.usada} onGuardada={cargar} />
        {rubrica.usada && rubrica.criterios.length > 0 && <p className="suave">Criterios: {rubrica.criterios.map((c) => `${c.nombre} (${numero(c.puntos_max)})`).join(' · ')}</p>}
      </details>
      <p className="acciones">
        {ev.notas_publicadas
          ? <><span className="etiqueta ok">Notas publicadas</span><button onClick={() => void publicar(false)}>Ocultar notas</button></>
          : <button className="primario" onClick={() => void publicar(true)}>Publicar notas</button>}
      </p>

      <BuscarTabla valor={t.consulta} onCambio={t.setConsulta} total={filas.length} mostrados={t.visibles.length} etiqueta="Buscar estudiante" />
      <div className="tabla-envoltura tabla-fija">
        <table><caption className="solo-lectores">Entregas del taller</caption>
          <thead><tr>
            <ThOrden clave="nombre" orden={t.orden} onOrden={t.alternar}>Estudiante</ThOrden>
            <ThOrden clave="archivos" orden={t.orden} onOrden={t.alternar}>Archivos</ThOrden>
            <ThOrden clave="nota" orden={t.orden} onOrden={t.alternar}>Calificación</ThOrden>
          </tr></thead>
          <tbody>
            {t.visibles.map((f) => (
              <tr key={f.membresia_id}>
                <td>{f.nombre}</td>
                <td>
                  {f.nota == null && f.reabierta_hasta && new Date(f.reabierta_hasta).getTime() > Date.now() && (
                    <p><span className="etiqueta">Puede reenviar hasta {fecha(f.reabierta_hasta)}</span></p>
                  )}
                  {f.archivos.length === 0 ? <span className="suave">No entregó</span> : (
                    <ul className="lista-simple">
                      {f.archivos.map((a) => (
                        <li key={a.id}><button onClick={() => void descargar(a.id)}>{a.nombre}</button> <span className="suave">{mb(a.tam_bytes)} · {fecha(a.subido_en)}</span></li>
                      ))}
                    </ul>
                  )}
                </td>
                <td>{f.entrega_id && f.archivos.length > 0
                  ? <Calificar key={f.entrega_id + String(f.nota)} f={f} max={ev.nota_maxima} cierre={ev.cierra_en} rubrica={rubrica} onListo={cargar} onAnulada={(m) => setAviso(m)} />
                  : <span className="suave">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Calificar({ f, max, cierre, rubrica, onListo, onAnulada }: { f: EntregaFila; max: number; cierre: string | null; rubrica: RubricaDocente; onListo: () => Promise<void>; onAnulada: (mensaje: string) => void }) {
  const [nota, setNota] = useState(f.nota == null ? '' : String(f.nota));
  const [coment, setComent] = useState(f.comentario ?? '');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [anulando, setAnulando] = useState(false);
  const [conRubrica, setConRubrica] = useState(false);
  const hayRubrica = rubrica.criterios.length > 0;
  const previos = rubrica.puntajes.filter((p) => p.entrega_id === f.entrega_id);

  async function guardar() {
    const n = Number(nota.replace(',', '.'));
    if (nota.trim() === '' || !Number.isFinite(n) || n < 0 || n > max) { setError(`La nota va de 0 a ${numero(max)}.`); return; }
    setError(''); setGuardando(true);
    const { error: er } = await supabase.rpc('calificar_entrega', { p_entrega: f.entrega_id, p_nota: n, p_comentario: coment.trim() || null });
    setGuardando(false);
    if (er) setError(mensajeError(er, 'No se pudo guardar la nota.')); else await onListo();
  }

  if (hayRubrica && f.entrega_id && previos.length > 0 || hayRubrica && f.nota == null) {
    return (
      <div className="calificar-linea">
        {f.nota != null && <span><b>{numero(f.nota)}</b> <span className="suave">/ {numero(max)} (rúbrica)</span></span>}
        {f.comentario && <span className="suave">{f.comentario}</span>}
        <button className="primario" onClick={() => setConRubrica((v) => !v)} aria-expanded={conRubrica}>{f.nota == null ? 'Calificar con rúbrica' : 'Recalificar'}</button>
        {f.nota != null && <button onClick={() => setAnulando((v) => !v)} aria-expanded={anulando}>Anular calificación</button>}
        {conRubrica && f.entrega_id && (
          <CalificarRubrica entregaId={f.entrega_id} nombre={f.nombre} criterios={rubrica.criterios} previos={previos} notaMaxima={max}
            comentarioInicial={f.comentario ?? ''} onListo={onListo} onCancelar={() => setConRubrica(false)} />
        )}
        {anulando && f.entrega_id && (
          <AnularCalificacion f={f} cierre={cierre} onCancelar={() => setAnulando(false)}
            onListo={async (m) => { onAnulada(m); await onListo(); }} />
        )}
      </div>
    );
  }

  return (
    <div className="calificar-linea">
      {hayRubrica && f.nota != null && (
        <button className="chico" onClick={() => setConRubrica((v) => !v)} aria-expanded={conRubrica}>Calificar con rúbrica</button>
      )}
      {hayRubrica && conRubrica && f.entrega_id && (
        <CalificarRubrica entregaId={f.entrega_id} nombre={f.nombre} criterios={rubrica.criterios} previos={previos} notaMaxima={max}
          comentarioInicial={f.comentario ?? ''} onListo={onListo} onCancelar={() => setConRubrica(false)} />
      )}
      <input aria-label={`Nota de ${f.nombre}`} inputMode="decimal" value={nota} onChange={(e) => setNota(e.target.value)} style={{ width: '5rem' }} placeholder={`/ ${numero(max)}`} />
      <input aria-label={`Comentario para ${f.nombre}`} value={coment} onChange={(e) => setComent(e.target.value)} maxLength={1000} placeholder="Comentario (opcional)" />
      <button className="primario" onClick={() => void guardar()} disabled={guardando}>{f.nota == null ? 'Calificar' : 'Actualizar'}</button>
      {f.nota != null && <button onClick={() => setAnulando((v) => !v)} aria-expanded={anulando}>Anular calificación</button>}
      <Mensaje tipo="error" texto={error} />
      {anulando && f.entrega_id && (
        <AnularCalificacion f={f} cierre={cierre} onCancelar={() => setAnulando(false)}
          onListo={async (m) => { onAnulada(m); await onListo(); }} />
      )}
    </div>
  );
}

/** Quita la nota y el comentario de una entrega y, si el docente quiere, le da al estudiante otra oportunidad de enviar. */
function AnularCalificacion({ f, cierre, onCancelar, onListo }: {
  f: EntregaFila; cierre: string | null; onCancelar: () => void; onListo: (mensaje: string) => Promise<void>;
}) {
  const [reabrir, setReabrir] = useState(true);
  const [hasta, setHasta] = useState(() => aLocal(new Date(Date.now() + 3 * 86400000).toISOString()));
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function anular() {
    let limite: string | null = null;
    if (reabrir) {
      limite = deLocal(hasta);
      if (!limite || new Date(limite).getTime() <= Date.now()) { setError('Indica una fecha límite futura.'); return; }
    }
    setError(''); setEnviando(true);
    const { error: er } = await supabase.rpc('anular_calificacion', { p_entrega: f.entrega_id, p_reabrir_hasta: limite, p_motivo: motivo.trim() || null });
    setEnviando(false);
    if (er) { setError(mensajeError(er, 'No se pudo anular la calificación.')); return; }
    await onListo(limite ? `Calificación de ${f.nombre} anulada. Puede reenviar hasta ${fecha(limite)}.` : `Calificación de ${f.nombre} anulada.`);
  }

  return (
    <div className="panel interno" role="group" aria-label={`Anular la calificación de ${f.nombre}`} style={{ flexBasis: '100%' }}>
      <p>Se quitarán la nota ({numero(f.nota ?? 0)}) y el comentario de {f.nombre}. Lo anterior queda guardado en la auditoría y sus archivos no se borran.</p>
      <p>
        <label><input type="checkbox" checked={reabrir} onChange={(e) => setReabrir(e.target.checked)} /> Dar otra oportunidad de enviar el trabajo</label>
      </p>
      {reabrir && (
        <p>
          <label htmlFor={`hasta-${f.membresia_id}`}>Puede enviar hasta</label>{' '}
          <input id={`hasta-${f.membresia_id}`} type="datetime-local" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          <br /><small className="suave">El taller cierra el {fecha(cierre)}; este plazo vale solo para este estudiante.</small>
        </p>
      )}
      <p>
        <label htmlFor={`motivo-${f.membresia_id}`}>Motivo (opcional)</label>{' '}
        <input id={`motivo-${f.membresia_id}`} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} placeholder="Por ejemplo: subió el archivo equivocado" style={{ minWidth: '16rem' }} />
      </p>
      <p className="acciones">
        <button className="peligro" onClick={() => void anular()} disabled={enviando}>Anular calificación</button>
        <button onClick={onCancelar} disabled={enviando}>Cancelar</button>
      </p>
      <Mensaje tipo="error" texto={error} />
    </div>
  );
}
