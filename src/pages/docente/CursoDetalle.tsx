import { useEffect, useState, type FormEvent } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { Encabezado } from '../../components/Encabezado';
import PanelClases from '../../components/PanelClases';
import PanelEstudiantes from '../../components/PanelEstudiantes';
import { supabase } from '../../lib/supabase';
import { codigoSugerido } from '../../lib/codigoCurso';
import type { Curso, Universidad } from '../../lib/tipos';
import Cargando from '../../components/Cargando';

export default function CursoDetalle() {
  const uni = useOutletContext<Universidad>();
  const { cid } = useParams<{ cid: string }>();
  const [curso, setCurso] = useState<Curso | null | undefined>(undefined);
  const [editando, setEditando] = useState(false);
  const [f, setF] = useState({ nombre: '', codigo: '', periodo: '' });
  const [otros, setOtros] = useState<Pick<Curso, 'codigo' | 'periodo'>[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    // Se busca por id Y por universidad: un curso de la otra universidad nunca aparece.
    supabase.from('curso').select('*').eq('id', cid ?? '').eq('universidad_id', uni.id).maybeSingle()
      .then(({ data }) => setCurso((data as Curso | null) ?? null));
  }, [cid, uni.id]);

  if (curso === undefined) return <Cargando />;
  if (curso === null) return <><h1>Curso no encontrado</h1><p>No existe en {uni.nombre}.</p><Link className="boton" to="../cursos">Volver a cursos</Link></>;

  async function abrirEdicion() {
    if (!curso) return;
    setError(''); setAviso('');
    setF({ nombre: curso.nombre, codigo: curso.codigo, periodo: curso.periodo });
    setEditando(true);
    // Los códigos de los demás cursos de esta universidad, para no sugerir uno repetido.
    const { data } = await supabase.from('curso').select('codigo, periodo').eq('universidad_id', uni.id).neq('id', curso.id);
    setOtros((data ?? []) as Pick<Curso, 'codigo' | 'periodo'>[]);
  }

  const sugerir = () => setF((x) => ({ ...x, codigo: codigoSugerido(x.nombre, x.periodo, otros.filter((o) => o.periodo.trim() === x.periodo.trim()).map((o) => o.codigo)) }));

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    if (!curso) return;
    setError(''); setAviso('');
    setGuardando(true);
    const { data, error: e } = await supabase.from('curso')
      .update({ nombre: f.nombre.trim(), codigo: f.codigo.trim(), periodo: f.periodo.trim() })
      .eq('id', curso.id).eq('universidad_id', uni.id).select('*').maybeSingle();
    if (e) setError(e.code === '23505' ? 'Ya existe un curso con ese código en ese período.' : 'No se pudo guardar el curso.');
    else if (data) { setCurso(data as Curso); setEditando(false); setAviso('Curso actualizado.'); }
    setGuardando(false);
  }

  return (
    <>
      <Encabezado
        migas={[{ texto: 'Cursos', a: '../cursos' }, { texto: curso.nombre }]} titulo={curso.nombre} sub={`${curso.codigo} · ${curso.periodo}`}
        acciones={!editando ? <button onClick={() => void abrirEdicion()}>Editar curso</button> : undefined}
      />
      {error && <p className="error" role="alert">{error}</p>}
      {aviso && <p className="ok" role="status">{aviso}</p>}

      {editando && (
        <section className="panel" aria-labelledby="ec">
          <h2 id="ec">Editar curso</h2>
          <form onSubmit={guardar} className="formulario fila">
            <div><label htmlFor="en">Nombre</label><input id="en" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} required minLength={2} maxLength={160} /></div>
            <div><label htmlFor="ep">Período</label><input id="ep" value={f.periodo} onChange={(e) => setF({ ...f, periodo: e.target.value })} required maxLength={40} /></div>
            <div>
              <label htmlFor="ek">Código</label>
              <input id="ek" value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} required maxLength={40} aria-describedby="ek-ayuda" />
              <p id="ek-ayuda" className="suave ayuda-campo">No cambia solo. <button type="button" className="chico fantasma" onClick={sugerir}>Sugerir uno nuevo</button></p>
            </div>
            <div className="acciones">
              <button className="primario" disabled={guardando}>Guardar cambios</button>
              <button type="button" onClick={() => setEditando(false)}>Cancelar</button>
            </div>
          </form>
          <p className="suave">Cambiar el nombre, el código o el período no afecta a los estudiantes ni a las evaluaciones del curso. Los reportes que ya descargaste no cambian.</p>
        </section>
      )}

      <PanelClases uni={uni} cursoId={curso.id} />

      <h2>Estudiantes</h2>
      <PanelEstudiantes uni={uni} cursoId={curso.id} cursoCodigo={curso.codigo} />
    </>
  );
}
