import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorApi, talleresApi } from '../../lib/api';
import type { DetalleResultado } from '../../lib/tipos';
import { numero } from '../../lib/util';
import Cargando from '../../components/Cargando';

export default function ResultadoDetalle() {
  const { evaluacionId } = useParams<{ evaluacionId: string }>();
  const navegar = useNavigate();
  const [d, setD] = useState<DetalleResultado | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    talleresApi.detalle(evaluacionId ?? '').then(setD).catch((e) => {
      if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true });
      else setError(e instanceof Error ? e.message : 'No se pudo cargar.');
    });
  }, [evaluacionId, navegar]);

  return (
    <main className="pagina-estrecha">
      <Link className="boton chico fantasma" to="/mis-evaluaciones">Mis evaluaciones</Link>
      {error ? <p className="error" role="alert">{error}</p> : !d ? <Cargando /> : (
        <>
          <h1>{d.titulo}</h1>
          <p><strong>Nota: {numero(d.nota)} / {numero(d.nota_maxima)}</strong></p>
          <ol className="lista-preguntas">
            {d.preguntas.map((p, i) => (
              <li key={i}>
                <p className="enunciado">{p.enunciado}</p>
                <p><span className="suave">Tu respuesta:</span> {p.respuesta?.trim() ? p.respuesta : <em>Sin responder</em>}</p>
                {p.correcta && p.puntaje != null && p.puntaje < p.puntaje_max && <p><span className="suave">Correcta:</span> <strong>{p.correcta}</strong></p>}
                <p className="suave">{numero(p.puntaje ?? 0)} de {numero(p.puntaje_max)} puntos</p>
                {p.comentario && <p>Comentario: {p.comentario}</p>}
              </li>
            ))}
          </ol>
        </>
      )}
    </main>
  );
}
