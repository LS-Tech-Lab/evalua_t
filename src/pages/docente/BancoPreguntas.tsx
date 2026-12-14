import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Encabezado } from '../../components/Encabezado';
import EditorPregunta, { type DatosPregunta } from '../../components/EditorPregunta';
import { supabase } from '../../lib/supabase';
import type { Curso, Dificultad, Pregunta, TipoPregunta, Universidad } from '../../lib/tipos';
import { DIFICULTADES, TIPOS, mensajeError, numero, respuestaEsperada } from '../../lib/util';
import Cargando from '../../components/Cargando';
import { Mensaje } from '../../components/Avisos';
import { useConfirmar } from '../../components/Confirmar';

export default function BancoPreguntas() {
  const { confirmar, dialogo } = useConfirmar();
  const uni = useOutletContext<Universidad>();
  const [cursos, setCursos] = useState<Curso[]>([]);
  const [preguntas, setPreguntas] = useState<Pregunta[] | null>(null);
  const [error, setError] = useState('');
  const [filtro, setFiltro] = useState({ curso: '', tipo: '', dificultad: '', tema: '' });
  const [editando, setEditando] = useState<Pregunta | 'nueva' | null>(null);
  const [cursoNueva, setCursoNueva] = useState('');

  const cargar = useCallback(async () => {
    let q = supabase.from('pregunta').select('*').eq('universidad_id', uni.id).order('creado_en', { ascending: false });
    if (filtro.curso) q = q.eq('curso_id', filtro.curso);
    if (filtro.tipo) q = q.eq('tipo', filtro.tipo);
    if (filtro.dificultad) q = q.eq('dificultad', filtro.dificultad);
    if (filtro.tema.trim()) q = q.ilike('tema', `%${filtro.tema.trim().replace(/[%_]/g, '')}%`);
    const { data, error: e } = await q;
    if (e) setError('No se pudo cargar el banco.');
    else { setError(''); setPreguntas(data as Pregunta[]); }
  }, [uni.id, filtro]);

  useEffect(() => {
    supabase.from('curso').select('*').eq('universidad_id', uni.id).order('periodo', { ascending: false }).order('codigo')
      .then(({ data, error: e }) => { if (e) { setError('No se pudieron cargar las unidades curriculares.'); return; } const c = (data ?? []) as Curso[]; setCursos(c); setCursoNueva((x) => x || c.find((k) => k.estado !== 'archivado')?.id || ''); });
  }, [uni.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  const codigoCurso = (id: string) => cursos.find((c) => c.id === id)?.codigo ?? '—';
  // Para crear preguntas solo se ofrecen las activas; el filtro de la lista sigue viendo todas.
  const activas = cursos.filter((c) => c.estado !== 'archivado');

  async function guardar(d: DatosPregunta): Promise<string | null> {
    if (editando === 'nueva') {
      if (!cursoNueva) return 'Primero crea una unidad curricular.';
      const { error: e } = await supabase.from('pregunta').insert({ ...d, universidad_id: uni.id, curso_id: cursoNueva });
      if (e) return mensajeError(e);
    } else if (editando) {
      const { error: e } = await supabase.from('pregunta').update(d).eq('id', editando.id).eq('universidad_id', uni.id);
      if (e) return mensajeError(e);
    }
    setEditando(null);
    await cargar();
    return null;
  }

  /** Marca o desmarca para práctica las preguntas que se ven (respeta los filtros: curso, tema, dificultad). */
  async function marcarPractica(ids: string[], valor: boolean) {
    if (ids.length === 0) return;
    setError('');
    const { error: e } = await supabase.from('pregunta').update({ para_practica: valor }).in('id', ids).eq('universidad_id', uni.id);
    if (e) setError(mensajeError(e, 'No se pudo actualizar la práctica.'));
    else await cargar();
  }

  async function borrar(p: Pregunta) {
    if (!(await confirmar({ titulo: 'Eliminar pregunta', texto: 'Se eliminará esta pregunta del banco. Los exámenes que ya la usan conservan su copia.', boton: 'Eliminar', peligro: true }))) return;
    const { error: e } = await supabase.from('pregunta').delete().eq('id', p.id).eq('universidad_id', uni.id);
    if (e) setError(mensajeError(e, 'No se pudo eliminar.'));
    else await cargar();
  }

  return (
    <>
      {dialogo}
      <Encabezado titulo="Banco de preguntas" sub={`${uni.nombre} · Al agregar una pregunta a un examen se copia, así que editarla aquí no cambia exámenes ya armados.`}
        acciones={!editando && <><Link className="boton" to="generar">Generar desde PDF</Link> <button className="primario" onClick={() => setEditando('nueva')} disabled={activas.length === 0}>+ Nueva pregunta</button></>} />
      <Mensaje tipo="error" texto={error} />
      {activas.length === 0 && <p className="vacio">Crea una unidad curricular primero.</p>}

      <div className="formulario fila filtros panel">
        <div><label htmlFor="f-curso">Unidad curricular</label>
          <select id="f-curso" value={filtro.curso} onChange={(e) => setFiltro({ ...filtro, curso: e.target.value })}>
            <option value="">Todos</option>{cursos.map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.periodo}</option>)}
          </select></div>
        <div><label htmlFor="f-tipo">Tipo</label>
          <select id="f-tipo" value={filtro.tipo} onChange={(e) => setFiltro({ ...filtro, tipo: e.target.value })}>
            <option value="">Todos</option>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></div>
        <div><label htmlFor="f-dif">Dificultad</label>
          <select id="f-dif" value={filtro.dificultad} onChange={(e) => setFiltro({ ...filtro, dificultad: e.target.value })}>
            <option value="">Todas</option>{Object.entries(DIFICULTADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></div>
        <div><label htmlFor="f-tema">Tema</label>
          <input id="f-tema" value={filtro.tema} onChange={(e) => setFiltro({ ...filtro, tema: e.target.value })} placeholder="Buscar tema" /></div>
      </div>

      {editando ? (
        <section className="panel" aria-label="Editor de pregunta">
          <h2>{editando === 'nueva' ? 'Nueva pregunta' : 'Editar pregunta'}</h2>
          {editando === 'nueva' && (
            <>
              <label htmlFor="n-curso">Unidad curricular</label>
              <select id="n-curso" value={cursoNueva} onChange={(e) => setCursoNueva(e.target.value)}>
                {activas.map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.nombre} · {c.periodo}</option>)}
              </select>
            </>
          )}
          <EditorPregunta
            key={editando === 'nueva' ? 'nueva' : editando.id}
            inicial={editando === 'nueva' ? undefined : editando}
            conEtiquetas
            etiquetaBoton={editando === 'nueva' ? 'Guardar pregunta' : 'Guardar cambios'}
            onGuardar={guardar}
            onCancelar={() => setEditando(null)}
          />
        </section>
      ) : null}

      {preguntas && preguntas.length > 0 && (() => {
        const elegibles = preguntas.filter((p) => p.tipo !== 'ensayo');
        const sinMarcar = elegibles.filter((p) => !p.para_practica).map((p) => p.id);
        const marcadas = elegibles.filter((p) => p.para_practica).map((p) => p.id);
        return (
          <div className="panel acciones" role="group" aria-label="Práctica de estudiantes">
            <span className="suave">Práctica: {marcadas.length} de {elegibles.length} preguntas mostradas habilitadas.</span>
            <button disabled={sinMarcar.length === 0} onClick={() => void (async () => {
              if (await confirmar({ titulo: 'Habilitar para práctica', texto: `¿Habilitar ${sinMarcar.length} preguntas para práctica? Los estudiantes verán la respuesta correcta al responderlas.`, boton: 'Habilitar' })) await marcarPractica(sinMarcar, true);
            })()}>Habilitar las mostradas</button>
            <button disabled={marcadas.length === 0} onClick={() => void marcarPractica(marcadas, false)}>Quitar las mostradas</button>
          </div>
        );
      })()}

      {!preguntas ? <Cargando /> : preguntas.length === 0 ? (
        <p className="vacio">No hay preguntas con esos filtros.</p>
      ) : (
        <ul className="lista-preguntas">
          {preguntas.map((p) => (
            <li key={p.id}>
              <div className="meta">
                <span className="etiqueta">{TIPOS[p.tipo as TipoPregunta]}</span>
                <span className="etiqueta">{codigoCurso(p.curso_id)}</span>
                {p.dificultad && <span className="etiqueta">{DIFICULTADES[p.dificultad as Dificultad]}</span>}
                {p.tema && <span className="etiqueta">{p.tema}</span>}
                {p.para_practica && <span className="etiqueta">Práctica</span>}
                <span className="suave">{numero(p.puntaje)} pt</span>
              </div>
              <p className="enunciado">{p.enunciado}</p>
              <p className="suave">Correcta: {respuestaEsperada(p)}</p>
              <div className="acciones">
                <button onClick={() => setEditando(p)}>Editar</button>
                <button onClick={() => void borrar(p)}>Eliminar</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
