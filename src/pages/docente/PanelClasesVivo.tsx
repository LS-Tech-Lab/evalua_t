import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import type { ClaseVivo } from '../../lib/tipos';
import { aLocal, deLocal, mensajeError } from '../../lib/util';
import { Mensaje } from '../../components/Avisos';
import { useConfirmar } from '../../components/Confirmar';

type Formulario = { titulo: string; descripcion: string; inicia: string; duracion: string; enlace: string; grabacion: string };
const VACIO: Formulario = { titulo: '', descripcion: '', inicia: '', duracion: '60', enlace: '', grabacion: '' };

const cuando = (iso: string) => new Date(iso).toLocaleString('es-VE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Clases en vivo del curso: el docente programa la clase con su enlace de Meet (o Zoom, Jitsi, Teams); los estudiantes lo ven desde 15 min antes. */
export default function PanelClasesVivo({ universidadId, cursoId }: { universidadId: string; cursoId: string }) {
  const { confirmar, dialogo } = useConfirmar();
  const [clases, setClases] = useState<ClaseVivo[] | null>(null);
  const [f, setF] = useState<Formulario>(VACIO);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.from('clase_vivo').select('*')
      .eq('universidad_id', universidadId).eq('curso_id', cursoId).eq('estado', 'programada').order('inicia_en', { ascending: false }).limit(50);
    if (e) setError('No se pudieron cargar las clases en vivo.');
    else setClases(data as ClaseVivo[]);
  }, [universidadId, cursoId]);
  useEffect(() => { void cargar(); }, [cargar]);

  const campo = (k: keyof Formulario) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  function nueva() { setEditandoId(null); setF(VACIO); setAbierto(true); setError(''); setAviso(''); }
  function editar(c: ClaseVivo) {
    setEditandoId(c.id); setAbierto(true); setError(''); setAviso('');
    setF({ titulo: c.titulo, descripcion: c.descripcion ?? '', inicia: aLocal(c.inicia_en), duracion: String(c.duracion_min), enlace: c.enlace, grabacion: c.grabacion_url ?? '' });
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(''); setAviso('');
    const dur = Number(f.duracion);
    if (!f.titulo.trim()) return setError('Escribe el título de la clase.');
    if (!f.inicia) return setError('Elige la fecha y la hora de inicio.');
    if (!Number.isInteger(dur) || dur < 15 || dur > 480) return setError('La duración debe ser de 15 a 480 minutos.');
    if (!/^https:\/\//i.test(f.enlace.trim())) return setError('Pega el enlace completo de la videollamada (empieza por https://).');
    setGuardando(true);
    const { error: er } = await supabase.rpc('clase_vivo_guardar', {
      p_universidad: universidadId, p_curso: cursoId, p_id: editandoId,
      p_contenido: {
        titulo: f.titulo.trim(), descripcion: f.descripcion.trim(), inicia_en: deLocal(f.inicia), duracion_min: dur,
        enlace: f.enlace.trim(), grabacion_url: f.grabacion.trim(),
      },
    });
    setGuardando(false);
    if (er) return setError(mensajeError(er));
    setAviso(editandoId ? 'Clase actualizada.' : 'Clase programada. Los estudiantes la ven en su unidad curricular.');
    setAbierto(false); setEditandoId(null); setF(VACIO);
    await cargar();
  }

  async function cancelar(c: ClaseVivo) {
    if (!(await confirmar({ titulo: 'Cancelar clase', texto: `¿Cancelar la clase «${c.titulo}»? Los estudiantes dejarán de verla.`, boton: 'Cancelar clase', peligro: true }))) return;
    setError(''); setAviso('');
    const { error: er } = await supabase.rpc('clase_vivo_cancelar', { p_id: c.id });
    if (er) setError(mensajeError(er, 'No se pudo cancelar la clase.'));
    else setAviso('Clase cancelada.');
    await cargar();
  }

  return (
    <section className="panel" aria-labelledby="cv-t">
      {dialogo}
      <h2 id="cv-t">Clases en vivo</h2>
      <p className="suave">
        Programa la clase y pega el enlace de Google Meet (también sirven Zoom, Jitsi y Teams). Los estudiantes ven el enlace en su unidad curricular desde 15 minutos antes de la hora de inicio.
        La plataforma no transmite el video.
      </p>
      <Mensaje tipo="error" texto={error} />
      <Mensaje tipo="ok" texto={aviso} />

      {!abierto && <div className="acciones"><button className="primario" onClick={nueva}>+ Programar clase</button></div>}

      {abierto && (
        <form onSubmit={(e) => void guardar(e)} className="formulario" aria-label={editandoId ? 'Editar clase en vivo' : 'Programar clase en vivo'}>
          <label htmlFor="cv-titulo">Título</label>
          <input id="cv-titulo" value={f.titulo} maxLength={120} onChange={campo('titulo')} placeholder="Ej.: Repaso de claves foráneas" />
          <label htmlFor="cv-desc">Descripción (opcional)</label>
          <textarea id="cv-desc" value={f.descripcion} maxLength={1000} rows={2} onChange={campo('descripcion')} />
          <div className="fila">
            <div><label htmlFor="cv-inicia">Inicio</label><input id="cv-inicia" type="datetime-local" value={f.inicia} onChange={campo('inicia')} /></div>
            <div><label htmlFor="cv-dur">Duración (minutos)</label><input id="cv-dur" inputMode="numeric" value={f.duracion} onChange={campo('duracion')} /></div>
          </div>
          <label htmlFor="cv-enlace">Enlace de la videollamada</label>
          <input id="cv-enlace" type="url" value={f.enlace} maxLength={300} onChange={campo('enlace')} placeholder="https://meet.google.com/abc-defg-hij" />
          {editandoId && (
            <>
              <label htmlFor="cv-grab">Enlace de la grabación (opcional, para después de la clase)</label>
              <input id="cv-grab" type="url" value={f.grabacion} maxLength={500} onChange={campo('grabacion')} placeholder="https://drive.google.com/…" />
            </>
          )}
          <div className="acciones">
            <button className="primario" disabled={guardando}>{guardando ? 'Guardando…' : editandoId ? 'Guardar cambios' : 'Programar'}</button>
            <button type="button" onClick={() => { setAbierto(false); setEditandoId(null); }}>Cancelar</button>
          </div>
        </form>
      )}

      {!clases ? null : clases.length === 0 ? (
        <p className="vacio">Aún no hay clases en vivo programadas.</p>
      ) : (
        <ul className="lista-simple">
          {clases.map((c) => (
            <li key={c.id}>
              <strong>{c.titulo}</strong> · {cuando(c.inicia_en)} · {c.duracion_min} min
              {c.grabacion_url && <span className="etiqueta"> Con grabación</span>}
              <div className="acciones">
                <button className="chico" onClick={() => editar(c)}>Editar</button>
                <button className="chico" onClick={() => void cancelar(c)}>Cancelar clase</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
