import { useCallback, useEffect, useMemo, useState } from 'react';
import { adminEvalApi } from '../lib/api';
import type { Evaluacion, Habilitados, Universidad } from '../lib/tipos';
import { plural } from '../lib/util';
import { Mensaje } from './Avisos';
import { useConfirmar } from './Confirmar';

/**
 * «¿Quiénes lo presentan?»: por defecto lo presenta todo el curso. Con el interruptor encendido, solo los
 * estudiantes marcados (útil para una recuperativa). El servidor decide: aquí solo se edita la lista.
 */
export default function ElegirEstudiantes({ uni, ev, onGuardado }: { uni: Universidad; ev: Evaluacion; onGuardado: () => void }) {
  const { confirmar, dialogo } = useConfirmar();
  const [datos, setDatos] = useState<Habilitados | null | 'error'>(null);
  const [solo, setSolo] = useState(false);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [filtro, setFiltro] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const que = ev.tipo === 'taller' ? 'taller' : 'examen';

  const cargar = useCallback(async () => {
    try {
      const d = await adminEvalApi.habilitados(uni.id, ev.id);
      setDatos(d);
      setSolo(d.solo_elegidos);
      setMarcados(new Set(d.estudiantes.filter((e) => e.habilitado).map((e) => e.membresia_id)));
    } catch (e) {
      setDatos('error');
      setError(e instanceof Error ? e.message : 'No se pudo cargar la lista.');
    }
  }, [uni.id, ev.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  const lista = datos && datos !== 'error' ? datos.estudiantes : [];
  const original = useMemo(() => new Set(lista.filter((e) => e.habilitado).map((e) => e.membresia_id)), [lista]);
  const hayCambios = datos && datos !== 'error'
    && (solo !== datos.solo_elegidos || (solo && (marcados.size !== original.size || [...marcados].some((id) => !original.has(id)))));
  const visibles = lista.filter((e) => e.nombre.toLowerCase().includes(filtro.trim().toLowerCase()));

  function alternar(encender: boolean) {
    setSolo(encender); setAviso(''); setError('');
    // Al encender por primera vez, quienes ya empezaron o entregaron quedan marcados para no dejarlos fuera por sorpresa.
    if (encender && marcados.size === 0) setMarcados(new Set(lista.filter((e) => e.con_actividad).map((e) => e.membresia_id)));
  }
  function marcar(id: string, si: boolean) {
    setAviso('');
    setMarcados((prev) => { const n = new Set(prev); if (si) n.add(id); else n.delete(id); return n; });
  }

  async function guardar() {
    if (!datos || datos === 'error') return;
    const sinMarcar = lista.filter((e) => solo && e.con_actividad && !marcados.has(e.membresia_id));
    if (sinMarcar.length > 0 && !(await confirmar({ titulo: 'Hay estudiantes sin marcar',
      texto: `${plural(sinMarcar.length, 'estudiante ya empezó o entregó', 'estudiantes ya empezaron o entregaron')} y ${sinMarcar.length === 1 ? 'quedó' : 'quedaron'} sin marcar. `
        + 'Conservarán su intento y su nota, pero no podrán empezar otro intento. ¿Guardar así?', boton: 'Guardar así' }))) return;
    if (solo && marcados.size === 0 && !(await confirmar({ titulo: 'No marcaste a nadie', texto: `Por ahora ningún estudiante podrá presentar este ${que}. ¿Guardar así?`, boton: 'Guardar así' }))) return;
    setGuardando(true); setError(''); setAviso('');
    try {
      const r = await adminEvalApi.fijarHabilitados(uni.id, ev.id, solo, solo ? [...marcados] : []);
      setAviso(
        !r.solo_elegidos
          ? `Listo: ahora lo presenta toda la unidad curricular (${plural(lista.length, 'estudiante', 'estudiantes')}).`
          : `Listo: ${plural(r.habilitados, 'estudiante puede', 'estudiantes pueden')} presentarlo.${r.avisados > 0 ? ` ${plural(r.avisados, 'recibió', 'recibieron')} un aviso en la plataforma.` : ''}`,
      );
      await cargar();
      onGuardado();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar. Intenta de nuevo.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="quienes">
      {dialogo}
      <h2 id="quienes">¿Quiénes lo presentan?</h2>
      {datos === null && <p className="suave" role="status">Cargando estudiantes…</p>}
      {datos === 'error' && (
        <div>
          <Mensaje tipo="error" texto={error} />
          <button className="chico" onClick={() => { setError(''); setDatos(null); void cargar(); }}>Reintentar</button>
        </div>
      )}
      {datos && datos !== 'error' && (
        <>
          <label className="radio-linea">
            <input type="checkbox" checked={solo} onChange={(e) => alternar(e.target.checked)} disabled={guardando} />
            <span><strong>Solo estudiantes elegidos</strong><br />
              <span className="suave">
                {solo
                  ? `Marca a quienes sí presentan este ${que}. Los demás ni lo ven.`
                  : `Apagado: lo presentan todos los matriculados de la unidad curricular (${plural(lista.length, 'estudiante', 'estudiantes')}).`}
              </span>
            </span>
          </label>

          {solo && (
            <fieldset className="elegir">
              <legend className="suave">{marcados.size} de {lista.length} pueden presentarlo</legend>
              {lista.length > 12 && (
                <input type="search" aria-label="Buscar estudiante" placeholder="Buscar estudiante" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
              )}
              <div className="acciones">
                <button type="button" className="chico" onClick={() => setMarcados(new Set(lista.map((e) => e.membresia_id)))} disabled={guardando}>Marcar a todos</button>
                <button type="button" className="chico" onClick={() => setMarcados(new Set())} disabled={guardando}>Quitar a todos</button>
              </div>
              <ul className="elegir-lista">
                {visibles.map((e) => (
                  <li key={e.membresia_id}>
                    <label className="radio-linea">
                      <input type="checkbox" checked={marcados.has(e.membresia_id)} onChange={(x) => marcar(e.membresia_id, x.target.checked)} disabled={guardando} />
                      <span>{e.nombre}{e.con_actividad && <> <span className="etiqueta">{ev.tipo === 'taller' ? 'ya entregó' : 'ya empezó'}</span></>}</span>
                    </label>
                  </li>
                ))}
              </ul>
              {visibles.length === 0 && <p className="vacio">{lista.length === 0 ? 'Esta unidad curricular no tiene estudiantes matriculados.' : 'Ningún estudiante coincide con la búsqueda.'}</p>}
              {ev.estado === 'borrador' && <p className="suave">Al publicar, solo se avisa a los estudiantes marcados.</p>}
            </fieldset>
          )}

          <div className="acciones" style={{ marginTop: '1rem' }}>
            <button className="primario" onClick={() => void guardar()} disabled={!hayCambios || guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
          </div>
        </>
      )}
      <div aria-live="polite">
        {datos !== 'error' && <Mensaje tipo="error" texto={error} />}
        <Mensaje tipo="ok" texto={aviso} />
      </div>
    </section>
  );
}
