import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { Encabezado } from '../../components/Encabezado';
import { supabase } from '../../lib/supabase';
import type { Curso, Evaluacion, Universidad } from '../../lib/tipos';
import { adminEvalApi } from '../../lib/api';
import { fecha, mensajeError } from '../../lib/util';
import Cargando from '../../components/Cargando';
import { useConfirmar } from '../../components/Confirmar';
import MenuMas from '../../components/MenuMas';
import { estadoEfectivo } from '../../lib/estadoEvaluacion';
import { Mensaje } from '../../components/Avisos';

const ESTADOS = { borrador: 'Borrador', publicada: 'Publicada', cerrada: 'Cerrada' } as const;

export default function Evaluaciones() {
  const uni = useOutletContext<Universidad>();
  const { confirmar, dialogo } = useConfirmar();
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
  // Desde el Inicio se puede llegar con ?nueva=1 (abre el formulario) o ?estado=publicada|cerrada|borrador (filtra la lista).
  const [params] = useSearchParams();
  const [nuevo, setNuevo] = useState(params.get('nueva') === '1');
  const estadoInicial = params.get('estado');
  const [filtro, setFiltro] = useState<'todas' | 'borrador' | 'publicada' | 'cerrada'>(
    estadoInicial === 'borrador' || estadoInicial === 'publicada' || estadoInicial === 'cerrada' ? estadoInicial : 'todas');

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.from('evaluacion').select('*').eq('universidad_id', uni.id).is('borrada_en', null).order('creado_en', { ascending: false });
    if (e) setError('No se pudieron cargar las evaluaciones.'); else setLista(data as Evaluacion[]);
  }, [uni.id]);

  useEffect(() => {
    supabase.from('curso').select('*').eq('universidad_id', uni.id).order('periodo', { ascending: false }).order('codigo')
      .then(({ data, error: e }) => { if (e) { setError('No se pudieron cargar las unidades curriculares.'); return; } const c = (data ?? []) as Curso[]; setCursos(c); setCursoId((x) => x || c.find((k) => k.estado !== 'archivado')?.id || ''); });
    void cargar();
  }, [uni.id, cargar]);

  const [aviso, setAviso] = useState('');
  const [borrando, setBorrando] = useState('');

  // Borra la evaluación (o la archiva si ya tiene intentos o entregas). El servidor decide y avisa.
  async function borrar(e: Evaluacion) {
    const texto = e.estado === 'borrador'
      ? `¿Borrar «${e.titulo}»? No se puede deshacer.`
      : `¿Borrar «${e.titulo}»? Si nadie la ha usado se elimina; si ya tiene intentos o entregas se archiva (se oculta y se cierra). No se puede deshacer.`;
    if (!(await confirmar({ titulo: 'Borrar evaluación', texto, boton: 'Borrar evaluación', peligro: true }))) return;
    setError(''); setAviso(''); setBorrando(e.id);
    try {
      const r = await adminEvalApi.borrarEvaluacion(uni.id, e.id);
      setAviso(r === 'borrada' ? 'Evaluación borrada.' : 'Evaluación archivada: ya tenía intentos o entregas, por eso no se elimina del todo.');
      await cargar();
    } catch (er) {
      setError(er instanceof Error ? er.message : 'No se pudo borrar la evaluación.');
    } finally { setBorrando(''); }
  }

  // Clona un examen: la copia queda como borrador (sin fechas ni notas) y se abre para ajustarla.
  async function clonar(e: Evaluacion) {
    if (!(await confirmar({ titulo: 'Clonar examen', texto: `Se creará una copia de «${e.titulo}» como borrador, con las mismas preguntas y configuración. No se copian fechas, estudiantes ni notas.`, boton: 'Clonar examen' }))) return;
    setError(''); setAviso(''); setBorrando(e.id);
    try {
      const id = await adminEvalApi.clonarEvaluacion(uni.id, e.id);
      navegar(id);
    } catch (er) {
      setError(er instanceof Error ? er.message : 'No se pudo clonar el examen.');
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
    const { data: creadas, error: e2 } = await supabase.from('evaluacion_pregunta').insert(preguntas.map((p, i) => ({
      universidad_id: uni.id, evaluacion_id: data.id, orden: i + 1, tipo: p.tipo, enunciado: p.enunciado, puntaje: p.puntaje,
      opciones: p.opciones ?? [], calculo: p.calculo ?? null, clave: p.clave ?? null, grupo: p.grupo ?? null,
      seccion: p.seccion ?? null, dificultad: p.dificultad ?? null, pide_justificacion: p.pide_justificacion === true,
    }))).select('id, orden');
    // «criterios» (opcional, solo desarrollo): la pauta privada para corregir.
    const pautas = (creadas ?? []).flatMap((q) => {
      const texto = preguntas[q.orden - 1]?.criterios;
      return typeof texto === 'string' && texto.trim() ? [{ evaluacion_pregunta_id: q.id, universidad_id: uni.id, texto: texto.trim() }] : [];
    });
    const e3 = !e2 && pautas.length ? (await supabase.from('criterio_correccion').insert(pautas)).error : null;
    if (e2 || e3) {
      await supabase.from('evaluacion').delete().eq('id', data.id);
      setImportando(false);
      setError(mensajeError(e2 ?? e3, 'La plantilla tiene un error y no se importó.')); return;
    }
    setImportando(false);
    navegar(data.id);
  }

  const codigo = (id: string) => cursos.find((c) => c.id === id)?.codigo ?? '—';
  // Para crear solo se ofrecen las activas; las archivadas siguen apareciendo en la lista de evaluaciones.
  const activas = cursos.filter((c) => c.estado !== 'archivado');

  const todas = lista ?? [];
  const ahora = Date.now();
  const cuenta = (f: typeof filtro) => (f === 'todas' ? todas.length : todas.filter((e) => estadoEfectivo(e, ahora) === f).length);
  const visibles = filtro === 'todas' ? todas : todas.filter((e) => estadoEfectivo(e, ahora) === filtro);
  const FILTROS: { id: typeof filtro; texto: string }[] = [
    { id: 'todas', texto: 'Todas' }, { id: 'borrador', texto: 'Borradores' }, { id: 'publicada', texto: 'Publicadas' }, { id: 'cerrada', texto: 'Cerradas' },
  ];

  return (
    <>
      <Encabezado titulo="Evaluaciones" sub={uni.nombre}
        acciones={<button className="primario" onClick={() => setNuevo((v) => !v)} aria-expanded={nuevo}>{nuevo ? 'Cancelar' : '+ Nueva evaluación'}</button>} />
      <Mensaje tipo="error" texto={error} />
      <Mensaje tipo="ok" texto={aviso} />

      {nuevo && (
        <section className="panel" aria-labelledby="ne">
          <h2 id="ne">Nueva evaluación</h2>
          {activas.length === 0 ? <p className="vacio">Crea una unidad curricular primero.</p> : (
            <>
              <form onSubmit={crear} className="formulario fila">
                <div><label htmlFor="ex-curso">Unidad curricular</label>
                  <select id="ex-curso" value={cursoId} onChange={(e) => setCursoId(e.target.value)}>
                    {activas.map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.nombre} · {c.periodo}</option>)}
                  </select></div>
                <div><label htmlFor="ex-tipo">Tipo</label>
                  <select id="ex-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as 'examen' | 'taller')}>
                    <option value="examen">Examen (en línea)</option><option value="taller">Taller (entrega de archivos)</option>
                  </select></div>
                <div><label htmlFor="ex-tit">Título</label>
                  <input id="ex-tit" value={titulo} onChange={(e) => setTitulo(e.target.value)} required maxLength={160} placeholder="Examen 1" /></div>
                <button className="primario" disabled={creando}>Crear borrador</button>
              </form>
              <details>
                <summary>O importar una plantilla (.json)</summary>
                <p className="suave">Carga un archivo con el examen (por ejemplo, <code>plantillas/eval3.json</code>). Se crea como borrador en la unidad curricular elegida arriba, con números propios para cada estudiante.</p>
                <input ref={archivo} type="file" accept="application/json,.json" onChange={(ch) => void importar(ch)} hidden />
                <p><button onClick={() => archivo.current?.click()} disabled={importando}>{importando ? 'Importando…' : 'Elegir archivo .json'}</button></p>
              </details>
            </>
          )}
        </section>
      )}

      {!lista ? <Cargando /> : lista.length === 0 ? (
        <p className="vacio">Todavía no hay evaluaciones en {uni.nombre}. Usa «+ Nueva evaluación» para crear la primera.</p>
      ) : (
        <>
          <div className="pestanas" role="group" aria-label="Filtrar por estado">
            {FILTROS.map((f) => (
              <button key={f.id} className={filtro === f.id ? 'activa' : ''} aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>{f.texto} ({cuenta(f.id)})</button>
            ))}
          </div>
          {visibles.length === 0 ? <p className="vacio">No hay evaluaciones en este estado.</p> : (
            <div className="tabla-envoltura" style={{ marginTop: '1rem' }}>
              <table><caption className="solo-lectores">Evaluaciones</caption>
                <thead><tr><th scope="col">Evaluación</th><th scope="col">Unidad curricular</th><th scope="col">Estado</th><th scope="col">Abre</th><th scope="col">Cierra</th><th scope="col"><span className="solo-lectores">Acciones</span></th></tr></thead>
                <tbody>
                  {visibles.map((e) => (
                    <tr key={e.id}>
                      <td><Link className="enlace-fila" to={e.id}>{e.titulo}</Link><div className="suave">{e.tipo === 'taller' ? 'Taller' : 'Examen'}</div></td>
                      <td>{codigo(e.curso_id)}</td>
                      <td><span className={`etiqueta ${e.estado === 'publicada' || e.notas_publicadas ? 'ok' : ''}`}>{e.notas_publicadas ? 'Notas publicadas' : ESTADOS[estadoEfectivo(e, ahora)]}</span></td>
                      <td>{fecha(e.abre_en)}</td><td>{fecha(e.cierra_en)}</td>
                      <td>
                        <div className="acciones">
                          <Link className="boton chico" to={e.id}>Abrir</Link>
                          <MenuMas etiqueta={`Más acciones de ${e.titulo}`} items={[...(e.tipo === 'examen' ? [{ texto: 'Clonar examen', deshabilitado: borrando === e.id, alElegir: () => void clonar(e) }, { texto: 'Vista previa', alElegir: () => navegar(`/u/${uni.id}/evaluaciones/${e.id}/vista-previa`) }] : []), { texto: 'Borrar evaluación', peligro: true, deshabilitado: borrando === e.id, alElegir: () => void borrar(e) }]} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {dialogo}
    </>
  );
}
