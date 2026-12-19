import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { adminEvalApi } from '../../lib/api';
import { Encabezado, MenuEvaluacion } from '../../components/Encabezado';
import { supabase } from '../../lib/supabase';
import type { EventoIntento, Evaluacion, FilaPanel, Universidad } from '../../lib/tipos';
import { numero } from '../../lib/util';
import { textoEvento } from '../../lib/integridad';
import Cargando from '../../components/Cargando';
import { useTabla } from '../../lib/useTabla';
import { BuscarTabla, ThOrden } from '../../components/TablaTools';
import { useConfirmar } from '../../components/Confirmar';
import { Mensaje } from '../../components/Avisos';

const ESTADO: Record<FilaPanel['estado'], string> = {
  bloqueado: 'Bloqueado', justificando: 'Justificando salida', en_curso: 'En curso', sin_iniciar: 'Sin iniciar', enviado: 'Envió',
};
const EVENTO: Record<EventoIntento['tipo'], string> = {
  salida: 'Salió de la página', justificacion: 'Justificó', bloqueo: 'Se bloqueó el examen', desbloqueo: 'Lo desbloqueó el docente', anulacion: 'Intento anulado',
};

const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
const hace = (iso: string | null, ahora: number) => {
  if (!iso) return '—';
  const s = Math.max(0, Math.round((ahora - Date.parse(iso)) / 1000));
  return s < 60 ? `hace ${s} s` : s < 3600 ? `hace ${Math.floor(s / 60)} min` : `hace ${Math.floor(s / 3600)} h`;
};

export default function PanelEnVivo() {
  const uni = useOutletContext<Universidad>();
  const { confirmar, dialogo } = useConfirmar();
  const { eid } = useParams<{ eid: string }>();
  const [ev, setEv] = useState<Evaluacion | null | undefined>(undefined);
  const [fallo, setFallo] = useState(false);
  const [filas, setFilas] = useState<FilaPanel[] | null>(null);
  const [ahora, setAhora] = useState(Date.now());
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [auto, setAuto] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [detalle, setDetalle] = useState<{ fila: FilaPanel; eventos: EventoIntento[] } | null>(null);
  const [anulando, setAnulando] = useState<FilaPanel | null>(null);
  const [motivo, setMotivo] = useState('');
  const dlg = useRef<HTMLDialogElement>(null);
  const dlgAnular = useRef<HTMLDialogElement>(null);

  const cargar = useCallback(async () => {
    try {
      const r = await adminEvalApi.panel(uni.id, eid ?? '');
      setFilas(r.filas); setAhora(Date.parse(r.ahora)); setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo actualizar el panel.'); }
  }, [uni.id, eid]);

  useEffect(() => {
    supabase.from('evaluacion').select('*').eq('id', eid ?? '').eq('universidad_id', uni.id).maybeSingle()
      .then(({ data, error: e }) => { setFallo(!!e); setEv((data as Evaluacion | null) ?? null); });
  }, [eid, uni.id]);
  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') void cargar(); }, 5000);
    return () => clearInterval(t);
  }, [auto, cargar]);

  useEffect(() => {
    const d = dlg.current; if (!d) return;
    if (detalle && !d.open) d.showModal();
    if (!detalle && d.open) d.close();
  }, [detalle]);
  useEffect(() => {
    const d = dlgAnular.current; if (!d) return;
    if (anulando && !d.open) d.showModal();
    if (!anulando && d.open) d.close();
  }, [anulando]);

  async function ejecutar(f: () => Promise<unknown>, ok: string) {
    setOcupado(true); setError(''); setAviso('');
    try { await f(); setAviso(ok); await cargar(); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo completar la acción.'); }
    finally { setOcupado(false); }
  }

  async function verEventos(fila: FilaPanel) {
    if (!fila.intento_id) return;
    try { setDetalle({ fila, eventos: await adminEvalApi.eventos(uni.id, fila.intento_id) }); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudieron cargar los eventos.'); }
  }

  const t = useTabla<FilaPanel>(filas ?? [], {
    nombre: (f) => f.nombre, estado: (f) => ESTADO[f.estado], avance: (f) => (f.intento_id ? f.respondidas : null),
    salidas: (f) => f.salidas, ultima: (f) => (f.ultima_actividad ? Date.parse(f.ultima_actividad) : null),
  }, (f) => `${f.nombre} ${ESTADO[f.estado]}`);
  if (ev === undefined) return <Cargando />;
  if (ev === null && fallo) return <><h1>No se pudo cargar</h1><p>Revisa tu conexión y vuelve a intentarlo.</p><button className="boton" type="button" onClick={() => window.location.reload()}>Recargar</button></>;
  if (ev === null || ev.tipo !== 'examen') return <><h1>Examen no encontrado</h1><Link className="boton" to="../evaluaciones">Volver a evaluaciones</Link></>;

  const lista = filas ?? [];
  const cuenta = (e: FilaPanel['estado']) => lista.filter((f) => f.estado === e).length;
  const abierto = ev.estado === 'publicada' && ev.abre_en && ev.cierra_en && Date.parse(ev.abre_en) <= ahora && Date.parse(ev.cierra_en) > ahora;
  const cerrado = !!ev.cierra_en && Date.parse(ev.cierra_en) <= ahora;

  return (
    <>
      <Encabezado migas={[{ texto: 'Evaluaciones', a: `/u/${uni.id}/evaluaciones` }, { texto: ev.titulo, a: `/u/${uni.id}/evaluaciones/${ev.id}` }, { texto: 'En vivo' }]}
        titulo={ev.titulo} sub="Panel en vivo" />
      <MenuEvaluacion base={`/u/${uni.id}/evaluaciones/${ev.id}`} tipo="examen" />
      <div className="barra-vivo">
        <p className="suave">{abierto ? 'El examen está abierto.' : cerrado ? 'El examen está cerrado.' : ev.estado === 'publicada' ? 'El examen aún no abre.' : 'El examen no está publicado.'}</p>
        <div className="acciones">
          <label className="en-linea"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Actualizar cada 5 s</label>
          <button className="chico" onClick={() => void cargar()}>Actualizar ahora</button>
        </div>
      </div>
      <Mensaje tipo="error" texto={error} />
      <Mensaje tipo="ok" texto={aviso} />
      <ul className="contadores" aria-label="Resumen del examen">
        <li className={cuenta('bloqueado') > 0 ? 'alerta' : ''}><strong>{cuenta('bloqueado')}</strong> {cuenta('bloqueado') === 1 ? 'bloqueado' : 'bloqueados'}</li>
        <li><strong>{cuenta('justificando')}</strong> justificando</li>
        <li><strong>{cuenta('en_curso')}</strong> en curso</li>
        <li><strong>{cuenta('enviado')}</strong> {cuenta('enviado') === 1 ? 'envió' : 'enviaron'}</li>
        <li><strong>{cuenta('sin_iniciar')}</strong> sin iniciar</li>
      </ul>

      {ev.estado === 'publicada' && (
        <p className="acciones">
          {!abierto && !cerrado && <button disabled={ocupado} onClick={() => void ejecutar(() => adminEvalApi.abrirAhora(uni.id, ev.id), 'Examen abierto.')}>Abrir ahora</button>}
          {abierto && (
            <button className="peligro" disabled={ocupado}
              onClick={async () => { if (await confirmar({ titulo: 'Cerrar el examen', texto: 'Se cerrará el examen y se enviarán los intentos en curso con lo que tengan guardado.', boton: 'Cerrar examen', peligro: true })) void ejecutar(() => adminEvalApi.cerrarAhora(uni.id, ev.id), 'Examen cerrado.'); }}>
              Cerrar ahora
            </button>
          )}
        </p>
      )}

      {filas === null ? <Cargando /> : lista.length === 0 ? <p className="vacio">No hay estudiantes para mostrar. Si el examen es solo para estudiantes elegidos, márcalos en el resumen del examen.</p> : (
        <>
        <BuscarTabla valor={t.consulta} onCambio={t.setConsulta} total={lista.length} mostrados={t.visibles.length} etiqueta="Buscar estudiante o estado" />
        <div className="tabla-envoltura tabla-fija">
          <table className="tabla"><caption className="solo-lectores">Estudiantes presentando en este momento</caption>
            <thead><tr>
              <ThOrden clave="nombre" orden={t.orden} onOrden={t.alternar}>Estudiante</ThOrden>
              <ThOrden clave="estado" orden={t.orden} onOrden={t.alternar}>Estado</ThOrden>
              <ThOrden clave="avance" orden={t.orden} onOrden={t.alternar}>Avance</ThOrden>
              <ThOrden clave="salidas" orden={t.orden} onOrden={t.alternar}>Salidas</ThOrden>
              <ThOrden clave="ultima" orden={t.orden} onOrden={t.alternar}>Última actividad</ThOrden>
              <th scope="col"><span className="solo-lectores">Acciones</span></th></tr></thead>
            <tbody>
              {t.visibles.map((f) => (
                <tr key={f.membresia_id} className={f.estado === 'bloqueado' ? 'fila-alerta' : ''}>
                  <td>{f.nombre}{f.numero && f.numero > 1 ? <span className="suave"> (intento {f.numero})</span> : null}</td>
                  <td><span className={`etiqueta ${f.estado === 'bloqueado' ? 'alerta' : f.estado === 'enviado' ? 'ok' : ''}`}>{ESTADO[f.estado]}</span>
                    {f.estado === 'enviado' && f.nota != null && <span className="mono"> {numero(Number(f.nota))}</span>}</td>
                  <td className="mono">{f.intento_id ? `${f.respondidas}/${f.total}` : '—'}</td>
                  <td className="mono">{f.salidas}</td>
                  <td>{f.estado === 'enviado' ? `Envió ${hora(f.enviado_en)}` : hace(f.ultima_actividad, ahora)}</td>
                  <td>
                   <div className="acciones">
                    {f.estado === 'bloqueado' && f.intento_id && (
                      <button className="primario chico" disabled={ocupado} onClick={() => void ejecutar(() => adminEvalApi.desbloquear(uni.id, f.intento_id!), `${f.nombre} desbloqueado.`)}>Desbloquear</button>
                    )}
                    {f.intento_id && <button className="chico" onClick={() => void verEventos(f)}>Eventos</button>}
                    {f.intento_id && <button className="chico peligro" onClick={() => { setMotivo(''); setAnulando(f); }}>Reiniciar</button>}
                   </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}

      <dialog ref={dlg} onClose={() => setDetalle(null)} aria-labelledby="dlg-ev" className="dialogo">
        <h2 id="dlg-ev">Eventos de {detalle?.fila.nombre}</h2>
        {detalle && detalle.eventos.length === 0 ? <p className="vacio">Sin eventos: no salió de la página.</p> : (
          <ul className="lista-eventos">
            {detalle?.eventos.map((e, i) => (
              <li key={i}>
                <span className="mono">{hora(e.creado_en)}</span> {EVENTO[e.tipo] ?? textoEvento(e)}
                {e.tipo === 'justificacion' && <q> {String(e.detalle.texto ?? '')}</q>}
                {e.tipo === 'anulacion' && <q> {String(e.detalle.motivo ?? '')}</q>}
              </li>
            ))}
          </ul>
        )}
        <div className="acciones"><button onClick={() => setDetalle(null)}>Cerrar</button></div>
      </dialog>

      <dialog ref={dlgAnular} onClose={() => setAnulando(null)} aria-labelledby="dlg-an" className="dialogo">
        <h2 id="dlg-an">Reiniciar el examen de {anulando?.nombre}</h2>
        <p>El intento actual no se borra: queda anulado y registrado. El estudiante podrá empezar uno nuevo desde cero.</p>
        <label htmlFor="motivo-anular">Motivo</label>
        <input id="motivo-anular" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} placeholder="Por ejemplo: se cayó la conexión" />
        <div className="acciones">
          <button onClick={() => setAnulando(null)}>Cancelar</button>
          <button className="peligro" disabled={ocupado || motivo.trim().length < 3}
            onClick={() => { const f = anulando!; setAnulando(null); void ejecutar(() => adminEvalApi.anular(uni.id, f.intento_id!, motivo.trim()), `Examen de ${f.nombre} reiniciado.`); }}>
            Reiniciar examen
          </button>
        </div>
      </dialog>
      {dialogo}
    </>
  );
}
