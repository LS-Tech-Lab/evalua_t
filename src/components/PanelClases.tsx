import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { plural } from '../lib/util';
import type { ClaseDocente, Universidad } from '../lib/tipos';
import Cargando from './Cargando';
import { Mensaje } from './Avisos';
import AgregarClase from './AgregarClase';
import ReemplazarClase from './ReemplazarClase';
import { useConfirmar } from './Confirmar';
import { adminEvalApi } from '../lib/api';

type Avance = { clase_id: string; completada: boolean };

/** Clases del curso para el docente: ve todas, las abre, las publica o las oculta y mira cuántos las completaron. */
export default function PanelClases({ uni, cursoId }: { uni: Universidad; cursoId: string }) {
  const [clases, setClases] = useState<ClaseDocente[] | null>(null);
  const [avances, setAvances] = useState<Avance[]>([]);
  const [matriculados, setMatriculados] = useState(0);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [reemplazando, setReemplazando] = useState<ClaseDocente | null>(null);
  const { confirmar, dialogo } = useConfirmar();

  const cargar = useCallback(async () => {
    setError('');
    const { data, error: e } = await supabase.from('clase').select('*')
      .eq('universidad_id', uni.id).eq('curso_id', cursoId).order('orden').order('creado_en');
    if (e) { setError('No se pudieron cargar las clases.'); setClases([]); return; }
    const lista = (data ?? []) as ClaseDocente[];
    setClases(lista);
    if (lista.length === 0) return;
    const [{ count }, { data: av }] = await Promise.all([
      supabase.from('matricula').select('membresia_id', { count: 'exact', head: true })
        .eq('universidad_id', uni.id).eq('curso_id', cursoId).eq('estado', 'activa'),
      supabase.from('clase_avance').select('clase_id, completada').eq('universidad_id', uni.id).in('clase_id', lista.map((c) => c.id)),
    ]);
    setMatriculados(count ?? 0);
    setAvances((av ?? []) as Avance[]);
  }, [uni.id, cursoId]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function alternar(c: ClaseDocente) {
    setError(''); setAviso(''); setOcupada(c.id);
    const { error: e } = await supabase.from('clase').update({ publicada: !c.publicada }).eq('id', c.id).eq('universidad_id', uni.id);
    if (e) setError('No se pudo cambiar el estado de la clase.');
    else {
      setAviso(c.publicada ? 'La clase quedó oculta: los estudiantes ya no la ven.' : 'Clase publicada: los estudiantes inscritos ya pueden verla.');
      setClases((l) => (l ?? []).map((x) => (x.id === c.id ? { ...x, publicada: !c.publicada } : x)));
    }
    setOcupada(null);
  }

  async function borrar(c: ClaseDocente) {
    const empezaron = avances.filter((a) => a.clase_id === c.id).length;
    const ok = await confirmar({
      titulo: '¿Borrar esta clase?',
      texto: `«${c.titulo}» se borra para siempre${empezaron ? ` junto con el avance de ${plural(empezaron, 'estudiante', 'estudiantes')}` : ''}. No se puede deshacer.${c.publicada ? ' Si solo quieres que los estudiantes dejen de verla, usa «Ocultar».' : ''}`,
      boton: 'Borrar clase',
      peligro: true,
    });
    if (!ok) return;
    setError(''); setAviso(''); setOcupada(c.id);
    try {
      await adminEvalApi.borrarClase(uni.id, c.id);
      setAviso('Clase borrada.');
      setClases((l) => (l ?? []).filter((x) => x.id !== c.id));
      setAvances((l) => l.filter((a) => a.clase_id !== c.id));
    } catch (er) {
      setError(er instanceof Error && er.message ? er.message : 'No se pudo borrar la clase. Intenta de nuevo.');
    } finally {
      setOcupada(null);
    }
  }

  return (
    <section aria-labelledby="clases-curso">
      <h2 id="clases-curso">Clases</h2>
      <Mensaje tipo="error" texto={error} />
      <Mensaje tipo="ok" texto={aviso} />
      <AgregarClase universidadId={uni.id} cursoId={cursoId}
        alAgregar={() => { setAviso('Clase guardada. Está oculta: ábrela con «Ver» para revisarla y luego pulsa «Publicar».'); void cargar(); }} />
      {reemplazando && (
        <ReemplazarClase key={reemplazando.id} universidadId={uni.id} clase={reemplazando}
          empezaron={avances.filter((a) => a.clase_id === reemplazando.id).length}
          alCerrar={() => setReemplazando(null)}
          alReemplazar={() => { setReemplazando(null); setError(''); setAviso('Clase reemplazada. Conserva su lugar, su estado y el avance de los estudiantes: ábrela con «Ver» para revisarla.'); void cargar(); }} />
      )}
      {clases === null ? <Cargando /> : clases.length === 0 ? (
        <div className="panel">
          <p className="suave">Esta unidad curricular todavía no tiene clases. Pulsa «Agregar clase», elige el archivo HTML y luego la publicas desde aquí.</p>
        </div>
      ) : (
        <ul className="doc-filas">
          {clases.map((c) => {
            const llegaron = avances.filter((a) => a.clase_id === c.id);
            const completaron = llegaron.filter((a) => a.completada).length;
            return (
              <li key={c.id}>
                <div className="doc-fila-texto">
                  <Link className="doc-fila-titulo" to={`/u/${uni.id}/ver-clase/${c.id}`}>{c.titulo}</Link>
                  <span className="suave">
                    {plural(c.total_diapositivas, 'diapositiva', 'diapositivas')}
                    {c.publicada ? ` · la completaron ${completaron} de ${plural(matriculados, 'estudiante', 'estudiantes')} (${llegaron.length} la empezaron)` : ''}
                  </span>
                </div>
                <div className="acciones clase-acciones">
                  <span className={`etiqueta ${c.publicada ? 'ok' : 'alerta'}`}>{c.publicada ? 'Publicada' : 'Oculta'}</span>
                  <Link className="boton chico" to={`/u/${uni.id}/ver-clase/${c.id}`}>Ver</Link>
                  <button type="button" className="chico" disabled={ocupada === c.id} onClick={() => void alternar(c)}>{c.publicada ? 'Ocultar' : 'Publicar'}</button>
                  <button type="button" className="chico" disabled={ocupada === c.id} onClick={() => { setAviso(''); setReemplazando(c); }}>Reemplazar</button>
                  <button type="button" className="chico peligro" disabled={ocupada === c.id} onClick={() => void borrar(c)}>Borrar</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {dialogo}
    </section>
  );
}
