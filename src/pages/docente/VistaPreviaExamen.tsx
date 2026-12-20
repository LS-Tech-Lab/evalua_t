import { useEffect, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { Encabezado, MenuEvaluacion } from '../../components/Encabezado';
import { supabase } from '../../lib/supabase';
import type { Evaluacion, EvaluacionPregunta, Universidad } from '../../lib/tipos';
import Cargando from '../../components/Cargando';

type Fila = EvaluacionPregunta & { seccion?: string | null; pide_justificacion?: boolean };

/**
 * Vista previa de un examen: lo que verá el estudiante, sin crear un intento y sin guardar nada
 * (lo que se marque o escriba aquí vive solo en esta pantalla y se pierde al salir).
 * No muestra las respuestas correctas ni las explicaciones. Las preguntas salen en el orden del examen:
 * el orden al azar y los números propios de cada estudiante se aplican solo cuando alguien lo presenta.
 */
export default function VistaPreviaExamen() {
  const uni = useOutletContext<Universidad>();
  const { eid } = useParams<{ eid: string }>();
  const [ev, setEv] = useState<Evaluacion | null | undefined>(undefined);
  const [preguntas, setPreguntas] = useState<Fila[]>([]);
  const [resp, setResp] = useState<Record<string, string>>({});

  useEffect(() => {
    let vivo = true;
    (async () => {
      const { data: e } = await supabase.from('evaluacion').select('*').eq('id', eid ?? '').eq('universidad_id', uni.id).maybeSingle();
      if (!vivo) return;
      setEv((e as Evaluacion | null) ?? null);
      if (!e) return;
      const { data: p } = await supabase.from('evaluacion_pregunta').select('*').eq('evaluacion_id', e.id).eq('universidad_id', uni.id).order('orden').order('id');
      if (vivo) setPreguntas((p ?? []) as Fila[]);
    })();
    return () => { vivo = false; };
  }, [eid, uni.id]);

  if (ev === undefined) return <Cargando />;
  if (ev === null) return <><h1>Evaluación no encontrada</h1><p>No existe en {uni.nombre}.</p><Link className="boton" to={`/u/${uni.id}/evaluaciones`}>Volver a evaluaciones</Link></>;
  if (ev.tipo !== 'examen') return <><h1>Solo los exámenes tienen vista previa</h1><Link className="boton" to={`/u/${uni.id}/evaluaciones/${ev.id}`}>Volver</Link></>;

  const total = preguntas.reduce((s, p) => s + Number(p.puntaje), 0);
  const poner = (id: string, v: string) => setResp((r) => ({ ...r, [id]: v }));

  return (
    <>
      <Encabezado migas={[{ texto: 'Evaluaciones', a: `/u/${uni.id}/evaluaciones` }, { texto: ev.titulo, a: `/u/${uni.id}/evaluaciones/${ev.id}` }, { texto: 'Vista previa' }]} titulo={ev.titulo} sub="Vista previa del examen" />
      <MenuEvaluacion base={`/u/${uni.id}/evaluaciones/${ev.id}`} tipo="examen" />
      <p className="aviso" role="note">
        Así lo verá el estudiante. No cuenta como intento y no se guarda nada. No se muestran las respuestas correctas.
        {ev.aleatorio_preguntas && ' El orden de las preguntas será distinto para cada estudiante.'}
        {ev.plantilla && ' Este examen usa una plantilla: los números y las preguntas de cada grupo cambian por estudiante.'}
      </p>
      <p className="suave">
        {preguntas.length} pregunta{preguntas.length === 1 ? '' : 's'} · {total.toLocaleString('es-VE')} pt
        {ev.tiempo_limite_min ? ` · ${ev.tiempo_limite_min} min` : ' · sin tiempo límite'}
        {` · ${ev.intentos} intento${ev.intentos === 1 ? '' : 's'}`}
        {ev.bloquear_copia_pega ? ' · copiar y pegar bloqueado' : ''}
      </p>
      {ev.instrucciones.trim() && <details className="instrucciones" open><summary>Instrucciones</summary><p>{ev.instrucciones}</p></details>}
      {preguntas.length === 0 ? <p className="vacio">Este examen todavía no tiene preguntas.</p> : (
        <ol className="vista-previa">
          {preguntas.map((p, i) => (
            <li key={p.id} className="panel" aria-label={`Pregunta ${i + 1}`}>
              <p className="suave">
                Pregunta {i + 1} de {preguntas.length} · {Number(p.puntaje).toLocaleString('es-VE')} pt
                {p.seccion ? ` · ${p.seccion.replace(/_/g, ' ')}` : ''}
              </p>
              <p className="enunciado-grande">{p.enunciado}</p>
              {(p.tipo === 'opcion_multiple' || p.tipo === 'verdadero_falso' || p.tipo === 'calculada_opcion') && (
                <div role="radiogroup" aria-label={`Opciones de la pregunta ${i + 1}`} className="opciones">
                  {p.opciones.map((o) => (
                    <label key={o.id} className={`opcion ${resp[p.id] === o.id ? 'elegida' : ''}`}>
                      <input type="radio" name={`vp-${p.id}`} checked={resp[p.id] === o.id} onChange={() => poner(p.id, o.id)} />
                      <span>{o.texto}</span>
                    </label>
                  ))}
                </div>
              )}
              {p.tipo === 'numerica' && <input className="numero" inputMode="decimal" value={resp[p.id] ?? ''} onChange={(e) => poner(p.id, e.target.value)} placeholder="Solo el número" aria-label={`Respuesta de la pregunta ${i + 1}`} />}
              {p.tipo === 'respuesta_corta' && <input value={resp[p.id] ?? ''} onChange={(e) => poner(p.id, e.target.value)} placeholder="Escribe tu respuesta" aria-label={`Respuesta de la pregunta ${i + 1}`} />}
              {p.tipo === 'ensayo' && <textarea rows={5} value={resp[p.id] ?? ''} onChange={(e) => poner(p.id, e.target.value)} placeholder="Escribe tu respuesta" aria-label={`Respuesta de la pregunta ${i + 1}`} />}
              {p.pide_justificacion && <p className="suave">Esta pregunta pide al estudiante que justifique su respuesta.</p>}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
