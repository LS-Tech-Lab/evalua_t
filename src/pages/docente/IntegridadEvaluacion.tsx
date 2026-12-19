import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { adminEvalApi } from '../../lib/api';
import { Encabezado, MenuEvaluacion } from '../../components/Encabezado';
import { supabase } from '../../lib/supabase';
import type { EventoIntento, Evaluacion, FilaPanel, Universidad } from '../../lib/tipos';
import Cargando from '../../components/Cargando';
import { useTabla } from '../../lib/useTabla';
import { BuscarTabla, ThOrden } from '../../components/TablaTools';
import { Mensaje } from '../../components/Avisos';
import { generarCsv, descargar } from '../../lib/csv';
import { ENCABEZADOS_CSV, ETIQUETA_SEVERIDAD, ORDEN_SEVERIDAD, filasCsvIntegridad, resumirIntegridad, severidad, textoEvento, type Severidad } from '../../lib/integridad';

const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-VE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
const CLASE: Record<Severidad, string> = { ninguna: '', baja: '', media: 'alerta', alta: 'alerta' };

export default function IntegridadEvaluacion() {
  const uni = useOutletContext<Universidad>();
  const { eid } = useParams<{ eid: string }>();
  const [ev, setEv] = useState<Evaluacion | null | undefined>(undefined);
  const [fallo, setFallo] = useState(false);
  const [filas, setFilas] = useState<FilaPanel[] | null>(null);
  const [error, setError] = useState('');
  const [filtro, setFiltro] = useState<'todos' | 'con_eventos' | Severidad>('todos');
  const [detalle, setDetalle] = useState<{ fila: FilaPanel; eventos: EventoIntento[] } | null>(null);
  const dlg = useRef<HTMLDialogElement>(null);

  const cargar = useCallback(async () => {
    try { const r = await adminEvalApi.panel(uni.id, eid ?? ''); setFilas(r.filas); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar el reporte.'); }
  }, [uni.id, eid]);

  useEffect(() => {
    supabase.from('evaluacion').select('*').eq('id', eid ?? '').eq('universidad_id', uni.id).maybeSingle()
      .then(({ data, error: e }) => { setFallo(!!e); setEv((data as Evaluacion | null) ?? null); });
  }, [eid, uni.id]);
  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => {
    const d = dlg.current; if (!d) return;
    if (detalle && !d.open) d.showModal();
    if (!detalle && d.open) d.close();
  }, [detalle]);

  async function verLineaDeTiempo(fila: FilaPanel) {
    if (!fila.intento_id) return;
    try { setDetalle({ fila, eventos: await adminEvalApi.eventos(uni.id, fila.intento_id) }); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar la línea de tiempo.'); }
  }

  const lista = filas ?? [];
  const filtradas = lista.filter((f) => {
    if (filtro === 'todos') return true;
    if (!f.intento_id) return false;
    const s = severidad(f);
    return filtro === 'con_eventos' ? s !== 'ninguna' : s === filtro;
  });
  const t = useTabla<FilaPanel>(filtradas, {
    nombre: (f) => f.nombre, severidad: (f) => (f.intento_id ? ORDEN_SEVERIDAD[severidad(f)] : null),
    salidas: (f) => f.salidas, reinicios: (f) => f.anulados,
  }, (f) => f.nombre);

  if (ev === undefined) return <Cargando />;
  if (ev === null && fallo) return <><h1>No se pudo cargar</h1><p>Revisa tu conexión y vuelve a intentarlo.</p><button className="boton" type="button" onClick={() => window.location.reload()}>Recargar</button></>;
  if (ev === null || ev.tipo !== 'examen') return <><h1>Examen no encontrado</h1><Link className="boton" to="../evaluaciones">Volver a evaluaciones</Link></>;

  const r = resumirIntegridad(lista);
  const nombreArchivo = `integridad-${ev.titulo.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'examen'}.csv`;

  return (
    <>
      <Encabezado migas={[{ texto: 'Evaluaciones', a: `/u/${uni.id}/evaluaciones` }, { texto: ev.titulo, a: `/u/${uni.id}/evaluaciones/${ev.id}` }, { texto: 'Integridad' }]}
        titulo={ev.titulo} sub="Reporte de integridad" />
      <MenuEvaluacion base={`/u/${uni.id}/evaluaciones/${ev.id}`} tipo="examen" />

      <p className="suave">
        Este reporte resume las salidas de la página que registró la plataforma. Es una guía para que revises, no una prueba de copia:
        no detecta ayuda externa ni otros dispositivos. Una salida puede tener una razón válida (por eso se pide justificarla).
      </p>
      <Mensaje tipo="error" texto={error} />

      {filas === null ? <Cargando /> : r.total === 0 ? <p className="vacio">Todavía nadie inició este examen.</p> : (
        <>
          <ul className="contadores" aria-label="Resumen de integridad">
            <li className={r.porSeveridad.alta > 0 ? 'alerta' : ''}><strong>{r.porSeveridad.alta}</strong> severidad alta</li>
            <li className={r.porSeveridad.media > 0 ? 'alerta' : ''}><strong>{r.porSeveridad.media}</strong> media</li>
            <li><strong>{r.porSeveridad.baja}</strong> baja</li>
            <li><strong>{r.porSeveridad.ninguna}</strong> sin eventos</li>
            <li><strong>{r.salidas}</strong> {r.salidas === 1 ? 'salida en total' : 'salidas en total'}</li>
          </ul>

          <div className="barra-vivo">
            <label className="en-linea">Mostrar{' '}
              <select value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}>
                <option value="todos">Todos</option>
                <option value="con_eventos">Solo con eventos</option>
                <option value="alta">Severidad alta</option>
                <option value="media">Severidad media</option>
                <option value="baja">Severidad baja</option>
                <option value="ninguna">Sin eventos</option>
              </select>
            </label>
            <div className="acciones">
              <button className="chico" onClick={() => void cargar()}>Actualizar</button>
              <button className="chico" onClick={() => descargar(nombreArchivo, generarCsv(ENCABEZADOS_CSV, filasCsvIntegridad(t.visibles)))}>Descargar CSV</button>
            </div>
          </div>

          <BuscarTabla valor={t.consulta} onCambio={t.setConsulta} total={lista.length} mostrados={t.visibles.length} etiqueta="Buscar estudiante" />
          <div className="tabla-envoltura tabla-fija">
            <table className="tabla"><caption className="solo-lectores">Eventos de integridad por estudiante</caption>
              <thead><tr>
                <ThOrden clave="nombre" orden={t.orden} onOrden={t.alternar}>Estudiante</ThOrden>
                <ThOrden clave="severidad" orden={t.orden} onOrden={t.alternar}>Severidad</ThOrden>
                <ThOrden clave="salidas" orden={t.orden} onOrden={t.alternar}>Salidas</ThOrden>
                <ThOrden clave="reinicios" orden={t.orden} onOrden={t.alternar}>Reinicios</ThOrden>
                <th scope="col"><span className="solo-lectores">Acciones</span></th></tr></thead>
              <tbody>
                {t.visibles.map((f) => {
                  const s: Severidad | null = f.intento_id ? severidad(f) : null;
                  return (
                    <tr key={f.membresia_id} className={s === 'alta' ? 'fila-alerta' : ''}>
                      <td>{f.nombre}{f.numero && f.numero > 1 ? <span className="suave"> (intento {f.numero})</span> : null}</td>
                      <td>{s ? <span className={`etiqueta ${CLASE[s]}`}>{ETIQUETA_SEVERIDAD[s]}</span> : <span className="suave">No inició</span>}</td>
                      <td className="mono">{f.salidas}</td>
                      <td className="mono">{f.anulados}</td>
                      <td>{f.intento_id && <button className="chico" aria-label={`Ver línea de tiempo de ${f.nombre}`} onClick={() => void verLineaDeTiempo(f)}>Línea de tiempo</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="suave">Severidad: <strong>alta</strong> = se bloqueó o salió 2 veces o más · <strong>media</strong> = salió y aún no justifica · <strong>baja</strong> = salió 1 vez y justificó. Los reinicios los hace el docente y no suben la severidad.</p>
        </>
      )}

      <dialog ref={dlg} onClose={() => setDetalle(null)} aria-labelledby="dlg-lt" className="dialogo">
        <h2 id="dlg-lt">Línea de tiempo de {detalle?.fila.nombre}</h2>
        {detalle && detalle.eventos.length === 0 ? <p className="vacio">Sin eventos: no salió de la página.</p> : (
          <ol className="lista-eventos">
            {detalle?.eventos.map((e, i) => <li key={i}><span className="mono">{hora(e.creado_en)}</span> {textoEvento(e)}</li>)}
          </ol>
        )}
        <div className="acciones"><button onClick={() => setDetalle(null)}>Cerrar</button></div>
      </dialog>
    </>
  );
}
