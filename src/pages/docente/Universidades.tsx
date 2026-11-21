import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useDocente } from '../../context/Docente';
import { supabase } from '../../lib/supabase';
import type { Universidad } from '../../lib/tipos';

export default function Universidades() {
  const { correo, salir } = useDocente();
  const [lista, setLista] = useState<Universidad[] | null>(null);
  const [error, setError] = useState('');
  const [nombre, setNombre] = useState('');
  const [sigla, setSigla] = useState('');
  const [creando, setCreando] = useState(false);

  async function cargar() {
    const { data, error: e } = await supabase.from('universidad').select('id, nombre, sigla').order('nombre');
    if (e) setError('No se pudieron cargar las universidades.');
    else setLista(data as Universidad[]);
  }
  useEffect(() => { void cargar(); }, []);

  async function crear(ev: FormEvent) {
    ev.preventDefault();
    setError('');
    setCreando(true);
    const { error: e } = await supabase.rpc('crear_universidad', { p_nombre: nombre.trim(), p_sigla: sigla.trim() });
    if (e) setError('No se pudo crear. Revisa el nombre y que la sigla (letras, números, guion) no exista ya.');
    else { setNombre(''); setSigla(''); await cargar(); }
    setCreando(false);
  }

  return (
    <main className="pagina-estrecha">
      <header className="barra-simple">
        <strong>Plataforma de evaluaciones</strong>
        <span className="suave">{correo}</span>
        <button onClick={() => void salir()}>Salir</button>
      </header>

      <h1>Elige dónde vas a trabajar</h1>
      <p className="error" role="alert">{error}</p>
      {!lista ? <p role="status">Cargando…</p> : (
        <ul className="lista-tarjetas grande">
          {lista.map((u) => (
            <li key={u.id}>
              <strong>{u.nombre}</strong>
              <span className="suave">{u.sigla}</span>
              <Link className="boton primario" to={`/u/${u.id}/cursos`}>Entrar</Link>
            </li>
          ))}
          {lista.length === 0 && <li className="vacio">Aún no hay universidades. Crea la primera abajo.</li>}
        </ul>
      )}

      <details>
        <summary>Crear universidad</summary>
        <form onSubmit={crear} className="formulario">
          <label htmlFor="un">Nombre</label>
          <input id="un" value={nombre} onChange={(e) => setNombre(e.target.value)} required minLength={2} maxLength={120} />
          <label htmlFor="us">Sigla</label>
          <input id="us" value={sigla} onChange={(e) => setSigla(e.target.value)} required maxLength={20} placeholder="UNI-A" />
          <button className="primario" disabled={creando}>Crear</button>
        </form>
      </details>
    </main>
  );
}
