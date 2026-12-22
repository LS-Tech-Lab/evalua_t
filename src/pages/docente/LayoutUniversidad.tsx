import Logo from '../../components/Logo';
import LogoUniversidad, { logoDeUniversidad } from '../../components/LogoUniversidad';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import BotonTema from '../../components/BotonTema';
import { IconoAuditoria, IconoBanco, IconoCursos, IconoEstudiantes, IconoEvaluaciones, IconoInicio, IconoSalir } from '../../components/Iconos';
import { useDocente } from '../../context/Docente';
import { supabase } from '../../lib/supabase';
import type { Universidad } from '../../lib/tipos';
import Cargando from '../../components/Cargando';

/** Marco del docente: la universidad activa sale de la URL y se valida contra lo que la base le deja ver. */
export default function LayoutUniversidad() {
  const { uid } = useParams<{ uid: string }>();
  const navegar = useNavigate();
  const { salir } = useDocente();
  const [todas, setTodas] = useState<Universidad[] | null>(null);
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    supabase.from('universidad').select('id, nombre, sigla').order('nombre')
      .then(({ data, error: e }) => { if (e) setFallo(true); else setTodas((data ?? []) as Universidad[]); });
  }, []);

  if (fallo) {
    return (
      <main className="tarjeta-centrada">
        <h1>No se pudo cargar</h1>
        <p>Revisa tu conexión y vuelve a intentarlo.</p>
        <button className="boton primario" type="button" onClick={() => window.location.reload()}>Recargar</button>
      </main>
    );
  }
  if (!todas) return <Cargando pantalla />;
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
      <a className="saltar" href="#contenido">Saltar al contenido</a>
      <header className="cabecera">
        <div className="cabecera-izq" aria-live="polite">
          <Logo solo />
          <LogoUniversidad sigla={activa.sigla} nombre={activa.nombre} />
          {/* Con logo, en el celular el texto sobra (el selector de al lado ya dice la sigla): se oculta. Sin logo se mantiene. */}
          <div className={`cabecera-uni${logoDeUniversidad(activa.sigla, activa.nombre) ? ' con-logo' : ''}`}>
            {/* En la cabecera solo la sigla: el nombre completo no cabe junto al menú y se partía en muchas líneas. Sale en el título de la pantalla y al pasar el cursor. */}
            <strong className="uni-nombre" title={activa.nombre}>{activa.sigla || activa.nombre}</strong>
          </div>
        </div>
        <nav aria-label="Principal" className="nav-pildora">
          <NavLink to="inicio"><IconoInicio /><span>Inicio</span></NavLink>
          <NavLink to="evaluaciones"><IconoEvaluaciones /><span>Evaluaciones</span></NavLink>
          <NavLink to="estudiantes"><IconoEstudiantes /><span>Estudiantes</span></NavLink>
          <NavLink to="cursos"><IconoCursos /><span>Unidades<span className="nav-resto"> curriculares</span></span></NavLink>
          <NavLink to="banco"><IconoBanco /><span>Banco</span></NavLink>
        </nav>
        <div className="cabecera-der">
          {todas.length > 1 && (
            <select className="selector-uni" aria-label="Cambiar de universidad" value={activa.id} onChange={(e) => navegar(`/u/${e.target.value}/inicio`)}>
              {todas.map((u) => <option key={u.id} value={u.id}>{u.sigla || u.nombre}</option>)}
            </select>
          )}
          {/* Auditoría se consulta poco: va aparte, como ayuda, y no compite con el uso diario del menú. */}
          <NavLink to="auditoria" className={({ isActive }) => `boton icono-btn${isActive ? ' activo' : ''}`} aria-label="Auditoría: quién hizo qué" title="Auditoría"><IconoAuditoria /></NavLink>
          <BotonTema />
          <button className="icono-btn" onClick={() => void salir()} aria-label="Salir" title="Salir"><IconoSalir /></button>
        </div>
      </header>
      <main className="contenido" id="contenido" tabIndex={-1}>
        {/* key: al cambiar de universidad se descarta todo el estado de las pantallas internas */}
        <Outlet key={activa.id} context={activa} />
      </main>
    </div>
  );
}
