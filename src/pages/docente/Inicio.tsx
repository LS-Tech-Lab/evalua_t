import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Encabezado } from '../../components/Encabezado';
import Cargando from '../../components/Cargando';
import { IconoCalendario, IconoCursos, IconoEstudiantes, IconoEvaluaciones, IconoMarca, IconoReloj } from '../../components/Iconos';
import { supabase } from '../../lib/supabase';
import type { Curso, Evaluacion, Universidad } from '../../lib/tipos';
import { duracion, saludo } from '../../lib/tiempo';
import { grupoDe, type Grupo } from '../../lib/inicioDocente';
import { fecha, plural } from '../../lib/util';
import { Mensaje } from '../../components/Avisos';
import { marcaDeAgua } from '../../components/LogoUniversidad';

export default function Inicio() {
  const uni = useOutletContext<Universidad>();
  const [cursos, setCursos] = useState<Curso[] | null>(null);
  const [evals, setEvals] = useState<Evaluacion[] | null>(null);
  const [nEst, setNEst] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.from('curso').select('*').eq('universidad_id', uni.id).order('periodo', { ascending: false }).order('codigo')
      .then(({ data, error: e }) => { if (e) setError('No se pudieron cargar las unidades curriculares.'); else setCursos((data ?? []) as Curso[]); });
    supabase.from('evaluacion').select('*').eq('universidad_id', uni.id).is('borrada_en', null).order('abre_en', { ascending: true })
      .then(({ data, error: e }) => { if (e) setError('No se pudieron cargar las evaluaciones.'); else setEvals((data ?? []) as Evaluacion[]); });
    supabase.from('membresia').select('id', { count: 'exact', head: true }).eq('universidad_id', uni.id).eq('estado', 'activa')
      .then(({ count, error: e }) => setNEst(!e && typeof count === 'number' ? count : null));
  }, [uni.id]);

  if (!cursos || !evals) return <><Encabezado titulo="Inicio" sub={uni.nombre} />{error ? <p className="error" role="alert">{error}</p> : <Cargando />}</>;

  const ahora = Date.now();
  const nombreCurso = (id: string) => cursos.find((c) => c.id === id)?.codigo ?? '';
  const activos = cursos.filter((c) => c.estado !== 'archivado');
  const por: Record<Grupo, Evaluacion[]> = { ahora: [], proximas: [], cierre: [], borradores: [] };
  for (const e of evals) { const g = grupoDe(e, ahora); if (g) por[g].push(e); }
  const publicadas = evals.filter((e) => e.estado !== 'borrador').length;
  const base = `/u/${uni.id}`;

  const frase = por.ahora.length > 0
    ? `${plural(por.ahora.length, 'evaluación abierta', 'evaluaciones abiertas')} ahora mismo.`
    : por.proximas.length > 0 ? `La próxima abre en ${duracion(Date.parse(por.proximas[0].abre_en ?? '') - ahora)}.`
    : por.cierre.length > 0 ? `${plural(por.cierre.length, 'evaluación espera', 'evaluaciones esperan')} calificación o notas.`
    : 'No hay nada abierto ni pendiente.';

  return (
    <>
      <section className="doc-saludo" aria-label="Resumen del día" style={marcaDeAgua(uni.sigla, uni.nombre)}>
        <div>
          <p className="doc-saludo-hora">{saludo(new Date().getHours())}</p>
          <h1>{uni.nombre}</h1>
          <p className="doc-saludo-frase">{frase}</p>
          {activos.length > 0 && <Link className="boton doc-saludo-accion" to={`${base}/evaluaciones?nueva=1`}>+ Nueva evaluación</Link>}
        </div>
        {por.ahora.length > 0 && <span className="doc-vivo"><i aria-hidden="true" />En curso</span>}
      </section>

      <Mensaje tipo="error" texto={error} />

      <nav className="doc-tiles" aria-label="Accesos">
        <Link to={`${base}/cursos`}><IconoCursos /><strong>{activos.length}</strong><span>{activos.length === 1 ? 'unidad curricular' : 'unidades curriculares'}</span></Link>
        <Link to={`${base}/estudiantes`}><IconoEstudiantes /><strong>{nEst ?? '–'}</strong><span>{nEst === 1 ? 'estudiante activo' : 'estudiantes activos'}</span></Link>
        <Link to={`${base}/evaluaciones?estado=publicada`}><IconoEvaluaciones /><strong>{publicadas}</strong><span>{publicadas === 1 ? 'evaluación publicada' : 'evaluaciones publicadas'}</span></Link>
        {/* Con una sola pendiente se va directo a calificarla; con varias, a la lista de cerradas. */}
        <Link to={por.cierre.length === 1 ? `${base}/evaluaciones/${por.cierre[0].id}/calificar` : `${base}/evaluaciones?estado=cerrada`}
          className={por.cierre.length === 0 ? 'est-cero' : 'pide-accion'}><IconoMarca /><strong>{por.cierre.length}</strong><span>por cerrar y publicar</span></Link>
      </nav>

      {activos.length === 0 && (
        <div className="est-vacio">
          <span className="est-vacio-icono" aria-hidden="true"><IconoCursos /></span>
          <strong>Empieza creando una unidad curricular</strong>
          <p>Con una unidad curricular puedes inscribir estudiantes y programar tus evaluaciones.</p>
          <Link className="boton primario" to={`${base}/cursos`}>Ir a unidades curriculares</Link>
        </div>
      )}

      <Seccion titulo="Abiertas ahora" lista={por.ahora} nombreCurso={nombreCurso} base={base}
        info={(e) => <span className="est-cuenta urgente"><IconoReloj /> Cierra en {duracion(Date.parse(e.cierra_en ?? '') - ahora)}</span>}
        acciones={(e) => <><Link className="boton chico primario" to={`${base}/evaluaciones/${e.id}/en-vivo`}>Ver en vivo</Link><Link className="boton chico" to={`${base}/evaluaciones/${e.id}`}>Abrir</Link></>} />
      <Seccion titulo="Próximas" lista={por.proximas} nombreCurso={nombreCurso} base={base}
        info={(e) => <span className="est-cuenta"><IconoCalendario /> Abre el {fecha(e.abre_en)}</span>}
        acciones={(e) => <Link className="boton chico" to={`${base}/evaluaciones/${e.id}`}>Abrir</Link>} />
      <Seccion titulo="Por calificar y publicar" lista={por.cierre} nombreCurso={nombreCurso} base={base}
        info={(e) => <span className="est-cuenta"><IconoCalendario /> Cerró el {fecha(e.cierra_en)}</span>}
        acciones={(e) => <><Link className="boton chico primario" to={`${base}/evaluaciones/${e.id}/calificar`}>Calificar</Link><Link className="boton chico" to={`${base}/evaluaciones/${e.id}`}>Abrir</Link></>} />
      <Seccion titulo="Borradores" lista={por.borradores} nombreCurso={nombreCurso} base={base}
        info={() => <span className="est-cuenta">Aún no publicada</span>}
        acciones={(e) => <Link className="boton chico" to={`${base}/evaluaciones/${e.id}`}>Seguir editando</Link>} />

      {cursos.length > 0 && por.ahora.length + por.proximas.length + por.cierre.length + por.borradores.length === 0 && (
        <div className="est-vacio">
          <span className="est-vacio-icono" aria-hidden="true"><IconoEvaluaciones /></span>
          <strong>Todo al día</strong>
          <p>No tienes evaluaciones abiertas ni pendientes. Crea una nueva cuando la necesites.</p>
          <Link className="boton primario" to={`${base}/evaluaciones`}>Ir a evaluaciones</Link>
        </div>
      )}
    </>
  );
}

function Seccion({ titulo, lista, nombreCurso, base, info, acciones }: {
  titulo: string; lista: Evaluacion[]; nombreCurso: (id: string) => string; base: string;
  info: (e: Evaluacion) => React.ReactNode; acciones: (e: Evaluacion) => React.ReactNode;
}) {
  if (lista.length === 0) return null;
  return (
    <section className="doc-seccion" aria-label={titulo}>
      <h2 className="est-h2">{titulo} <span className="etiqueta">{lista.length}</span></h2>
      <ul className="doc-filas">
        {lista.map((e) => (
          <li key={e.id}>
            <div className="doc-fila-texto">
              <Link className="doc-fila-titulo" to={`${base}/evaluaciones/${e.id}`}>{e.titulo}</Link>
              <span className="suave">{nombreCurso(e.curso_id)} · {e.tipo === 'taller' ? 'Taller' : 'Examen'}</span>
              {info(e)}
            </div>
            <div className="acciones">{acciones(e)}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}
