import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ErrorApi, talleresApi } from '../../lib/api';
import type { DetalleResultado } from '../../lib/tipos';
import { numero } from '../../lib/util';
import Cargando from '../../components/Cargando';
import CabeceraEst from '../../components/CabeceraEst';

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

  const pct = d && d.nota != null && d.nota_maxima > 0 ? Math.max(0, Math.min(100, (Number(d.nota) / Number(d.nota_maxima)) * 100)) : 0;

  return (
    <main className="est est-pagina">
      <CabeceraEst titulo={d?.titulo ?? 'Resultado'}>
        <p>Así te fue en cada pregunta.</p>
      </CabeceraEst>
      <div className="est-cuerpo-uno">
        {error ? <p className="error" role="alert">{error}</p> : !d ? <Cargando /> : (
          <>
            <section className="est-puntaje" aria-label="Tu nota">
              <span className="suave">Tu nota</span>
              <span className="nota-grande">{numero(d.nota)} <small>de {numero(d.nota_maxima)}</small></span>
              {d.nota != null && <progress className="est-barra" value={pct} max={100} aria-label={`${numero(d.nota)} de ${numero(d.nota_maxima)}`} />}
            </section>
            <h2 className="est-h2">Tus respuestas</h2>
            <ol className="est-respuestas">
              {d.preguntas.map((p, i) => {
                const estado = p.puntaje == null ? 'pendiente' : p.puntaje >= p.puntaje_max ? 'completo' : p.puntaje <= 0 ? 'cero' : 'parcial';
                const texto = { pendiente: 'Por calificar', completo: 'Puntaje completo', cero: 'Sin puntos', parcial: 'Puntaje parcial' }[estado];
                return (
                  <li key={i} data-estado={estado}>
                    <div className="est-card-cab">
                      <span className="est-numero" aria-label={`Pregunta ${i + 1}`}>{i + 1}</span>
                      <span className="est-pildora" data-estado={estado === 'completo' ? 'enviada' : estado === 'parcial' ? 'curso' : estado === 'cero' ? 'cerrada' : 'proxima'}>{texto}</span>
                      <span className="est-puntos">{numero(p.puntaje ?? 0)} / {numero(p.puntaje_max)} pt</span>
                    </div>
                    <p className="enunciado">{p.enunciado}</p>
                    <p className="est-tu-respuesta"><span className="suave">Tu respuesta</span>{p.respuesta?.trim() ? p.respuesta : <em>Sin responder</em>}</p>
                    {p.correcta && p.puntaje != null && p.puntaje < p.puntaje_max && <p className="est-correcta"><span className="suave">Respuesta correcta</span><strong>{p.correcta}</strong></p>}
                    {p.feedback_tu_respuesta && <p className="est-feedback"><span className="suave">{p.puntaje != null && p.puntaje >= p.puntaje_max ? 'Explicación' : 'Sobre tu respuesta'}</span>{p.feedback_tu_respuesta}</p>}
                    {p.feedback_correcta && p.puntaje != null && p.puntaje < p.puntaje_max && <p className="est-feedback"><span className="suave">Por qué es la correcta</span>{p.feedback_correcta}</p>}
                    {p.comentario && <p className="est-comentario"><span className="suave">Comentario</span>{p.comentario}</p>}
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>
    </main>
  );
}
