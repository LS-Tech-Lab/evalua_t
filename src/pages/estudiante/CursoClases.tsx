import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorApi, clasesApi, estudianteApi, practicaApi, type PerfilEstudiante } from '../../lib/api';
import type { ClaseEstudiante } from '../../lib/tipos';
import { plural } from '../../lib/util';
import BotonTema from '../../components/BotonTema';
import Cargando from '../../components/Cargando';
import Logo from '../../components/Logo';
import { IconoClase, IconoMarca, IconoVolver } from '../../components/Iconos';

export default function CursoClases() {
  const { cursoId } = useParams<{ cursoId: string }>();
  const navegar = useNavigate();
  const [perfil, setPerfil] = useState<PerfilEstudiante | null>(null);
  const [clases, setClases] = useState<ClaseEstudiante[] | null>(null);
  const [error, setError] = useState('');
  const [practicables, setPracticables] = useState(0);

  const cargar = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([estudianteApi.perfil(), clasesApi.listar(cursoId ?? '')]);
      if ('debe_cambiar_clave' in p) { navegar('/cambiar-clave', { replace: true }); return; }
      setPerfil(p); setClases(c);
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true });
      else if (e instanceof ErrorApi && e.codigo === 'cambiar_clave') navegar('/cambiar-clave', { replace: true });
      else setError(e instanceof Error ? e.message : 'No se pudieron cargar las clases. Intenta de nuevo.');
    }
  }, [cursoId, navegar]);
  useEffect(() => { void cargar(); }, [cargar]);
  // Si el docente cerró la práctica (404) o no hay preguntas, simplemente no se ofrece.
  useEffect(() => {
    practicaApi.opciones(cursoId ?? '').then((o) => setPracticables(o.total)).catch(() => setPracticables(0));
  }, [cursoId]);

  if (!perfil && error) {
    return (
      <main className="tarjeta-centrada">
        <p className="error" role="alert">{error}</p>
        <Link className="boton" to="/mis-evaluaciones">Volver a mis cursos</Link>
      </main>
    );
  }
  if (!perfil || !clases) return <Cargando pantalla />;

  const curso = perfil.cursos.find((c) => c.id === cursoId);
  if (!curso) {
    return (
      <main className="tarjeta-centrada">
        <h1>Curso no encontrado</h1>
        <p>No estás inscrito en este curso.</p>
        <Link className="boton" to="/mis-evaluaciones">Volver a mis cursos</Link>
      </main>
    );
  }

  return (
    <main className="est">
      <header className="est-hero est-hero-curso">
        <div className="est-hero-fila">
          <Logo solo sobreOscuro />
          <div className="est-hero-acciones"><BotonTema /></div>
        </div>
        <Link className="est-volver" to="/mis-evaluaciones"><IconoVolver /> Mis cursos</Link>
        <p className="est-curso-chip">{curso.codigo} · Período {curso.periodo}</p>
        <h1 className="est-nombre">{curso.nombre}</h1>
      </header>

      <div className="est-curso-cuerpo">
        {practicables > 0 && (
          <section aria-labelledby="prc" className="practica-oferta">
            <h2 id="prc" className="est-h2">Practicar</h2>
            <p>Ejercicios con corrección inmediata, sin nota y sin tiempo.</p>
            <Link className="boton primario" to={`/curso/${curso.id}/practica`}>Empezar a practicar</Link>
          </section>
        )}

        <section aria-labelledby="cls">
          <h2 id="cls" className="est-h2">Clases</h2>
          {clases.length === 0 ? (
            <div className="est-vacio">
              <span className="est-vacio-icono" aria-hidden="true"><IconoClase /></span>
              <strong>Aún no hay clases</strong>
              <p>Cuando tu profesor publique una clase de este curso, aparecerá aquí. Si esperabas ver una, avísale.</p>
            </div>
          ) : (
            <ul className="clase-lista">
              {clases.map((c) => <TarjetaClase key={c.id} c={c} cursoId={curso.id} />)}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

function TarjetaClase({ c, cursoId }: { c: ClaseEstudiante; cursoId: string }) {
  const empezada = c.maxima > 0;
  const avance = c.completada ? 100 : Math.round((Math.min(c.maxima, c.total_diapositivas) / c.total_diapositivas) * 100);
  const texto = c.completada ? 'Completada' : empezada ? `Vas en la diapositiva ${c.diapositiva} de ${c.total_diapositivas}` : plural(c.total_diapositivas, 'diapositiva', 'diapositivas');
  const boton = c.completada ? 'Repasar' : empezada ? 'Continuar' : 'Empezar';
  return (
    <li className="clase-card" style={{ '--clase': c.color } as CSSProperties}>
      <h3 className="clase-titulo">{c.titulo}</h3>
      {c.resumen && <p className="clase-resumen">{c.resumen}</p>}
      <div className="clase-prog">
        <div className="clase-pista" role="progressbar" aria-label={`Avance en ${c.titulo}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={avance}><i style={{ width: `${avance}%` }} /></div>
        <span className={`clase-texto${c.completada ? ' hecha' : ''}`}>{c.completada && <IconoMarca />}{texto}</span>
      </div>
      <Link className="boton primario" to={`/curso/${cursoId}/clase/${c.id}`}>{boton}</Link>
    </li>
  );
}
