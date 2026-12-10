import { useState } from 'react';
import { supabase } from '../lib/supabase';
import type { RubricaCriterio } from '../lib/tipos';
import { mensajeError, numero } from '../lib/util';

type NivelEd = { nombre: string; descripcion: string; puntos: string };
type CriterioEd = { nombre: string; descripcion: string; puntos_max: string; niveles: NivelEd[] };

const MAX_CRITERIOS = 12;
const MAX_NIVELES = 6;

const aEditable = (cs: RubricaCriterio[]): CriterioEd[] => cs.map((c) => ({
  nombre: c.nombre, descripcion: c.descripcion ?? '', puntos_max: String(c.puntos_max),
  niveles: c.niveles.map((n) => ({ nombre: n.nombre, descripcion: n.descripcion ?? '', puntos: String(n.puntos) })),
}));
const num = (t: string) => Number(t.replace(',', '.'));

type Props = {
  evaluacionId: string;
  inicial: RubricaCriterio[];
  /** Si ya se calificó con la rúbrica, no se puede cambiar. */
  bloqueada: boolean;
  onGuardada: () => Promise<void>;
};

export default function EditorRubrica({ evaluacionId, inicial, bloqueada, onGuardada }: Props) {
  const [cs, setCs] = useState<CriterioEd[]>(() => aEditable(inicial));
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [guardando, setGuardando] = useState(false);

  const total = cs.reduce((s, c) => s + (Number.isFinite(num(c.puntos_max)) ? num(c.puntos_max) : 0), 0);
  const cambiarC = (i: number, p: Partial<CriterioEd>) => setCs(cs.map((c, k) => (k === i ? { ...c, ...p } : c)));
  const cambiarN = (i: number, j: number, p: Partial<NivelEd>) =>
    cambiarC(i, { niveles: cs[i].niveles.map((n, k) => (k === j ? { ...n, ...p } : n)) });
  const mover = (i: number, d: -1 | 1) => {
    const k = i + d;
    if (k < 0 || k >= cs.length) return;
    const copia = [...cs]; [copia[i], copia[k]] = [copia[k], copia[i]]; setCs(copia);
  };

  async function guardar() {
    setError(''); setAviso('');
    for (const [i, c] of cs.entries()) {
      const pm = num(c.puntos_max);
      if (!c.nombre.trim()) return setError(`El criterio ${i + 1} necesita un nombre.`);
      if (!Number.isFinite(pm) || pm <= 0 || pm > 1000) return setError(`Los puntos de "${c.nombre.trim()}" deben ser mayores que 0.`);
      for (const n of c.niveles) {
        const p = num(n.puntos);
        if (!n.nombre.trim()) return setError(`Todos los niveles de "${c.nombre.trim()}" necesitan nombre.`);
        if (!Number.isFinite(p) || p < 0 || p > pm) return setError(`Los puntos de cada nivel de "${c.nombre.trim()}" van de 0 a ${numero(pm)}.`);
      }
    }
    const cuerpo = cs.map((c) => ({
      nombre: c.nombre.trim(), descripcion: c.descripcion.trim() || null, puntos_max: num(c.puntos_max),
      niveles: c.niveles.map((n) => ({ nombre: n.nombre.trim(), descripcion: n.descripcion.trim() || null, puntos: num(n.puntos) })),
    }));
    setGuardando(true);
    const { error: er } = await supabase.rpc('guardar_rubrica', { p_evaluacion: evaluacionId, p_criterios: cuerpo });
    setGuardando(false);
    if (er) return setError(er.message.includes('rubrica_en_uso') ? 'Ya calificaste con esta rúbrica: no se puede cambiar.' : mensajeError(er, 'No se pudo guardar la rúbrica.'));
    setAviso(cuerpo.length === 0 ? 'Rúbrica quitada.' : 'Rúbrica guardada.');
    await onGuardada();
  }

  if (bloqueada) {
    return <p className="suave">Ya hay entregas calificadas con esta rúbrica, así que no se puede cambiar. Si necesitas otra, anula esas calificaciones primero.</p>;
  }

  return (
    <div className="editor-rubrica">
      {cs.length === 0 && <p className="suave">Este taller no tiene rúbrica: se califica con una sola nota.</p>}
      {cs.map((c, i) => (
        <fieldset key={i} className="rubrica-ed-criterio">
          <legend>Criterio {i + 1}</legend>
          <div className="formulario fila">
            <div><label htmlFor={`rc-n-${i}`}>Nombre</label><input id={`rc-n-${i}`} value={c.nombre} maxLength={120} onChange={(e) => cambiarC(i, { nombre: e.target.value })} /></div>
            <div><label htmlFor={`rc-p-${i}`}>Puntos máximos</label><input id={`rc-p-${i}`} inputMode="decimal" value={c.puntos_max} onChange={(e) => cambiarC(i, { puntos_max: e.target.value })} style={{ width: '6rem' }} /></div>
          </div>
          <label htmlFor={`rc-d-${i}`}>Qué se evalúa (opcional)</label>
          <input id={`rc-d-${i}`} value={c.descripcion} maxLength={500} onChange={(e) => cambiarC(i, { descripcion: e.target.value })} />
          <p className="suave">Niveles (opcional): ayudan a calificar y el estudiante los ve antes de entregar.</p>
          {c.niveles.map((n, j) => (
            <div key={j} className="formulario fila rubrica-ed-nivel">
              <input aria-label={`Nombre del nivel ${j + 1} del criterio ${i + 1}`} placeholder="Nivel (ej. Excelente)" value={n.nombre} maxLength={80} onChange={(e) => cambiarN(i, j, { nombre: e.target.value })} />
              <input aria-label={`Puntos del nivel ${j + 1} del criterio ${i + 1}`} placeholder="Pts" inputMode="decimal" value={n.puntos} onChange={(e) => cambiarN(i, j, { puntos: e.target.value })} style={{ width: '5rem' }} />
              <input aria-label={`Descripción del nivel ${j + 1} del criterio ${i + 1}`} placeholder="Descripción (opcional)" value={n.descripcion} maxLength={400} onChange={(e) => cambiarN(i, j, { descripcion: e.target.value })} />
              <button type="button" className="chico" onClick={() => cambiarC(i, { niveles: c.niveles.filter((_, k) => k !== j) })} aria-label={`Quitar nivel ${j + 1} del criterio ${i + 1}`}>Quitar</button>
            </div>
          ))}
          <div className="acciones">
            <button type="button" className="chico" disabled={c.niveles.length >= MAX_NIVELES}
              onClick={() => cambiarC(i, { niveles: [...c.niveles, { nombre: '', descripcion: '', puntos: '' }] })}>+ Nivel</button>
            <button type="button" className="chico" onClick={() => mover(i, -1)} disabled={i === 0} aria-label={`Subir criterio ${i + 1}`}>↑</button>
            <button type="button" className="chico" onClick={() => mover(i, 1)} disabled={i === cs.length - 1} aria-label={`Bajar criterio ${i + 1}`}>↓</button>
            <button type="button" className="chico" onClick={() => setCs(cs.filter((_, k) => k !== i))}>Quitar criterio</button>
          </div>
        </fieldset>
      ))}
      <div className="acciones">
        <button type="button" disabled={cs.length >= MAX_CRITERIOS} onClick={() => setCs([...cs, { nombre: '', descripcion: '', puntos_max: '', niveles: [] }])}>+ Criterio</button>
        <button type="button" className="primario" disabled={guardando} onClick={() => void guardar()}>{guardando ? 'Guardando…' : 'Guardar rúbrica'}</button>
      </div>
      {cs.length > 0 && <p className="suave">Suma de la rúbrica: {numero(total)} puntos. La nota del taller se calcula en proporción a su nota máxima.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {aviso && <p className="ok" role="status">{aviso}</p>}
    </div>
  );
}
