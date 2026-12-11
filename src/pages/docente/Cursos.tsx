import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Encabezado } from '../../components/Encabezado';
import { supabase } from '../../lib/supabase';
import { codigoSugerido } from '../../lib/codigoCurso';
import type { Curso, Universidad } from '../../lib/tipos';
import Cargando from '../../components/Cargando';
import { IconoCursos } from '../../components/Iconos';

export default function Cursos() {
  const uni = useOutletContext<Universidad>();
  const [cursos, setCursos] = useState<Curso[] | null>(null);
  const [error, setError] = useState('');
  const [f, setF] = useState({ nombre: '', codigo: '', periodo: '' });
  // Mientras el docente no escriba el código a mano, se sugiere solo a partir del nombre y el período.
  const [codigoManual, setCodigoManual] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [nuevo, setNuevo] = useState(false);

  async function cargar() {
    // Siempre filtrado por universidad (la RLS lo exige además).
    const { data, error: e } = await supabase.from('curso').select('*').eq('universidad_id', uni.id).order('periodo', { ascending: false }).order('nombre');
    if (e) setError('No se pudieron cargar las unidades curriculares.');
    else setCursos(data as Curso[]);
  }
  useEffect(() => { void cargar(); }, [uni.id]);

  // Códigos ya usados en el período escrito: la sugerencia no los repite.
  const usados = useMemo(() => (cursos ?? []).filter((c) => c.periodo.trim() === f.periodo.trim()).map((c) => c.codigo), [cursos, f.periodo]);
  useEffect(() => {
    if (!codigoManual) setF((x) => ({ ...x, codigo: codigoSugerido(x.nombre, x.periodo, usados) }));
  }, [f.nombre, f.periodo, usados, codigoManual]);

  function abrirNuevo() {
    if (!nuevo) {
      // El período del curso más reciente suele ser el mismo del nuevo.
      setF({ nombre: '', codigo: '', periodo: cursos?.[0]?.periodo ?? '' });
      setCodigoManual(false);
    }
    setNuevo((v) => !v);
  }

  async function crear(ev: FormEvent) {
    ev.preventDefault();
    setError('');
    setGuardando(true);
    const { error: e } = await supabase.from('curso').insert({
      universidad_id: uni.id, nombre: f.nombre.trim(), codigo: f.codigo.trim(), periodo: f.periodo.trim(),
    });
    if (e) setError(e.code === '23505' ? 'Ya existe una unidad curricular con ese código en ese período.' : 'No se pudo crear la unidad curricular.');
    else { setF({ nombre: '', codigo: '', periodo: '' }); setCodigoManual(false); setNuevo(false); await cargar(); }
    setGuardando(false);
  }

  return (
    <>
      <Encabezado titulo="Unidades curriculares" sub={uni.nombre} acciones={<button className="primario" onClick={abrirNuevo} aria-expanded={nuevo}>{nuevo ? 'Cancelar' : '+ Nueva unidad curricular'}</button>} />
      {error && <p className="error" role="alert">{error}</p>}

      {nuevo && (
        <section className="panel" aria-labelledby="nc">
          <h2 id="nc">Nueva unidad curricular</h2>
          <form onSubmit={crear} className="formulario fila">
            <div><label htmlFor="cn">Nombre</label><input id="cn" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} required minLength={2} maxLength={160} /></div>
            <div><label htmlFor="cp">Período</label><input id="cp" value={f.periodo} onChange={(e) => setF({ ...f, periodo: e.target.value })} required maxLength={40} placeholder="2026-2" /></div>
            <div>
              <label htmlFor="cc">Código</label>
              <input id="cc" value={f.codigo} onChange={(e) => { setCodigoManual(true); setF({ ...f, codigo: e.target.value }); }} required maxLength={40} aria-describedby="cc-ayuda" />
              <p id="cc-ayuda" className="suave ayuda-campo">
                {codigoManual
                  ? <>Lo escribiste tú. <button type="button" className="chico fantasma" onClick={() => setCodigoManual(false)}>Volver a sugerirlo</button></>
                  : 'Se arma solo con el nombre y el período. Puedes cambiarlo.'}
              </p>
            </div>
            <button className="primario" disabled={guardando}>Crear unidad curricular</button>
          </form>
        </section>
      )}

      {!cursos ? <Cargando /> : cursos.length === 0 ? (
        <div className="est-vacio">
          <span className="est-vacio-icono" aria-hidden="true"><IconoCursos /></span>
          <strong>Todavía no hay unidades curriculares en {uni.nombre}</strong>
          <p>Crea la primera con «+ Nueva unidad curricular». Después podrás inscribir estudiantes y programar evaluaciones.</p>
        </div>
      ) : (
        <ul className="doc-cursos">
          {cursos.map((c) => (
            <li key={c.id}>
              <span className="est-curso-codigo">{c.codigo}</span>
              <Link className="doc-curso-nombre" to={c.id}>{c.nombre}</Link>
              <span className="suave">Período {c.periodo}</span>
              <Link className="boton chico" to={c.id}>Abrir unidad curricular</Link>
            </li>
          ))}
        </ul>
      )}

    </>
  );
}
