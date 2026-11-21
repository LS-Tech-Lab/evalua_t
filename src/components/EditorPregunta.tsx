import { useState, type FormEvent } from 'react';
import type { ContenidoPregunta, Dificultad, Opcion, TipoPregunta } from '../lib/tipos';
import { DIFICULTADES, TIPOS, nuevoId, opcionesIniciales } from '../lib/util';

export type DatosPregunta = ContenidoPregunta & { tema: string | null; dificultad: Dificultad | null };

type Props = {
  inicial?: Partial<DatosPregunta>;
  /** En el banco se piden tema y dificultad; dentro de un examen no. */
  conEtiquetas: boolean;
  etiquetaBoton: string;
  /** Devuelve un mensaje de error, o null si se guardó bien. */
  onGuardar: (d: DatosPregunta) => Promise<string | null>;
  onCancelar: () => void;
};

export default function EditorPregunta({ inicial, conEtiquetas, etiquetaBoton, onGuardar, onCancelar }: Props) {
  const tipoInicial = inicial?.tipo ?? 'opcion_multiple';
  const [tipo, setTipo] = useState<TipoPregunta>(tipoInicial);
  const [enunciado, setEnunciado] = useState(inicial?.enunciado ?? '');
  const [puntaje, setPuntaje] = useState(String(inicial?.puntaje ?? 1));
  const [tema, setTema] = useState(inicial?.tema ?? '');
  const [dificultad, setDificultad] = useState<Dificultad | ''>(inicial?.dificultad ?? '');
  const [opciones, setOpciones] = useState<Opcion[]>(inicial?.opciones?.length ? inicial.opciones : opcionesIniciales(tipoInicial));
  const [aceptadas, setAceptadas] = useState((inicial?.respuestas_aceptadas ?? []).join('\n'));
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  function cambiarTipo(t: TipoPregunta) {
    setTipo(t);
    setOpciones(opcionesIniciales(t));
    setError('');
  }

  const marcarCorrecta = (id: string) => setOpciones((os) => os.map((o) => ({ ...o, correcta: o.id === id })));
  const editarOpcion = (id: string, texto: string) => setOpciones((os) => os.map((o) => (o.id === id ? { ...o, texto } : o)));
  const quitarOpcion = (id: string) =>
    setOpciones((os) => {
      const resto = os.filter((o) => o.id !== id);
      // Si se quitó la correcta, la primera pasa a serlo (así nunca queda sin correcta).
      return resto.some((o) => o.correcta) ? resto : resto.map((o, i) => ({ ...o, correcta: i === 0 }));
    });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError('');
    const pts = Number(puntaje.replace(',', '.'));
    if (!enunciado.trim()) return setError('Escribe el enunciado.');
    if (!Number.isFinite(pts) || pts <= 0) return setError('El puntaje debe ser mayor que cero.');

    const lista = aceptadas.split('\n').map((s) => s.trim()).filter(Boolean);
    if ((tipo === 'opcion_multiple' || tipo === 'verdadero_falso') && opciones.some((o) => !o.texto.trim())) {
      return setError('Todas las opciones necesitan texto.');
    }
    if (tipo === 'respuesta_corta' && lista.length === 0) return setError('Escribe al menos una respuesta aceptada.');

    setGuardando(true);
    const msg = await onGuardar({
      tipo,
      enunciado: enunciado.trim(),
      puntaje: pts,
      opciones: tipo === 'opcion_multiple' || tipo === 'verdadero_falso' ? opciones.map((o) => ({ ...o, texto: o.texto.trim() })) : [],
      respuestas_aceptadas: tipo === 'respuesta_corta' ? lista : [],
      tema: conEtiquetas && tema.trim() ? tema.trim() : null,
      dificultad: conEtiquetas && dificultad ? dificultad : null,
    });
    if (msg) setError(msg);
    setGuardando(false);
  }

  return (
    <form onSubmit={enviar} className="editor-pregunta">
      <div className="formulario fila">
        <div>
          <label htmlFor="ep-tipo">Tipo</label>
          <select id="ep-tipo" value={tipo} onChange={(e) => cambiarTipo(e.target.value as TipoPregunta)}>
            {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ep-pts">Puntaje</label>
          <input id="ep-pts" inputMode="decimal" value={puntaje} onChange={(e) => setPuntaje(e.target.value)} required />
        </div>
        {conEtiquetas && (
          <>
            <div>
              <label htmlFor="ep-tema">Tema (opcional)</label>
              <input id="ep-tema" value={tema} onChange={(e) => setTema(e.target.value)} maxLength={80} />
            </div>
            <div>
              <label htmlFor="ep-dif">Dificultad</label>
              <select id="ep-dif" value={dificultad} onChange={(e) => setDificultad(e.target.value as Dificultad | '')}>
                <option value="">Sin indicar</option>
                {Object.entries(DIFICULTADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          </>
        )}
      </div>

      <label htmlFor="ep-enun">Enunciado</label>
      <textarea id="ep-enun" rows={3} value={enunciado} onChange={(e) => setEnunciado(e.target.value)} maxLength={5000} required />

      {tipo === 'opcion_multiple' && (
        <fieldset>
          <legend>Opciones (marca la correcta)</legend>
          {opciones.map((o, i) => (
            <div key={o.id} className="opcion-editable">
              <input type="radio" name="correcta" checked={o.correcta} onChange={() => marcarCorrecta(o.id)} aria-label={`Opción ${i + 1} es la correcta`} />
              <input value={o.texto} onChange={(e) => editarOpcion(o.id, e.target.value)} placeholder={`Opción ${i + 1}`} aria-label={`Texto de la opción ${i + 1}`} maxLength={500} />
              {opciones.length > 2 && <button type="button" onClick={() => quitarOpcion(o.id)} aria-label={`Quitar opción ${i + 1}`}>Quitar</button>}
            </div>
          ))}
          {opciones.length < 8 && (
            <button type="button" onClick={() => setOpciones((os) => [...os, { id: nuevoId(), texto: '', correcta: false }])}>+ Agregar opción</button>
          )}
        </fieldset>
      )}

      {tipo === 'verdadero_falso' && (
        <fieldset>
          <legend>Respuesta correcta</legend>
          {opciones.map((o) => (
            <label key={o.id} className="radio-linea">
              <input type="radio" name="vf" checked={o.correcta} onChange={() => marcarCorrecta(o.id)} /> {o.texto}
            </label>
          ))}
        </fieldset>
      )}

      {tipo === 'respuesta_corta' && (
        <>
          <label htmlFor="ep-acep">Respuestas aceptadas (una por línea)</label>
          <textarea id="ep-acep" rows={3} value={aceptadas} onChange={(e) => setAceptadas(e.target.value)} />
          <p className="suave">Se ignoran mayúsculas, tildes y espacios de más. Cualquier otra respuesta se califica manualmente si quieres corregirla.</p>
        </>
      )}

      {tipo === 'ensayo' && <p className="suave">Los ensayos con texto los calificas tú; los que se dejan en blanco valen cero automáticamente.</p>}

      <p className="error" role="alert">{error}</p>
      <button className="primario" disabled={guardando}>{guardando ? 'Guardando…' : etiquetaBoton}</button>{' '}
      <button type="button" onClick={onCancelar} disabled={guardando}>Cancelar</button>
    </form>
  );
}
