import { useEffect, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Encabezado } from '../../components/Encabezado';
import { supabase } from '../../lib/supabase';
import type { Curso, Universidad } from '../../lib/tipos';
import Cargando from '../../components/Cargando';

export default function Cursos() {
  const uni = useOutletContext<Universidad>();
  const [cursos, setCursos] = useState<Curso[] | null>(null);
  const [error, setError] = useState('');
  const [f, setF] = useState({ nombre: '', codigo: '', periodo: '' });
  const [guardando, setGuardando] = useState(false);
  const [nuevo, setNuevo] = useState(false);

  async function cargar() {
    // Siempre filtrado por universidad (la RLS lo exige además).
    const { data, error: e } = await supabase.from('curso').select('*').eq('universidad_id', uni.id).order('periodo', { ascending: false }).order('nombre');
    if (e) setError('No se pudieron cargar los cursos.');
    else setCursos(data as Curso[]);
  }
  useEffect(() => { void cargar(); }, [uni.id]);

  async function crear(ev: FormEvent) {
    ev.preventDefault();
    setError('');
    setGuardando(true);
    const { error: e } = await supabase.from('curso').insert({
      universidad_id: uni.id, nombre: f.nombre.trim(), codigo: f.codigo.trim(), periodo: f.periodo.trim(),
    });
    if (e) setError(e.code === '23505' ? 'Ya existe un curso con ese código en ese período.' : 'No se pudo crear el curso.');
    else { setF({ nombre: '', codigo: '', periodo: '' }); setNuevo(false); await cargar(); }
    setGuardando(false);
  }

  return (
    <>
      <Encabezado titulo="Cursos" sub={uni.nombre} acciones={<button className="primario" onClick={() => setNuevo((v) => !v)} aria-expanded={nuevo}>{nuevo ? 'Cancelar' : '+ Nuevo curso'}</button>} />
      {error && <p className="error" role="alert">{error}</p>}

      {nuevo && (
        <section className="panel" aria-labelledby="nc">
          <h2 id="nc">Nuevo curso</h2>
          <form onSubmit={crear} className="formulario fila">
            <div><label htmlFor="cn">Nombre</label><input id="cn" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} required minLength={2} maxLength={160} /></div>
            <div><label htmlFor="cc">Código</label><input id="cc" value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} required maxLength={40} /></div>
            <div><label htmlFor="cp">Período</label><input id="cp" value={f.periodo} onChange={(e) => setF({ ...f, periodo: e.target.value })} required maxLength={40} placeholder="2026-2" /></div>
            <button className="primario" disabled={guardando}>Crear curso</button>
          </form>
        </section>
      )}

      {!cursos ? <Cargando /> : cursos.length === 0 ? (
        <p className="vacio">Todavía no hay cursos en {uni.nombre}. Usa «+ Nuevo curso» para crear el primero.</p>
      ) : (
        <div className="tabla-envoltura">
          <table>
            <thead><tr><th>Código</th><th>Nombre</th><th>Período</th><th></th></tr></thead>
            <tbody>
              {cursos.map((c) => (
                <tr key={c.id}>
                  <td>{c.codigo}</td><td><Link className="enlace-fila" to={c.id}>{c.nombre}</Link></td><td>{c.periodo}</td>
                  <td><div className="acciones"><Link to={c.id}>Abrir</Link></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

    </>
  );
}
