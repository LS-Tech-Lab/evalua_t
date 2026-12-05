import type { ResultadoIntento as Resultado } from '../lib/tipos';
import { fecha, numero } from '../lib/util';

type Props = { r: Resultado; porTiempo?: boolean };

/** Lo que ve el estudiante al entregar. Lo que se muestra lo decide la base según lo permitido por el docente. */
export default function ResultadoIntento({ r, porTiempo }: Props) {
  return (
    <>
      <h1>{porTiempo ? 'Se acabó el tiempo' : 'Examen enviado'}</h1>
      <p>{porTiempo ? 'Tu examen se envió con lo que tenías guardado.' : 'Recibimos tus respuestas.'}</p>

      {r.codigo_verificacion && (
        <div className="codigo-verificacion">
          <span className="suave">Código de verificación</span>
          <strong aria-label={`Código de verificación ${r.codigo_verificacion}`}>{r.codigo_verificacion}</strong>
          <span className="suave">Enviado el {fecha(r.enviado_en)}</span>
          <span className="suave">Guárdalo como comprobante. Cualquiera puede comprobarlo en <a href="/verificar">/verificar</a>.</span>
        </div>
      )}

      {r.nota_visible ? (
        <>
          {r.pendientes > 0
            ? <p className="aviso">Tu nota final está pendiente: el profesor debe calificar {r.pendientes} respuesta{r.pendientes === 1 ? '' : 's'}.</p>
            : <p className="nota-grande">Nota: <strong>{numero(r.nota)}</strong> / {numero(r.nota_maxima)}</p>}
          {r.partes.length > 1 && (
            <section aria-labelledby="partes">
              <h2 id="partes">Resultado por partes</h2>
              <ul className="partes">
                {r.partes.map((p) => (
                  <li key={p.seccion || 'general'}>
                    <span>{p.titulo}</span>
                    <span className="mono">{numero(p.obtenidos)} / {numero(p.posibles)}</span>
                    <span className="progreso" aria-hidden="true"><i style={{ width: `${p.posibles > 0 ? Math.round((p.obtenidos / p.posibles) * 100) : 0}%` }} /></span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <p className="suave">Verás tu nota cuando tu profesor la publique.</p>
      )}

      {r.correctas_visibles ? (
        r.errores.length === 0
          ? (r.nota_visible && <p className="ok">No tuviste errores en las preguntas automáticas.</p>)
          : (
            <section aria-labelledby="errores">
              <h2 id="errores">Tus errores, con la respuesta correcta</h2>
              <ol className="lista-preguntas">
                {r.errores.map((e, i) => (
                  <li key={i}>
                    <p className="enunciado">{e.enunciado}</p>
                    <p><span className="suave">Tu respuesta:</span> {e.tu_respuesta?.trim() ? e.tu_respuesta : <em>Sin responder</em>}</p>
                    {e.correcta && <p><span className="suave">Correcta:</span> <strong>{e.correcta}</strong></p>}
                    {e.feedback_tu_respuesta && <p className="est-feedback"><span className="suave">Sobre tu respuesta:</span> {e.feedback_tu_respuesta}</p>}
                    {e.feedback_correcta && <p className="est-feedback"><span className="suave">Por qué es la correcta:</span> {e.feedback_correcta}</p>}
                  </li>
                ))}
              </ol>
            </section>
          )
      ) : r.correctas_desde ? (
        <p className="suave">Las respuestas correctas se mostrarán después del cierre ({fecha(r.correctas_desde)}).</p>
      ) : null}
    </>
  );
}
