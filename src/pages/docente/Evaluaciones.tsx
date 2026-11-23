import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import type { Curso, Evaluacion, Universidad } from '../../lib/tipos';
import { fecha, mensajeError } from '../../lib/util';

const ESTADOS = { borrador: 'Borrador', publicada: 'Publicada', cerrada: 'Cerrada' } as const;

export default function Evaluaciones() {
  const uni = useOutletContext<Universidad>();
  const navegar = useNavigate();
  const [cursos, setCursos] = useState<Curso[]>([]);
  const [lista, setLista] = useState<Evaluacion[] | null>(null);
  const [error, setError] = useState('');
  const [cursoId, setCursoId] = useState('');
  const [titulo, setTitulo] = useState('');
  const [tipo, setTipo] = useState<'examen' | 'taller'>('examen');
  const [creando, setCreando] = useState(false);

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.from('evaluacion').select('*').eq('universidad_id', uni.id).order('creado_en', { ascending: false });
    if (e) setError('No se pudieron cargar las evaluaciones.'); else setLista(data as Evaluacion[]);
  }, [uni.id]);

  useEffect(() => {
    supabase.from('curso').select('*').eq('universidad_id', uni.id).order('periodo', { ascending: false }).order('codigo')
      .then(({ data }) => { const c = (data ?? []) as Curso[]; setCursos(c); setCursoId((x) => x || c[0]?.id || ''); });
    void cargar();
  }, [uni.id, cargar]);

  async function crear(ev: FormEvent) {
    ev.preventDefault();
    setError(''); setCreando(true);
    const { data, error: e } = await supabase.from('evaluacion')
      .insert({ universidad_id: uni.id, curso_id: cursoId, titulo: titulo.trim(), tipo }).select('id').single();
    setCreando(false);
    if (e || !data) { setError(mensajeError(e, 'No se pudo crear la evaluación.')); return; }
    navegar(data.id);
  }

  const codigo = (id: string) => cursos.find((c) => c.id === id)?.codigo ?? '—';

  return (
    <>
      <h1>Evaluaciones</h1>
      <p className="error" role="alert">{error}</p>

      {!lista ? <p role="status">Cargando…</p> : lista.length === 0 ? (
        <p className="vacio">Todavía no hay evaluaciones en {uni.nombre}. Crea el primero abajo.</p>
      ) : (
        <div className="tabla-envoltura">
          <table>
            <thead><tr><th>Título</th><th>Tipo</th><th>Curso</th><th>Estado</th><th>Abre</th><th>Cierra</th><th></th></tr></thead>
            <tbody>
              {lista.map((e) => (
                <tr key={e.id}>
                  <td>{e.titulo}</td><td>{e.tipo === 'taller' ? 'Taller' : 'Examen'}</td><td>{codigo(e.curso_id)}</td>
                  <td><span className={`etiqueta ${e.estado === 'publicada' ? 'ok' : ''}`}>{ESTADOS[e.estado]}</span></td>
                  <td>{fecha(e.abre_en)}</td><td>{fecha(e.cierra_en)}</td>
                  <td className="acciones">
                    <Link to={e.id}>Abrir</Link>
                    {e.estado !== 'borrador' && (e.tipo === 'taller'
                      ? <Link to={`${e.id}/entregas`}>Entregas</Link>
                      : <Link to={`${e.id}/calificar`}>Calificar</Link>)}
                    {e.estado !== 'borrador' && <Link to={`${e.id}/reporte`}>Reporte</Link>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Nueva evaluación</h2>
      {cursos.length === 0 ? <p className="vacio">Crea un curso primero.</p> : (
        <form onSubmit={crear} className="formulario fila">
          <div><label htmlFor="ex-curso">Curso</label>
            <select id="ex-curso" value={cursoId} onChange={(e) => setCursoId(e.target.value)}>
              {cursos.map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.nombre} · {c.periodo}</option>)}
            </select></div>
          <div><label htmlFor="ex-tipo">Tipo</label>
            <select id="ex-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as 'examen' | 'taller')}>
              <option value="examen">Examen (en línea)</option><option value="taller">Taller (entrega de archivos)</option>
            </select></div>
          <div><label htmlFor="ex-tit">Título</label>
            <input id="ex-tit" value={titulo} onChange={(e) => setTitulo(e.target.value)} required maxLength={160} placeholder="Examen 1" /></div>
          <button className="primario" disabled={creando}>Crear borrador</button>
        </form>
      )}
    </>
  );
}
