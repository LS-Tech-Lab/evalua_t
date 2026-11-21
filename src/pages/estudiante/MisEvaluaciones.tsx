import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorApi, estudianteApi, type PerfilEstudiante } from '../../lib/api';

export default function MisEvaluaciones() {
  const navegar = useNavigate();
  const [perfil, setPerfil] = useState<PerfilEstudiante | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    estudianteApi.perfil().then(setPerfil).catch((e) => {
      if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true });
      else setError('No se pudo cargar tu información. Intenta de nuevo.');
    });
  }, [navegar]);

  async function salir() {
    await estudianteApi.salir().catch(() => undefined);
    navegar('/', { replace: true });
  }

  if (error) return <main className="tarjeta-centrada"><p className="error" role="alert">{error}</p></main>;
  if (!perfil) return <p className="centrado" role="status">Cargando…</p>;

  return (
    <main className="pagina-estrecha">
      <header className="barra-simple">
        <div>
          <strong>{perfil.nombre}</strong>
          <div className="suave">{perfil.universidad}</div>
        </div>
        <button onClick={salir}>Salir</button>
      </header>

      <section aria-labelledby="pend">
        <h2 id="pend">Mis evaluaciones</h2>
        <p className="vacio">Por ahora no tienes evaluaciones pendientes.</p>
      </section>

      <section aria-labelledby="cur">
        <h2 id="cur">Mis cursos</h2>
        {perfil.cursos.length === 0 ? (
          <p className="vacio">Todavía no estás inscrito en ningún curso.</p>
        ) : (
          <ul className="lista-tarjetas">
            {perfil.cursos.map((c) => (
              <li key={c.id}>
                <strong>{c.nombre}</strong>
                <span className="suave">{c.codigo} · {c.periodo}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
