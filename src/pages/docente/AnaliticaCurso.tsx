import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useOutletContext, useParams } from 'react-router-dom';
import { Encabezado } from '../../components/Encabezado';
import Cargando from '../../components/Cargando';
import { descargar, generarCsv } from '../../lib/csv';
import { supabase } from '../../lib/supabase';
import type { AnaliticaRiesgo, Curso, EstudianteRiesgo, FilaTema, RazonRiesgo, Universidad } from '../../lib/tipos';
import { mensajeError, numero } from '../../lib/util';
import { Mensaje } from '../../components/Avisos';

type Fuente = 'todas' | 'examen' | 'practica';
const MIN_MUESTRA = 5; // con menos respuestas el porcentaje no es confiable
const RAZON: Record<RazonRiesgo, string> = {
  promedio_bajo: 'Promedio bajo', sin_presentar: 'Evaluaciones sin presentar', caida: 'Bajó mucho en la última nota',
};
const NIVEL = { alto: 'Alto', medio: 'Medio', ninguno: 'Sin riesgo' } as const;

/** Une las filas de examen y práctica de un mismo tema según la fuente elegida. */
function agrupar(filas: FilaTema[], fuente: Fuente) {
  const m = new Map<string, { tema: string; total: number; aciertos: number }>();
  for (const f of filas) {
    if (fuente !== 'todas' && f.fuente !== fuente) continue;
    const a = m.get(f.tema) ?? { tema: f.tema, total: 0, aciertos: 0 };
    a.total += f.total; a.aciertos += f.aciertos;
    m.set(f.tema, a);
  }
  return [...m.values()]
    .map((a) => ({ ...a, pct: a.total > 0 ? (100 * a.aciertos) / a.total : 0 }))
    .sort((x, y) => x.pct - y.pct || x.tema.localeCompare(y.tema, 'es'));
}

export default function AnaliticaCurso() {
  const uni = useOutletContext<Universidad>();
  const { cid } = useParams<{ cid: string }>();
  const [curso, setCurso] = useState<Curso | null | undefined>(undefined);
  const [fallo, setFallo] = useState(false);
  const [temas, setTemas] = useState<FilaTema[] | null>(null);
  const [riesgo, setRiesgo] = useState<AnaliticaRiesgo | null>(null);
  const [fuente, setFuente] = useState<Fuente>('todas');
  const [umbralTexto, setUmbralTexto] = useState('50');
  const [umbral, setUmbral] = useState(50);
  const [verMedio, setVerMedio] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.from('curso').select('*').eq('id', cid ?? '').eq('universidad_id', uni.id).maybeSingle()
      .then(({ data, error: e }) => { setFallo(!!e); setCurso((data as Curso | null) ?? null); });
  }, [cid, uni.id]);

  const cargar = useCallback(async () => {
    if (!cid) return;
    setError('');
    const [t, r] = await Promise.all([
      supabase.rpc('analitica_temas', { p_curso: cid }),
      supabase.rpc('analitica_riesgo', { p_curso: cid, p_umbral: umbral }),
    ]);
    if (t.error || r.error) { setError(mensajeError(t.error ?? r.error, 'No se pudo cargar la analítica.')); return; }
    setTemas((t.data ?? []) as FilaTema[]);
    setRiesgo(r.data as AnaliticaRiesgo);
  }, [cid, umbral]);
  useEffect(() => { void cargar(); }, [cargar]);

  const filasTema = useMemo(() => agrupar(temas ?? [], fuente), [temas, fuente]);
  const enRiesgo = useMemo(
    () => (riesgo?.estudiantes ?? []).filter((e) => e.nivel === 'alto' || (verMedio && e.nivel === 'medio'))
      .sort((a, b) => Number(b.nivel === 'alto') - Number(a.nivel === 'alto') || a.nombre.localeCompare(b.nombre, 'es')),
    [riesgo, verMedio],
  );

  function aplicarUmbral(ev: FormEvent) {
    ev.preventDefault();
    const n = Number(umbralTexto.replace(',', '.'));
    if (!Number.isFinite(n) || n < 0 || n > 100) { setError('El umbral va de 0 a 100.'); return; }
    setUmbral(n);
  }

  function exportar() {
    if (!curso) return;
    const csv = generarCsv(
      ['Nombre', 'Nivel de riesgo', 'Promedio %', 'Evaluaciones calificadas', 'Sin presentar', 'Razones'],
      enRiesgo.map((e) => [e.nombre, NIVEL[e.nivel], e.promedio == null ? '' : String(e.promedio), String(e.calificadas), String(e.faltantes), e.razones.map((r) => RAZON[r]).join('; ')]),
    );
    descargar(`riesgo-${curso.codigo}-${curso.periodo}.csv`.replace(/[^\w.\-]+/g, '_'), csv);
  }

  if (curso === undefined) return <Cargando />;
  if (curso === null && fallo) return <><h1>No se pudo cargar</h1><p>Revisa tu conexión y vuelve a intentarlo.</p><button className="boton" type="button" onClick={() => window.location.reload()}>Recargar</button></>;
  if (curso === null) return <><h1>Unidad curricular no encontrada</h1></>;

  return (
    <>
      <Encabezado migas={[{ texto: 'Unidades curriculares', a: '../cursos' }, { texto: curso.nombre, a: `../cursos/${curso.id}` }, { texto: 'Analítica' }]}
        titulo="Analítica de la unidad curricular" sub={`${curso.codigo} · ${curso.periodo}`} />
      <Mensaje tipo="error" texto={error} />
      {!temas || !riesgo ? (error ? null : <Cargando />) : (
        <>
          <section className="resumen-tarjetas" aria-label="Resumen">
            <div className="panel"><span className="suave">Estudiantes activos</span><strong className="nota-grande">{riesgo.estudiantes.length}</strong></div>
            <div className="panel"><span className="suave">En riesgo alto</span><strong className="nota-grande">{riesgo.estudiantes.filter((e) => e.nivel === 'alto').length}</strong></div>
            <div className="panel"><span className="suave">En riesgo medio</span><strong className="nota-grande">{riesgo.estudiantes.filter((e) => e.nivel === 'medio').length}</strong></div>
            <div className="panel"><span className="suave">Evaluaciones consideradas</span><strong className="nota-grande">{riesgo.evaluaciones}</strong></div>
          </section>

          <section className="panel" aria-labelledby="an-temas">
            <h2 id="an-temas">Aciertos por tema</h2>
            <p className="suave">En exámenes cuenta el mejor intento de cada estudiante (sin ensayos); una pregunta sin responder cuenta como fallo. Las preguntas sin tema aparecen como «Sin tema».</p>
            <div role="radiogroup" aria-label="Fuente de los datos" className="acciones">
              {([['todas', 'Exámenes y práctica'], ['examen', 'Solo exámenes'], ['practica', 'Solo práctica']] as const).map(([v, t]) => (
                <label key={v} className="radio-linea"><input type="radio" name="fuente" checked={fuente === v} onChange={() => setFuente(v)} /> {t}</label>
              ))}
            </div>
            {filasTema.length === 0 ? <p className="suave">Todavía no hay respuestas para mostrar.</p> : (
              <ul className="barras-tema">
                {filasTema.map((f) => {
                  const nivel = f.pct < 50 ? 'bajo' : f.pct < 70 ? 'medio' : 'alto';
                  return (
                    <li key={f.tema}>
                      <div className="barras-cab">
                        <strong>{f.tema}</strong>
                        <span>{numero(Math.round(f.pct * 10) / 10)}% <span className="suave">({f.aciertos} de {f.total}){f.total < MIN_MUESTRA ? ' · pocos datos' : ''}</span></span>
                      </div>
                      <div className="barra-fondo" role="img" aria-label={`${f.tema}: ${numero(Math.round(f.pct))}% de aciertos`}>
                        <i className={`barra-${nivel}`} style={{ width: `${Math.max(2, f.pct)}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="panel" aria-labelledby="an-riesgo">
            <h2 id="an-riesgo">Estudiantes en riesgo</h2>
            <p className="suave">Señales: promedio bajo el umbral, evaluaciones ya cerradas sin presentar, o una caída de 20 puntos o más entre las dos últimas notas. Riesgo alto: 2 señales o más (o 2 evaluaciones sin presentar); medio: una señal.</p>
            <form onSubmit={aplicarUmbral} className="formulario fila acciones">
              <div><label htmlFor="umbral">Umbral de promedio (%)</label><input id="umbral" inputMode="decimal" value={umbralTexto} onChange={(e) => setUmbralTexto(e.target.value)} style={{ width: '6rem' }} /></div>
              <button type="submit">Aplicar</button>
              <label className="radio-linea"><input type="checkbox" checked={verMedio} onChange={(e) => setVerMedio(e.target.checked)} /> Incluir riesgo medio</label>
              <button type="button" onClick={exportar} disabled={enRiesgo.length === 0}>Exportar CSV</button>
            </form>
            {enRiesgo.length === 0 ? <p className="ok">Nadie está en riesgo con estos criterios.</p> : (
              <div className="tabla-envoltura">
                <table>
                  <caption className="solo-lectores">Estudiantes en riesgo</caption>
                  <thead><tr><th scope="col">Estudiante</th><th scope="col">Riesgo</th><th scope="col">Promedio</th><th scope="col">Sin presentar</th><th scope="col">Razones</th></tr></thead>
                  <tbody>
                    {enRiesgo.map((e: EstudianteRiesgo) => (
                      <tr key={e.membresia_id}>
                        <th scope="row">{e.nombre}</th>
                        <td><span className={`etiqueta${e.nivel === 'alto' ? ' alerta' : ''}`}>{NIVEL[e.nivel]}</span></td>
                        <td>{e.promedio == null ? '—' : `${numero(e.promedio)}%`}</td>
                        <td>{e.faltantes}</td>
                        <td>{e.razones.map((r) => RAZON[r]).join(' · ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
