import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { adminEvalApi } from '../../lib/api';
import { Encabezado, MenuEvaluacion } from '../../components/Encabezado';
import { supabase } from '../../lib/supabase';
import type { EntregaFila, Evaluacion, Universidad } from '../../lib/tipos';
import { fecha, mensajeError, numero } from '../../lib/util';
import Cargando from '../../components/Cargando';
import { useTabla } from '../../lib/useTabla';
import { BuscarTabla, ThOrden } from '../../components/TablaTools';

const mb = (b: number) => `${(b / 1048576).toFixed(b < 1048576 ? 2 : 1)} MB`;

export default function EntregasTaller() {
  const uni = useOutletContext<Universidad>();
  const { eid } = useParams<{ eid: string }>();
  const [ev, setEv] = useState<Evaluacion | null | undefined>(undefined);
  const [filas, setFilas] = useState<EntregaFila[]>([]);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    const { data: e } = await supabase.from('evaluacion').select('*').eq('id', eid ?? '').eq('universidad_id', uni.id).eq('tipo', 'taller').maybeSingle();
    setEv((e as Evaluacion | null) ?? null);
    if (!e) return;
    const { data, error: er } = await supabase.rpc('entregas_taller', { p_evaluacion: e.id });
    if (er) setError(mensajeError(er, 'No se pudieron cargar las entregas.')); else setFilas((data ?? []) as EntregaFila[]);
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
    if (publicar && !confirm('¿Publicar las notas del taller? Los estudiantes recibirán un aviso.')) return;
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
      <p className="error" role="alert">{error}</p>
      <p className="ok" role="status">{aviso}</p>
      <p className="acciones">
        {ev.notas_publicadas
          ? <><span className="etiqueta ok">Notas publicadas</span><button onClick={() => void publicar(false)}>Ocultar notas</button></>
          : <button className="primario" onClick={() => void publicar(true)}>Publicar notas</button>}
      </p>

      <BuscarTabla valor={t.consulta} onCambio={t.setConsulta} total={filas.length} mostrados={t.visibles.length} etiqueta="Buscar estudiante" />
      <div className="tabla-envoltura tabla-fija">
        <table>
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
                  {f.archivos.length === 0 ? <span className="suave">No entregó</span> : (
                    <ul className="lista-simple">
                      {f.archivos.map((a) => (
                        <li key={a.id}><button onClick={() => void descargar(a.id)}>{a.nombre}</button> <span className="suave">{mb(a.tam_bytes)} · {fecha(a.subido_en)}</span></li>
                      ))}
                    </ul>
                  )}
                </td>
                <td>{f.entrega_id && f.archivos.length > 0
                  ? <Calificar key={f.entrega_id + String(f.nota)} f={f} max={ev.nota_maxima} onListo={cargar} />
                  : <span className="suave">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Calificar({ f, max, onListo }: { f: EntregaFila; max: number; onListo: () => Promise<void> }) {
  const [nota, setNota] = useState(f.nota == null ? '' : String(f.nota));
  const [coment, setComent] = useState(f.comentario ?? '');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    const n = Number(nota.replace(',', '.'));
    if (nota.trim() === '' || !Number.isFinite(n) || n < 0 || n > max) { setError(`La nota va de 0 a ${numero(max)}.`); return; }
    setError(''); setGuardando(true);
    const { error: er } = await supabase.rpc('calificar_entrega', { p_entrega: f.entrega_id, p_nota: n, p_comentario: coment.trim() || null });
    setGuardando(false);
    if (er) setError(mensajeError(er, 'No se pudo guardar la nota.')); else await onListo();
  }

  return (
    <div className="calificar-linea">
      <input aria-label={`Nota de ${f.nombre}`} inputMode="decimal" value={nota} onChange={(e) => setNota(e.target.value)} style={{ width: '5rem' }} placeholder={`/ ${numero(max)}`} />
      <input aria-label={`Comentario para ${f.nombre}`} value={coment} onChange={(e) => setComent(e.target.value)} maxLength={1000} placeholder="Comentario (opcional)" />
      <button className="primario" onClick={() => void guardar()} disabled={guardando}>{f.nota == null ? 'Calificar' : 'Actualizar'}</button>
      {error && <span className="error" role="alert">{error}</span>}
    </div>
  );
}
