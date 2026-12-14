import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { Encabezado } from '../../components/Encabezado';
import PanelClases from '../../components/PanelClases';
import PanelEstudiantes from '../../components/PanelEstudiantes';
import PanelClasesVivo from './PanelClasesVivo';
import { supabase } from '../../lib/supabase';
import { codigoSugerido } from '../../lib/codigoCurso';
import type { Curso, Universidad } from '../../lib/tipos';
import { plural } from '../../lib/util';
import { estadoEfectivo } from '../../lib/estadoEvaluacion';
import Cargando from '../../components/Cargando';
import { useConfirmar } from '../../components/Confirmar';
import BorradoTotal from '../../components/BorradoTotal';
import { adminEvalApi } from '../../lib/api';
import { Mensaje } from '../../components/Avisos';

export default function CursoDetalle() {
  const uni = useOutletContext<Universidad>();
  const { cid } = useParams<{ cid: string }>();
  const [curso, setCurso] = useState<Curso | null | undefined>(undefined);
  const [fallo, setFallo] = useState(false);
  const [editando, setEditando] = useState(false);
  const [f, setF] = useState({ nombre: '', codigo: '', periodo: '' });
  const [otros, setOtros] = useState<Pick<Curso, 'codigo' | 'periodo'>[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [cambiando, setCambiando] = useState(false);
  const { confirmar, dialogo } = useConfirmar();
  const navegar = useNavigate();

  useEffect(() => {
    // Se busca por id Y por universidad: un curso de la otra universidad nunca aparece.
    supabase.from('curso').select('*').eq('id', cid ?? '').eq('universidad_id', uni.id).maybeSingle()
      .then(({ data, error: e }) => { setFallo(!!e); setCurso((data as Curso | null) ?? null); });
  }, [cid, uni.id]);

  if (curso === undefined) return <Cargando />;
  if (curso === null && fallo) return <><h1>No se pudo cargar</h1><p>Revisa tu conexión y vuelve a intentarlo.</p><button className="boton" type="button" onClick={() => window.location.reload()}>Recargar</button></>;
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

  // Archivar no borra nada: oculta la unidad curricular de las listas y de lo que se ofrece al crear. Se puede reactivar.
  async function archivar() {
    if (!curso) return;
    setError(''); setAviso('');
    const { data: evs, error: ee } = await supabase.from('evaluacion').select('estado, cierra_en')
      .eq('curso_id', curso.id).eq('universidad_id', uni.id).is('borrada_en', null);
    if (ee) { setError('No se pudieron revisar las evaluaciones de la unidad curricular.'); return; }
    const abiertas = (evs ?? []).filter((e) => estadoEfectivo(e as { estado: 'borrador' | 'publicada' | 'cerrada'; cierra_en: string | null }) === 'publicada').length;
    if (abiertas > 0) {
      setError(`No se puede archivar: tiene ${plural(abiertas, 'evaluación abierta o por abrir', 'evaluaciones abiertas o por abrir')}. ${abiertas === 1 ? 'Ciérrala' : 'Ciérralas'} primero.`);
      return;
    }
    const ok = await confirmar({
      titulo: 'Archivar unidad curricular',
      texto: `¿Archivar «${curso.nombre}»? Se oculta de las listas y deja de ofrecerse al crear evaluaciones y preguntas. No se borra nada y puedes reactivarla cuando quieras.`,
      boton: 'Archivar', peligro: true,
    });
    if (ok) await cambiarEstado('archivado', 'Unidad curricular archivada.');
  }

  async function cambiarEstado(estado: 'activo' | 'archivado', mensaje: string) {
    if (!curso) return;
    setError(''); setAviso(''); setCambiando(true);
    const { data, error: e } = await supabase.from('curso').update({ estado })
      .eq('id', curso.id).eq('universidad_id', uni.id).select('*').maybeSingle();
    if (e || !data) setError('No se pudo cambiar el estado de la unidad curricular.');
    else { setCurso(data as Curso); setAviso(mensaje); }
    setCambiando(false);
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
        acciones={!editando ? (
          <>
            <Link className="boton" to="analitica">Analítica</Link> <button onClick={() => void abrirEdicion()}>Editar unidad curricular</button>{' '}
            {curso.estado === 'archivado'
              ? <button className="primario" disabled={cambiando} onClick={() => void cambiarEstado('activo', 'Unidad curricular reactivada.')}>Reactivar</button>
              : <button className="peligro" disabled={cambiando} onClick={() => void archivar()}>Archivar</button>}
          </>
        ) : undefined}
      />
      <Mensaje tipo="error" texto={error} />
      <Mensaje tipo="ok" texto={aviso} />
      {curso.estado === 'archivado' && (
        <p className="suave"><span className="etiqueta alerta">Archivada</span> Está oculta de las listas y no se ofrece al crear evaluaciones ni preguntas. Puedes reactivarla cuando quieras.</p>
      )}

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
      <section className="zona-peligro" aria-labelledby="zp-titulo">
        <h2 id="zp-titulo">Zona de peligro</h2>
        <p className="suave">Borrar definitivamente elimina la unidad con sus evaluaciones, intentos, entregas y matrículas. No se puede deshacer. Si tiene notas publicadas, te pide confirmarlo; si tiene reportes sellados, no se deja borrar: usa «Archivar».</p>
        <BorradoTotal boton="Borrar definitivamente" que={`la unidad curricular ${curso.codigo}`} palabra={curso.codigo}
          llamar={(c, f) => adminEvalApi.borrarCursoTotal(uni.id, curso.id, c, f)} alTerminar={() => navegar('../cursos')} />
      </section>
      {dialogo}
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
      .then(({ count, error: e }) => { if (!e) setHabilitadas(count ?? 0); });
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
      <Mensaje tipo="error" texto={error} />
    </section>
  );
}
