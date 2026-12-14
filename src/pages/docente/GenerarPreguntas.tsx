import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Encabezado } from '../../components/Encabezado';
import EditorPregunta, { type DatosPregunta } from '../../components/EditorPregunta';
import Cargando from '../../components/Cargando';
import { iaApi } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import type { Curso, PreguntaIA, TipoGeneracionIA, UsoIA, Universidad } from '../../lib/tipos';
import { DIFICULTADES, TIPOS, mensajeError, numero } from '../../lib/util';
import { Mensaje } from '../../components/Avisos';
import { useConfirmar } from '../../components/Confirmar';

const MAX_MB = 10;
const MAX_MIN_EN_CURSO = 10;   // igual que la base: un trabajo «procesando» de más de 10 min se da por cortado
type TrabajoIA = { id: string; estado: 'procesando' | 'listo' | 'error'; error: string | null; generadas: number; rechazadas: number; archivo_nombre: string | null; creado_en: string };

function tiempo(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
const TIPOS_GEN: Record<TipoGeneracionIA, string> = {
  mixto: 'Mezcla de tipos', opcion_multiple: 'Opción múltiple', verdadero_falso: 'Verdadero / falso', respuesta_corta: 'Respuesta corta',
};

export default function GenerarPreguntas() {
  const { confirmar, dialogo } = useConfirmar();
  const uni = useOutletContext<Universidad>();
  const [cursos, setCursos] = useState<Curso[]>([]);
  const [curso, setCurso] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [tipo, setTipo] = useState<TipoGeneracionIA>('mixto');
  const [cantidad, setCantidad] = useState('5');
  const [tema, setTema] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [pendientes, setPendientes] = useState<PreguntaIA[] | null>(null);
  const [uso, setUso] = useState<UsoIA | null>(null);
  const [editando, setEditando] = useState<PreguntaIA | null>(null);
  const [ocupada, setOcupada] = useState(false);
  const [enCurso, setEnCurso] = useState<TrabajoIA | null>(null);   // trabajo «procesando» que ya está en el servidor
  const [ahora, setAhora] = useState(() => Date.now());
  const ultimoVisto = useRef<string | null>(null);                    // id del trabajo que vimos corriendo, para avisar cuando termine

  const cargar = useCallback(async () => {
    const [p, u, t] = await Promise.all([
      supabase.from('pregunta_ia').select('*').eq('universidad_id', uni.id).eq('estado', 'pendiente').order('creada_en', { ascending: true }),
      supabase.rpc('ia_uso_mes'),
      supabase.from('ia_trabajo').select('id, estado, error, generadas, rechazadas, archivo_nombre, creado_en')
        .eq('universidad_id', uni.id).order('creado_en', { ascending: false }).limit(1),
    ]);
    if (p.error) setError('No se pudieron cargar los borradores.');
    else setPendientes(p.data as PreguntaIA[]);
    if (!u.error && u.data) setUso(u.data as UsoIA);
    if (!t.error) {
      const ult = ((t.data ?? []) as TrabajoIA[])[0] ?? null;
      const reciente = !!ult && Date.now() - new Date(ult.creado_en).getTime() < MAX_MIN_EN_CURSO * 60_000;
      if (ult && ult.estado === 'procesando' && reciente) {
        ultimoVisto.current = ult.id;
        setEnCurso(ult);
      } else {
        setEnCurso(null);
        // Si veíamos un trabajo corriendo (por ejemplo, lanzado antes de recargar la página) y ya terminó, se avisa cómo salió.
        if (ult && ultimoVisto.current === ult.id) {
          ultimoVisto.current = null;
          if (ult.estado === 'listo') setAviso(`Terminó la generación: ${ult.generadas} borrador${ult.generadas === 1 ? '' : 'es'} para revisar${ult.rechazadas ? ` (${ult.rechazadas} descartad${ult.rechazadas === 1 ? 'o' : 'os'} por no cumplir las reglas)` : ''}.`);
          else if (ult.estado === 'error') setError(ult.error || 'La generación terminó con un error.');
        }
      }
    }
  }, [uni.id]);

  useEffect(() => {
    supabase.from('curso').select('*').eq('universidad_id', uni.id).eq('estado', 'activo').order('periodo', { ascending: false }).order('codigo')
      .then(({ data, error: e }) => { if (e) { setError('No se pudieron cargar las unidades curriculares.'); return; } const c = (data ?? []) as Curso[]; setCursos(c); setCurso((x) => x || c[0]?.id || ''); });
    void cargar();
  }, [uni.id, cargar]);

  // Mientras hay un trabajo corriendo en el servidor (y esta pantalla no lo está esperando directamente), se revisa cada 4 s si ya terminó.
  useEffect(() => {
    if (!enCurso || trabajando) return;
    const t = setInterval(() => void cargar(), 4000);
    return () => clearInterval(t);
  }, [enCurso, trabajando, cargar]);

  // Reloj para mostrar cuánto lleva la generación.
  const hayTrabajo = trabajando || !!enCurso;
  useEffect(() => {
    if (!hayTrabajo) return;
    setAhora(Date.now());
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [hayTrabajo]);
  const [inicioLocal, setInicioLocal] = useState<number | null>(null);
  const inicioMs = enCurso ? new Date(enCurso.creado_en).getTime() : inicioLocal;
  const nombreTrabajo = enCurso?.archivo_nombre ?? archivo?.name ?? null;

  const nombreCurso = (id: string) => cursos.find((c) => c.id === id)?.codigo ?? '—';

  async function generar(e: FormEvent) {
    e.preventDefault();
    if (hayTrabajo) return;
    setError(''); setAviso('');
    const n = Number(cantidad);
    if (!curso) return setError('Elige una unidad curricular.');
    if (!archivo) return setError('Elige un PDF.');
    if (!/\.pdf$/i.test(archivo.name) || (archivo.type && archivo.type !== 'application/pdf')) return setError('El archivo debe ser un PDF.');
    if (archivo.size > MAX_MB * 1024 * 1024) return setError(`El PDF pesa más de ${MAX_MB} MB.`);
    if (archivo.size === 0) return setError('El PDF está vacío.');
    if (!Number.isInteger(n) || n < 1 || n > 20) return setError('La cantidad debe ser un número de 1 a 20.');
    setTrabajando(true); setInicioLocal(Date.now());
    try {
      const r = await iaApi.generar({ universidad_id: uni.id, curso_id: curso, archivo, tipo, cantidad: n, tema });
      setAviso(`Listo: ${r.generadas} borrador${r.generadas === 1 ? '' : 'es'} para revisar${r.rechazadas ? ` (${r.rechazadas} descartad${r.rechazadas === 1 ? 'o' : 'os'} por no cumplir las reglas)` : ''}.`);
      setArchivo(null);
      const campo = document.getElementById('ia-pdf') as HTMLInputElement | null;
      if (campo) campo.value = '';
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setTrabajando(false); setInicioLocal(null);
      await cargar();
    }
  }

  async function revisar(p: PreguntaIA, accion: 'ia_aceptar' | 'ia_descartar') {
    setError(''); setAviso(''); setOcupada(true);
    const { error: e } = await supabase.rpc(accion, { p_id: p.id });
    setOcupada(false);
    if (e) setError(e.message?.includes('ia_ya_revisada') ? 'Esa pregunta ya fue revisada. Recarga la página.' : mensajeError(e, 'No se pudo completar la acción.'));
    await cargar();
  }

  async function aceptarTodas() {
    if (!pendientes?.length || !(await confirmar({ titulo: 'Pasar al banco', texto: `¿Pasar las ${pendientes.length} preguntas al banco? Revisaste que las respuestas sean correctas.`, boton: 'Pasar al banco' }))) return;
    setError(''); setAviso(''); setOcupada(true);
    let ok = 0;
    for (const p of pendientes) {
      const { error: e } = await supabase.rpc('ia_aceptar', { p_id: p.id });
      if (e) { setError(`Se pasaron ${ok}; una falló: ${mensajeError(e, 'error desconocido')}`); break; }
      ok++;
    }
    setOcupada(false);
    if (ok > 0 && !error) setAviso(`${ok} pregunta${ok === 1 ? '' : 's'} pasaron al banco.`);
    await cargar();
  }

  async function guardarEdicion(d: DatosPregunta): Promise<string | null> {
    if (!editando) return null;
    const { error: e } = await supabase.rpc('ia_editar', {
      p_id: editando.id,
      p_contenido: { enunciado: d.enunciado, puntaje: d.puntaje, opciones: d.opciones, respuestas_aceptadas: d.respuestas_aceptadas, tema: d.tema, dificultad: d.dificultad },
    });
    if (e) return mensajeError(e);
    setEditando(null);
    await cargar();
    return null;
  }

  return (
    <>
      {dialogo}
      <Encabezado titulo="Generar preguntas desde un PDF" sub={`${uni.nombre} · La IA propone borradores; nada entra al banco hasta que tú lo aceptes.`}
        acciones={<Link className="boton" to="../banco">Volver al banco</Link>} />
      <Mensaje tipo="error" texto={error} />
      <Mensaje tipo="ok" texto={aviso} />

      <section className="panel" aria-label="Nueva generación">
        <p className="suave">
          El PDF se envía al proveedor de IA para leerlo y <strong>no se guarda</strong> (se borra al terminar). No subas documentos con datos personales de estudiantes.
          La IA puede equivocarse: revisa cada pregunta y su respuesta antes de aceptarla.
        </p>
        <form onSubmit={(e) => void generar(e)} className="formulario fila">
          <div><label htmlFor="ia-curso">Unidad curricular</label>
            <select id="ia-curso" value={curso} onChange={(e) => setCurso(e.target.value)} disabled={hayTrabajo}>
              {cursos.map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.nombre} · {c.periodo}</option>)}
            </select></div>
          <div><label htmlFor="ia-pdf">PDF (máx. {MAX_MB} MB)</label>
            <input id="ia-pdf" type="file" accept="application/pdf,.pdf" disabled={hayTrabajo} onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} /></div>
          <div><label htmlFor="ia-tipo">Tipo</label>
            <select id="ia-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoGeneracionIA)} disabled={hayTrabajo}>
              {Object.entries(TIPOS_GEN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></div>
          <div><label htmlFor="ia-cant">Cantidad (1 a 20)</label>
            <input id="ia-cant" inputMode="numeric" value={cantidad} onChange={(e) => setCantidad(e.target.value)} disabled={hayTrabajo} /></div>
          <div><label htmlFor="ia-tema">Tema (opcional)</label>
            <input id="ia-tema" value={tema} maxLength={80} onChange={(e) => setTema(e.target.value)} disabled={hayTrabajo} placeholder="Ej.: Claves foráneas" /></div>
          <div className="acciones">
            <button className="primario" disabled={hayTrabajo || cursos.length === 0}>{hayTrabajo ? 'Generando…' : 'Generar borradores'}</button>
          </div>
        </form>
        {hayTrabajo && (
          <div className="generando" role="status" aria-live="polite">
            <span className="generando-rueda" aria-hidden="true" />
            <div>
              <strong>Generando preguntas…</strong>
              <span className="suave">
                {nombreTrabajo ? `${nombreTrabajo} · ` : ''}lleva {inicioMs ? tiempo(ahora - inicioMs) : '0:00'}.
                Puede tardar un par de minutos. No hace falta que te quedes: si sales o recargas, el trabajo sigue en el servidor y aquí verás que continúa.
                Los borradores aparecerán abajo cuando termine.
              </span>
            </div>
          </div>
        )}
        {uso && <p className="suave">Este mes llevas US$ {numero(uso.gasto_usd)} de gasto en IA · {uso.trabajos_24h} generaci{uso.trabajos_24h === 1 ? 'ón' : 'ones'} en las últimas 24 horas.</p>}
      </section>

      <h2>Borradores por revisar</h2>
      {!pendientes ? <Cargando /> : pendientes.length === 0 ? (
        <p className="vacio">No tienes borradores pendientes.</p>
      ) : (
        <>
          <div className="panel acciones" role="group" aria-label="Acciones sobre todos los borradores">
            <span className="suave">{pendientes.length} pendiente{pendientes.length === 1 ? '' : 's'}.</span>
            <button disabled={ocupada || !!editando} onClick={() => void aceptarTodas()}>Pasar todas al banco</button>
          </div>
          <ul className="lista-preguntas">
            {pendientes.map((p) => (
              <li key={p.id}>
                {editando?.id === p.id ? (
                  <EditorPregunta key={p.id} inicial={p} conEtiquetas borrador etiquetaBoton="Guardar cambios" onGuardar={guardarEdicion} onCancelar={() => setEditando(null)} />
                ) : (
                  <>
                    <div className="meta">
                      <span className="etiqueta">{TIPOS[p.tipo]}</span>
                      <span className="etiqueta">{nombreCurso(p.curso_id)}</span>
                      {p.dificultad && <span className="etiqueta">{DIFICULTADES[p.dificultad]}</span>}
                      {p.tema && <span className="etiqueta">{p.tema}</span>}
                    </div>
                    <p className="enunciado">{p.enunciado}</p>
                    {p.tipo === 'respuesta_corta' ? (
                      <p className="suave">Respuestas aceptadas: {p.respuestas_aceptadas.join(' · ')}</p>
                    ) : (
                      <ul className="opciones-borrador">
                        {p.opciones.map((o) => <li key={o.id}>{o.correcta ? '✔ Correcta: ' : '• '}{o.texto}</li>)}
                      </ul>
                    )}
                    {p.fuente && <p className="suave">Fuente: {p.fuente}</p>}
                    <div className="acciones">
                      <button className="primario" disabled={ocupada || !!editando} onClick={() => void revisar(p, 'ia_aceptar')}>Aceptar</button>
                      <button disabled={ocupada || !!editando} onClick={() => setEditando(p)}>Editar</button>
                      <button disabled={ocupada || !!editando} onClick={() => void revisar(p, 'ia_descartar')}>Descartar</button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
