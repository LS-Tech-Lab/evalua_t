import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { useDocente } from '../../context/Docente';
import { supabase } from '../../lib/supabase';
import type { Universidad } from '../../lib/tipos';

/** Marco del docente: la universidad activa sale de la URL y se valida contra lo que la base le deja ver. */
export default function LayoutUniversidad() {
  const { uid } = useParams<{ uid: string }>();
  const navegar = useNavigate();
  const { salir } = useDocente();
  const [todas, setTodas] = useState<Universidad[] | null>(null);

  useEffect(() => {
    supabase.from('universidad').select('id, nombre, sigla').order('nombre').then(({ data }) => setTodas((data ?? []) as Universidad[]));
  }, []);

  if (!todas) return <p className="centrado" role="status">Cargando…</p>;
  const activa = todas.find((u) => u.id === uid);
  if (!activa) {
    // La base no devolvió esa universidad: no existe o no es del docente.
    return (
      <main className="tarjeta-centrada">
        <h1>No encontrada</h1>
        <p>Esa universidad no existe o no tienes acceso.</p>
        <Link className="boton primario" to="/docente">Volver</Link>
      </main>
    );
  }

  const acento = Math.max(0, todas.findIndex((u) => u.id === activa.id)) % 3;

  return (
    <div className="marco" data-acento={acento}>
      <aside className="lateral">
        <div className="activa" aria-live="polite">
          <span className="monograma" aria-hidden="true">{(activa.sigla || activa.nombre).slice(0, 3).toUpperCase()}</span>
          <span className="suave">Universidad activa</span>
          <strong className="uni-nombre">{activa.nombre}</strong>
          {todas.length > 1 && (
            <select aria-label="Cambiar de universidad" value={activa.id} onChange={(e) => navegar(`/u/${e.target.value}/cursos`)}>
              {todas.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
            </select>
          )}
        </div>
        <nav aria-label="Principal">
          <NavLink to="cursos">Cursos</NavLink>
          <NavLink to="estudiantes">Estudiantes</NavLink>
          <NavLink to="banco">Banco de preguntas</NavLink>
          <NavLink to="evaluaciones">Evaluaciones</NavLink>
        </nav>
        <button onClick={() => void salir()}>Salir</button>
      </aside>
      <main className="contenido">
        <div className="banda-universidad" role="note">{activa.nombre}</div>
        {/* key: al cambiar de universidad se descarta todo el estado de las pantallas internas */}
        <Outlet key={activa.id} context={activa} />
      </main>
    </div>
  );
}
