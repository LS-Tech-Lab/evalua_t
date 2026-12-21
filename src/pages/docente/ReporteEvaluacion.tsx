import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { adminEvalApi } from '../../lib/api';
import { descargar, generarCsv } from '../../lib/csv';
import { huellaDe } from '../../lib/sello';
import { Encabezado, MenuEvaluacion } from '../../components/Encabezado';
import { supabase } from '../../lib/supabase';
import type { EstadisticaPregunta, Evaluacion, FilaReporte, Universidad } from '../../lib/tipos';
import { TIPOS, fecha, mensajeError, numero } from '../../lib/util';
import Cargando from '../../components/Cargando';
import { useTabla } from '../../lib/useTabla';
import { BuscarTabla, ThOrden } from '../../components/TablaTools';
import { Mensaje } from '../../components/Avisos';
import { ENCABEZADOS_CSV_ESTADISTICAS, etiquetaIndice, filasCsvEstadisticas, motivoSinIndice, type Discriminacion } from '../../lib/discriminacion';

const ESTADOS: Record<string, string> = {
  no_presento: 'No presentó', en_curso: 'En curso', por_calificar: 'Por calificar', calificado: 'Calificado', no_entrego: 'No entregó',
};

export default function ReporteEvaluacion() {
  const uni = useOutletContext<Universidad>();
  const { eid } = useParams<{ eid: string }>();
  const [ev, setEv] = useState<Evaluacion | null | undefined>(undefined);
  const [filas, setFilas] = useState<FilaReporte[] | null>(null);
  const [stats, setStats] = useState<EstadisticaPregunta[]>([]);
  const [disc, setDisc] = useState<Discriminacion[]>([]);
  const [error, setError] = useState('');
  const [sellando, setSellando] = useState(false);
  const [ultimoSello, setUltimoSello] = useState('');
  const [estadoFiltro, setEstadoFiltro] = useState('todos');

  const cargar = useCallback(async () => {
    const { data: e } = await supabase.from('evaluacion').select('*').eq('id', eid ?? '').eq('universidad_id', uni.id).maybeSingle();
    const evl = (e as Evaluacion | null) ?? null;
    setEv(evl);
    if (!evl) return;
    try {
      setFilas(await adminEvalApi.reporte(uni.id, evl.id));
      if (evl.tipo === 'examen') {
        const { data } = await supabase.rpc('estadisticas_evaluacion', { p_evaluacion: evl.id });
        setStats((data ?? []) as EstadisticaPregunta[]);
        // El índice es un complemento: si falla, el resto del reporte sigue igual.
        const { data: d, error: ed } = await supabase.rpc('discriminacion_evaluacion', { p_evaluacion: evl.id });
        setDisc(ed ? [] : ((d ?? []) as Discriminacion[]));
      }
    } catch (er) { setError(er instanceof Error ? er.message : mensajeError(null, 'No se pudo cargar el reporte.')); }
  }, [eid, uni.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  const filasEstado = (filas ?? []).filter((f) => estadoFiltro === 'todos' || f.estado === estadoFiltro);
  const t = useTabla<FilaReporte>(filasEstado, {
    nombre: (f) => f.nombre, cedula: (f) => f.cedula, estado: (f) => ESTADOS[f.estado] ?? f.estado,
    nota: (f) => (f.nota == null ? null : Number(f.nota)), ultima: (f) => (f.ultima_actividad ? Date.parse(f.ultima_actividad) : null),
  }, (f) => `${f.nombre} ${f.cedula} ${ESTADOS[f.estado] ?? f.estado}`);
  if (ev === undefined) return <Cargando />;
  if (ev === null) return <><h1>Evaluación no encontrada</h1><Link className="boton" to="../evaluaciones">Volver a evaluaciones</Link></>;

  const conNota = (filas ?? []).filter((f) => f.nota != null).map((f) => Number(f.nota));
  const promedio = conNota.length ? conNota.reduce((a, b) => a + b, 0) / conNota.length : null;
  const aprobados = conNota.filter((n) => n >= Number(ev.nota_maxima) / 2).length;

  function exportar() {
    if (!filas || !ev) return;
    const csv = generarCsv(
      ['Nombre', 'Cédula', 'Estado', 'Intentos', 'Nota', 'Nota máxima', 'Última actividad'],
      filasEstado.map((f) => [f.nombre, f.cedula, ESTADOS[f.estado] ?? f.estado, String(f.intentos), f.nota == null ? '' : String(f.nota), String(f.nota_maxima), f.ultima_actividad ?? '']),
    );
    descargar(`reporte-${uni.nombre}-${ev.titulo}.csv`.replace(/[^\w.\-áéíóúñÁÉÍÓÚÑ]+/g, '_'), csv);
  }

  function exportarEstadisticas() {
    if (!ev) return;
    const csv = generarCsv(ENCABEZADOS_CSV_ESTADISTICAS, filasCsvEstadisticas(stats, disc, TIPOS));
    descargar(`estadisticas-${uni.nombre}-${ev.titulo}.csv`.replace(/[^\w.\-áéíóúñÁÉÍÓÚÑ]+/g, '_'), csv);
  }

  // Excel sellado: el servidor lee el reporte, lo firma y guarda el sello; aquí se arma el archivo con esas mismas filas.
  async function exportarExcel() {
    if (!ev) return;
    setError(''); setSellando(true);
    try {
      const sello = await adminEvalApi.sellarReporte(uni.id, ev.id);
      const { construirExcel } = await import('../../lib/excel');
      const buf = await construirExcel({
        universidad: uni.nombre, evaluacion: ev.titulo, notaMaxima: Number(ev.nota_maxima), codigo: sello.codigo,
        generadoEn: new Date(sello.generado_en), urlVerificacion: `${window.location.origin}/verificar`,
        filas: sello.filas.map((f) => ({ ...f, nota: f.nota === null ? null : Number(f.nota), nota_maxima: Number(f.nota_maxima) })),
        preguntas: stats, tipos: TIPOS,
      });
      // Se comprueba aquí mismo que el archivo coincide con lo sellado antes de entregarlo.
      const { leerExcel } = await import('../../lib/excel');
      const releido = await leerExcel(buf);
      const hDentro = await huellaDe(releido.filas);
      if (releido.codigo !== sello.codigo || hDentro !== sello.huella) throw new Error('El archivo no coincide con el sello. No se descargó; avisa al administrador.');
      const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `reporte-${uni.nombre}-${ev.titulo}-${sello.codigo}.xlsx`.replace(/[^\w.\-áéíóúñÁÉÍÓÚÑ]+/g, '_');
      a.click();
      URL.revokeObjectURL(url);
      setUltimoSello(sello.codigo);
    } catch (er) { setError(er instanceof Error ? er.message : 'No se pudo generar el Excel.'); }
    finally { setSellando(false); }
  }

  return (
    <>
      <Encabezado migas={[{ texto: 'Evaluaciones', a: `/u/${uni.id}/evaluaciones` }, { texto: ev.titulo, a: `/u/${uni.id}/evaluaciones/${ev.id}` }, { texto: 'Reporte' }]}
        titulo={ev.titulo} sub="Reporte y notas" />
      <MenuEvaluacion base={`/u/${uni.id}/evaluaciones/${ev.id}`} tipo={ev.tipo === 'taller' ? 'taller' : 'examen'} />
      <Mensaje tipo="error" texto={error} />
      {!filas ? <Cargando /> : (
        <>
          <div className="tiles">
            <div className="tile"><strong>{filas.length}</strong><span>Estudiantes</span></div>
            <div className="tile destacado"><strong>{numero(promedio)}</strong><span>Promedio de {numero(ev.nota_maxima)}</span></div>
            <div className="tile"><strong>{aprobados}<small> de {conNota.length}</small></strong><span>Aprobaron (mitad o más)</span></div>
          </div>
          <div className="acciones barra-descargas">
            <button className="primario" onClick={() => void exportarExcel()} disabled={sellando}>{sellando ? 'Generando…' : 'Descargar Excel con sello'}</button>
            <button onClick={exportar}>Exportar a CSV</button>
          </div>
          {ultimoSello && <p className="ok" role="status">Excel generado. Sello: <strong>{ultimoSello}</strong>. Se verifica en <a href="/verificar" target="_blank" rel="noreferrer">/verificar</a>.</p>}
          <div className="pestanas" role="group" aria-label="Filtrar por estado">
            {[['todos', 'Todos'], ...Object.entries(ESTADOS)].map(([id, texto]) => {
              const n = id === 'todos' ? filas.length : filas.filter((f) => f.estado === id).length;
              if (id !== 'todos' && n === 0) return null;
              return <button key={id} className={estadoFiltro === id ? 'activa' : ''} aria-pressed={estadoFiltro === id} onClick={() => setEstadoFiltro(id)}>{texto} ({n})</button>;
            })}
          </div>
          <BuscarTabla valor={t.consulta} onCambio={t.setConsulta} total={filasEstado.length} mostrados={t.visibles.length} etiqueta="Buscar por nombre, cédula o estado" />
          <div className="tabla-envoltura tabla-fija">
            <table><caption className="solo-lectores">Resultados por estudiante</caption>
              <thead><tr>
                <ThOrden clave="nombre" orden={t.orden} onOrden={t.alternar}>Estudiante</ThOrden>
                <ThOrden clave="cedula" orden={t.orden} onOrden={t.alternar}>Cédula</ThOrden>
                <ThOrden clave="estado" orden={t.orden} onOrden={t.alternar}>Estado</ThOrden>
                <ThOrden clave="nota" orden={t.orden} onOrden={t.alternar}>Nota</ThOrden>
                <ThOrden clave="ultima" orden={t.orden} onOrden={t.alternar}>Última actividad</ThOrden>
              </tr></thead>
              <tbody>
                {t.visibles.map((f) => (
                  <tr key={f.membresia_id}>
                    <td>{f.nombre}</td><td>{f.cedula}</td><td>{ESTADOS[f.estado] ?? f.estado}</td>
                    <td>{numero(f.nota)}</td><td>{fecha(f.ultima_actividad)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {ev.tipo === 'examen' && stats.length > 0 && (
        <>
          <h2>Por pregunta</h2>
          <p className="suave">
            Sirve para ver qué temas no quedaron claros. En ensayos no hay porcentaje de aciertos.
            La <strong>discriminación</strong> compara el acierto del 27 % con mejor resultado total contra el 27 % con peor resultado: cerca de 1 es una pregunta que separa bien a quien sabe de quien no; baja o negativa, conviene revisar el enunciado o la clave. Necesita al menos 10 intentos enviados.
          </p>
          <p><button className="chico" type="button" onClick={exportarEstadisticas}>Descargar estadísticas (CSV)</button></p>
          <div className="tabla-envoltura">
            <table><caption className="solo-lectores">Resultados por pregunta</caption>
              <thead><tr><th scope="col">#</th><th scope="col">Pregunta</th><th scope="col">Tipo</th><th scope="col">Respondieron</th><th scope="col">% de aciertos</th><th scope="col">Promedio (pts)</th><th scope="col">Discriminación</th></tr></thead>
              <tbody>
                {stats.map((q) => (
                  <tr key={q.orden}>
                    <td>{q.orden}</td><td className="ancha">{q.enunciado}</td><td>{TIPOS[q.tipo]}</td><td>{q.respondieron}</td>
                    <td>{q.pct_correcto == null ? '—' : `${numero(q.pct_correcto)} %`}</td>
                    <td>{numero(q.promedio)} / {numero(q.puntaje)}</td>
                    <td>{(() => {
                      const d = disc.find((x) => x.orden === q.orden);
                      return d?.indice == null ? <span className="suave" title={motivoSinIndice(d)}>—</span> : <>{numero(d.indice)} <span className="suave">· {etiquetaIndice(d.indice)}</span></>;
                    })()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
