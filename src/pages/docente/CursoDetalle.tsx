import { useEffect, useState, type FormEvent } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { Encabezado } from '../../components/Encabezado';
import PanelClases from '../../components/PanelClases';
import PanelEstudiantes from '../../components/PanelEstudiantes';
import PanelClasesVivo from './PanelClasesVivo';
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
  if (curso === null) return <><h1>Unidad curricular no encontrada</h1><p>No existe en {uni.nombre}.</p><Link className="boton" to="../cursos">Volver a unidades curriculares</Link></>;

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
    if (e) setError(e.code === '23505' ? 'Ya existe una unidad curricular con ese código en ese período.' : 'No se pudo guardar la unidad curricular.');
    else if (data) { setCurso(data as Curso); setEditando(false); setAviso('Unidad curricular actualizada.'); }
    setGuardando(false);
  }

  return (
    <>
      <Encabezado
        migas={[{ texto: 'Unidades curriculares', a: '../cursos' }, { texto: curso.nombre }]} titulo={curso.nombre} sub={`${curso.codigo} · ${curso.periodo}`}
        acciones={!editando ? <><Link className="boton" to="analitica">Analítica</Link> <button onClick={() => void abrirEdicion()}>Editar unidad curricular</button></> : undefined}
      />
      {error && <p className="error" role="alert">{error}</p>}
      {aviso && <p className="ok" role="status">{aviso}</p>}

      {editando && (
        <section className="panel" aria-labelledby="ec">
          <h2 id="ec">Editar unidad curricular</h2>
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
          <p className="suave">Cambiar el nombre, el código o el período no afecta a los estudiantes ni a las evaluaciones de la unidad curricular. Los reportes que ya descargaste no cambian.</p>
        </section>
      )}

      <PanelClasesVivo universidadId={uni.id} cursoId={curso.id} />

      <PanelPractica uni={uni} curso={curso} onCambio={setCurso} />

      <PanelClases uni={uni} cursoId={curso.id} />

      <h2>Estudiantes</h2>
      <PanelEstudiantes uni={uni} cursoId={curso.id} cursoCodigo={curso.codigo} />
    </>
  );
}

/** Interruptor de práctica del curso y cuántas preguntas del banco están habilitadas. */
function PanelPractica({ uni, curso, onCambio }: { uni: { id: string }; curso: Curso; onCambio: (c: Curso) => void }) {
  const [habilitadas, setHabilitadas] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.from('pregunta').select('id', { count: 'exact', head: true })
      .eq('universidad_id', uni.id).eq('curso_id', curso.id).eq('para_practica', true)
      .then(({ count }) => setHabilitadas(count ?? 0));
  }, [uni.id, curso.id]);

  async function cambiar(abierta: boolean) {
    setError(''); setGuardando(true);
    const { data, error: e } = await supabase.from('curso').update({ practica_abierta: abierta })
      .eq('id', curso.id).eq('universidad_id', uni.id).select('*').maybeSingle();
    if (e || !data) setError('No se pudo cambiar la práctica de la unidad curricular.');
    else onCambio(data as Curso);
    setGuardando(false);
  }

  return (
    <section className="panel" aria-labelledby="pr-t">
      <h2 id="pr-t">Práctica de estudiantes</h2>
      <label className="radio-linea">
        <input type="checkbox" checked={curso.practica_abierta} disabled={guardando} onChange={(e) => void cambiar(e.target.checked)} />
        Práctica abierta para esta unidad curricular
      </label>
      <p className="suave">
        {habilitadas === null ? 'Contando preguntas…' : `${habilitadas} preguntas del banco están habilitadas para practicar.`}{' '}
        Se habilitan desde el banco de preguntas. La práctica no tiene nota ni tiempo, y el estudiante ve la respuesta correcta al responder.
      </p>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
