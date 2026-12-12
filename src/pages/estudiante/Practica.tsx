import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ErrorApi, practicaApi } from '../../lib/api';
import type { Dificultad, PracticaOpciones } from '../../lib/tipos';
import { plural } from '../../lib/util';
import Cargando from '../../components/Cargando';
import { Mensaje } from '../../components/Avisos';

const ETIQUETA_DIFICULTAD: Record<Dificultad, string> = { facil: 'Fácil', media: 'Media', dificil: 'Difícil' };
const CANTIDADES = [5, 10, 15, 20];

/** Pantalla de inicio del modo práctica: el estudiante elige tema, dificultad y cuántas preguntas. */
export default function Practica() {
  const { cursoId = '' } = useParams<{ cursoId: string }>();
  const [params] = useSearchParams();
  const repasarDe = params.get('repasar') ?? undefined;
  const navegar = useNavigate();
  const [op, setOp] = useState<PracticaOpciones | null>(null);
  const [error, setError] = useState('');
  const [tema, setTema] = useState('');
  const [dificultad, setDificultad] = useState('');
  const [cantidad, setCantidad] = useState(10);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    practicaApi.opciones(cursoId).then(setOp).catch((e) => {
      if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true });
      else setError(e instanceof Error ? e.message : 'No se pudo abrir la práctica. Intenta de nuevo.');
    });
  }, [cursoId, navegar]);

  async function empezar(ev: FormEvent) {
    ev.preventDefault();
    setError(''); setEnviando(true);
    try {
      const id = await practicaApi.iniciar(cursoId, {
        tema: tema || undefined, dificultad: dificultad || undefined, cantidad, repasar_de: repasarDe,
      });
      navegar(`/practica/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo empezar. Intenta de nuevo.');
      setEnviando(false);
    }
  }

  if (!op && !error) return <Cargando pantalla />;
  if (!op) {
    return (
      <main className="tarjeta-centrada">
        <h1>Práctica no disponible</h1>
        <Mensaje tipo="error" texto={error} />
        <Link className="boton" to={`/curso/${cursoId}`}>Volver a la unidad curricular</Link>
      </main>
    );
  }

  return (
    <main className="practica">
      <Link className="est-volver est-volver-claro" to={`/curso/${cursoId}`}>← Volver a la unidad curricular</Link>
      <h1>Practicar</h1>
      <p className="practica-nota">
        Aquí no hay nota ni tiempo. Respondes y ves enseguida si acertaste y por qué.
        Lo que hagas aquí no cambia tus calificaciones.
      </p>

      {op.total === 0 ? (
        <div className="est-vacio"><strong>Aún no hay preguntas para practicar</strong><p>Tu profesor todavía no ha habilitado preguntas en esta unidad curricular.</p></div>
      ) : (
        <form onSubmit={empezar} className="practica-form">
          {repasarDe && <p className="practica-aviso" role="status">Vas a repasar las preguntas que fallaste.</p>}
          <label>Tema
            <select value={tema} onChange={(e) => setTema(e.target.value)}>
              <option value="">Todos ({op.total})</option>
              {op.temas.map((t) => <option key={t.tema} value={t.tema}>{t.tema} ({t.total})</option>)}
            </select>
          </label>
          <label>Dificultad
            <select value={dificultad} onChange={(e) => setDificultad(e.target.value)}>
              <option value="">Cualquiera</option>
              {(Object.keys(ETIQUETA_DIFICULTAD) as Dificultad[]).filter((d) => op.dificultades[d]).map((d) =>
                <option key={d} value={d}>{ETIQUETA_DIFICULTAD[d]} ({op.dificultades[d]})</option>)}
            </select>
          </label>
          <fieldset>
            <legend>Cantidad de preguntas</legend>
            <div className="practica-cantidades">
              {CANTIDADES.map((n) => (
                <label key={n} className="radio-linea">
                  <input type="radio" name="cantidad" checked={cantidad === n} onChange={() => setCantidad(n)} /> {n}
                </label>
              ))}
            </div>
          </fieldset>
          <Mensaje tipo="error" texto={error} />
          <button className="boton primario" type="submit" disabled={enviando}>
            {enviando ? 'Preparando…' : `Empezar (${plural(cantidad, 'pregunta', 'preguntas')})`}
          </button>
        </form>
      )}
    </main>
  );
}
