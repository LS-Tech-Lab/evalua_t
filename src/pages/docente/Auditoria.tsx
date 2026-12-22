import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import type { Universidad } from '../../lib/tipos';
import { Encabezado } from '../../components/Encabezado';
import Cargando from '../../components/Cargando';
import { Mensaje } from '../../components/Avisos';
import AyudaBreve from '../../components/AyudaBreve';
import { generarCsv, descargar } from '../../lib/csv';
import {
  ACCIONES_CONOCIDAS, ENCABEZADOS_CSV_AUDITORIA, filasCsvAuditoria, limitesDia, resumenDetalle, textoAccion, textoActor, type FilaAuditoria,
} from '../../lib/auditoria';

const POR_PAGINA = 50;
const hora = (iso: string) => new Date(iso).toLocaleString('es-VE', { timeZone: 'America/Caracas', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const RUIDO = ['insert_evaluacion_pregunta', 'delete_evaluacion_pregunta'];

/** Historial de acciones de la universidad activa (solo lectura, sobre la vista auditoria_docente_v). */
export default function Auditoria() {
  const uni = useOutletContext<Universidad>();
  const [filas, setFilas] = useState<FilaAuditoria[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [error, setError] = useState('');
  const [accion, setAccion] = useState('');
  const [actor, setActor] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [verRuido, setVerRuido] = useState(false);
  // En pantallas anchas los filtros se ven abiertos; en el celular quedan plegados para dejar espacio a la lista.
  const [ancho] = useState(() => typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(min-width: 561px)').matches);
  const nFiltros = [accion, actor, desde, hasta].filter(Boolean).length + (verRuido ? 1 : 0);

  const consulta = useCallback((desdeFila: number) => {
    let q = supabase.from('auditoria_docente_v')
      .select('id, universidad_id, creado_en, actor_tipo, actor_id, accion, entidad, entidad_id, detalle', { count: 'exact' })
      .eq('universidad_id', uni.id).order('creado_en', { ascending: false }).order('id', { ascending: false })
      .range(desdeFila, desdeFila + POR_PAGINA - 1);
    if (accion) q = q.eq('accion', accion);
    else if (!verRuido) q = q.not('accion', 'in', `(${RUIDO.join(',')})`);
    if (actor) q = q.eq('actor_tipo', actor);
    const d = limitesDia(desde, false); if (d) q = q.gte('creado_en', d);
    const h = limitesDia(hasta, true); if (h) q = q.lt('creado_en', h);
    return q;
  }, [uni.id, accion, actor, desde, hasta, verRuido]);

  useEffect(() => {
    let vigente = true;
    setFilas(null); setError('');
    consulta(0).then(({ data, count, error: e }) => {
      if (!vigente) return;
      if (e) { setError('No se pudo cargar el historial. Revisa tu conexión y vuelve a intentarlo.'); setFilas([]); return; }
      setFilas((data ?? []) as FilaAuditoria[]); setTotal(count ?? null);
    });
    return () => { vigente = false; };
  }, [consulta]);

  async function cargarMas() {
    if (!filas) return;
    setCargandoMas(true);
    const { data, error: e } = await consulta(filas.length);
    setCargandoMas(false);
    if (e) { setError('No se pudieron cargar más registros.'); return; }
    setFilas([...filas, ...((data ?? []) as FilaAuditoria[])]);
  }

  const hayMas = filas !== null && total !== null && filas.length < total;

  return (
    <>
      <Encabezado migas={[{ texto: 'Auditoría' }]} titulo="Auditoría" sub="Quién hizo qué y cuándo en esta universidad. Es solo de lectura: los registros no se pueden editar ni borrar." />
      <Mensaje tipo="error" texto={error} />

      <AyudaBreve titulo="¿Qué se registra aquí?">
        <p>Cada acción importante queda anotada con su fecha: ingresos de estudiantes, publicar o cerrar evaluaciones, calificar, exportar reportes o fichas, y borrados. Nadie puede editar ni borrar estos registros.</p>
        <p>Por privacidad no se muestran claves, respuestas correctas ni el texto de las preguntas.</p>
      </AyudaBreve>

      <details className="filtros-plegables" open={ancho}>
        <summary>Filtros{nFiltros > 0 ? ` (${nFiltros} activos)` : ''}</summary>
      <div className="barra-vivo">
        <label className="en-linea">Acción{' '}
          <select value={accion} onChange={(e) => setAccion(e.target.value)}>
            <option value="">Todas</option>
            {ACCIONES_CONOCIDAS.map((a) => <option key={a.valor} value={a.valor}>{a.texto}</option>)}
          </select>
        </label>
        <label className="en-linea">Quién{' '}
          <select value={actor} onChange={(e) => setActor(e.target.value)}>
            <option value="">Todos</option>
            <option value="docente">Docente</option>
            <option value="estudiante">Estudiante</option>
            <option value="sistema">Sistema</option>
          </select>
        </label>
        <label className="en-linea">Desde{' '}<input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
        <label className="en-linea">Hasta{' '}<input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
        <label className="en-linea"><input type="checkbox" checked={verRuido} onChange={(e) => setVerRuido(e.target.checked)} />{' '}Incluir preguntas añadidas/quitadas</label>
      </div>
      </details>
      <div className="barra-vivo">
        <div className="acciones">
          <button className="chico" type="button" disabled={!filas || filas.length === 0}
            onClick={() => descargar(`auditoria-${uni.sigla || 'universidad'}.csv`, generarCsv(ENCABEZADOS_CSV_AUDITORIA, filasCsvAuditoria(filas ?? [])))}>
            Descargar CSV
          </button>
        </div>
      </div>

      {filas === null ? <Cargando /> : filas.length === 0 ? <p className="vacio">No hay registros con estos filtros.</p> : (
        <>
          <p className="suave" aria-live="polite">Mostrando {filas.length}{total !== null ? ` de ${total}` : ''}. Horas de Caracas. El CSV incluye lo que está cargado.</p>
          <div className="tabla-envoltura tabla-fija">
            <table className="tabla"><caption className="solo-lectores">Historial de auditoría</caption>
              <thead><tr><th scope="col">Fecha</th><th scope="col">Quién</th><th scope="col">Acción</th><th scope="col">Detalle</th></tr></thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.id}>
                    <td>{hora(f.creado_en)}</td>
                    <td>{textoActor(f.actor_tipo)}</td>
                    <td>{textoAccion(f.accion)}</td>
                    <td className="suave">{resumenDetalle(f.detalle) || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hayMas && <p><button className="boton" type="button" disabled={cargandoMas} onClick={() => void cargarMas()}>{cargandoMas ? 'Cargando…' : 'Cargar más'}</button></p>}
        </>
      )}
    </>
  );
}
