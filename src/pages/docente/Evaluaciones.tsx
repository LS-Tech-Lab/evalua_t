import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import type { Curso, Evaluacion, Universidad } from '../../lib/tipos';
import { adminEvalApi } from '../../lib/api';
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
  const [importando, setImportando] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.from('evaluacion').select('*').eq('universidad_id', uni.id).is('borrada_en', null).order('creado_en', { ascending: false });
    if (e) setError('No se pudieron cargar las evaluaciones.'); else setLista(data as Evaluacion[]);
  }, [uni.id]);

  useEffect(() => {
    supabase.from('curso').select('*').eq('universidad_id', uni.id).order('periodo', { ascending: false }).order('codigo')
      .then(({ data }) => { const c = (data ?? []) as Curso[]; setCursos(c); setCursoId((x) => x || c[0]?.id || ''); });
    void cargar();
  }, [uni.id, cargar]);

  const [aviso, setAviso] = useState('');
  const [borrando, setBorrando] = useState('');

  // Borra la evaluación (o la archiva si ya tiene intentos o entregas). El servidor decide y avisa.
  async function borrar(e: Evaluacion) {
    const texto = e.estado === 'borrador'
      ? `¿Borrar «${e.titulo}»? No se puede deshacer.`
      : `¿Borrar «${e.titulo}»? Si nadie la ha usado se elimina; si ya tiene intentos o entregas se archiva (se oculta y se cierra). No se puede deshacer.`;
    if (!window.confirm(texto)) return;
    setError(''); setAviso(''); setBorrando(e.id);
    try {
      const r = await adminEvalApi.borrarEvaluacion(uni.id, e.id);
      setAviso(r === 'borrada' ? 'Evaluación borrada.' : 'Evaluación archivada: ya tenía intentos o entregas, por eso no se elimina del todo.');
      await cargar();
    } catch (er) {
      setError(er instanceof Error ? er.message : 'No se pudo borrar la evaluación.');
    } finally { setBorrando(''); }
  }

  async function crear(ev: FormEvent) {
    ev.preventDefault();
    setError(''); setCreando(true);
    const { data, error: e } = await supabase.from('evaluacion')
      .insert({ universidad_id: uni.id, curso_id: cursoId, titulo: titulo.trim(), tipo }).select('id').single();
    setCreando(false);
    if (e || !data) { setError(mensajeError(e, 'No se pudo crear la evaluación.')); return; }
    navegar(data.id);
  }

  // Importa una plantilla (.json): crea el examen en borrador con sus preguntas. Si algo falla, no deja nada a medias.
  async function importar(ch: ChangeEvent<HTMLInputElement>) {
    const f = ch.target.files?.[0];
    ch.target.value = '';
    if (!f) return;
    setError('');
    if (f.size > 500_000) { setError('El archivo es demasiado grande para ser una plantilla.'); return; }
    let doc: { titulo?: unknown; instrucciones?: unknown; nota_maxima?: unknown; intentos?: unknown; tiempo_limite_min?: unknown; nota_al_entregar?: unknown; mostrar_correctas?: unknown; aleatorio_opciones?: unknown; plantilla?: unknown; preguntas?: unknown };
    try { doc = JSON.parse(await f.text()); } catch { setError('El archivo no es un JSON válido.'); return; }
    const preguntas = Array.isArray(doc.preguntas) ? (doc.preguntas as Record<string, unknown>[]) : [];
    if (typeof doc.titulo !== 'string' || !doc.titulo.trim() || preguntas.length === 0 || preguntas.length > 300) {
      setError('La plantilla necesita un título y entre 1 y 300 preguntas.'); return;
    }
    setImportando(true);
    const { data, error: e1 } = await supabase.from('evaluacion').insert({
      universidad_id: uni.id, curso_id: cursoId, tipo: 'examen', titulo: doc.titulo.trim().slice(0, 160),
      instrucciones: typeof doc.instrucciones === 'string' ? doc.instrucciones : '',
      nota_maxima: typeof doc.nota_maxima === 'number' ? doc.nota_maxima : 20,
      intentos: typeof doc.intentos === 'number' ? doc.intentos : 1,
      aleatorio_opciones: doc.aleatorio_opciones !== false,
      tiempo_limite_min: typeof doc.tiempo_limite_min === 'number' ? doc.tiempo_limite_min : null,
      nota_al_entregar: doc.nota_al_entregar === true,
      mostrar_correctas: ['al_entregar', 'al_cerrar'].includes(String(doc.mostrar_correctas)) ? doc.mostrar_correctas : 'nunca',
      plantilla: doc.plantilla ?? null,
    }).select('id').single();
    if (e1 || !data) { setImportando(false); setError(mensajeError(e1, 'No se pudo importar la plantilla.')); return; }
    const { error: e2 } = await supabase.from('evaluacion_pregunta').insert(preguntas.map((p, i) => ({
      universidad_id: uni.id, evaluacion_id: data.id, orden: i + 1, tipo: p.tipo, enunciado: p.enunciado, puntaje: p.puntaje,
      opciones: p.opciones ?? [], calculo: p.calculo ?? null, clave: p.clave ?? null, grupo: p.grupo ?? null,
      seccion: p.seccion ?? null, dificultad: p.dificultad ?? null, pide_justificacion: p.pide_justificacion === true,
    })));
    if (e2) {
      await supabase.from('evaluacion').delete().eq('id', data.id);
      setImportando(false);
      setError(mensajeError(e2, 'La plantilla tiene un error y no se importó.')); return;
    }
    setImportando(false);
    navegar(data.id);
  }

  const codigo = (id: string) => cursos.find((c) => c.id === id)?.codigo ?? '—';

  return (
    <>
      <h1>Evaluaciones</h1>
      <p className="error" role="alert">{error}</p>
      {aviso && <p className="ok" role="status">{aviso}</p>}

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
                    <button className="peligro" disabled={borrando === e.id} onClick={() => void borrar(e)}>Borrar</button>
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

      {cursos.length > 0 && (
        <>
          <h2>Importar plantilla</h2>
          <p className="suave">Carga un archivo .json con el examen (por ejemplo, <code>plantillas/eval3.json</code>). Se crea como borrador en el curso elegido arriba, con números propios para cada estudiante.</p>
          <input ref={archivo} type="file" accept="application/json,.json" onChange={(ch) => void importar(ch)} hidden />
          <p><button onClick={() => archivo.current?.click()} disabled={importando}>{importando ? 'Importando…' : 'Elegir archivo .json'}</button></p>
        </>
      )}
    </>
  );
}
