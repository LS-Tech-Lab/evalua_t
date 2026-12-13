import { useEffect, useRef, useState } from 'react';
import type { ResumenBorrado } from '../lib/api';

type Props = {
  /** Texto del botón que abre la ventana. */
  boton: string;
  /** Frase corta: «la unidad curricular X» / «al estudiante X». */
  que: string;
  /** Lo que hay que escribir para confirmar (código de la unidad o nombre del estudiante). */
  palabra: string;
  /** Sin argumento cuenta lo que se borraría; con la palabra escrita borra de verdad. */
  llamar: (confirmar?: string, forzar?: boolean) => Promise<ResumenBorrado>;
  alTerminar: () => void;
  /** Si se pasa, el botón no se dibuja: la ventana se abre cada vez que este número cambia (para usarla desde un menú «⋯»). */
  senal?: number;
};

const ETIQUETAS: [keyof ResumenBorrado, string, string][] = [
  ['evaluaciones', 'evaluación', 'evaluaciones'], ['preguntas_banco', 'pregunta del banco', 'preguntas del banco'],
  ['matriculas', 'matrícula', 'matrículas'], ['intentos', 'intento de examen', 'intentos de examen'],
  ['entregas', 'entrega', 'entregas'], ['clases', 'clase', 'clases'], ['practicas', 'práctica', 'prácticas'],
];

// Borrado definitivo, solo para el docente. Primero cuenta lo que se perdería, luego pide escribir una palabra.
export default function BorradoTotal({ boton, que, palabra, llamar, alTerminar, senal }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [resumen, setResumen] = useState<ResumenBorrado | null>(null);
  const [escrito, setEscrito] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [acepto, setAcepto] = useState(false);

  async function abrir() {
    setResumen(null); setEscrito(''); setError(''); setAcepto(false);
    ref.current?.showModal();
    try { setResumen(await llamar()); } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo revisar.'); }
  }
  const previa = useRef(senal);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (senal !== undefined && senal !== previa.current) { previa.current = senal; void abrir(); } }, [senal]);
  function cerrar() { if (!ocupado) ref.current?.close(); }
  async function borrar() {
    setOcupado(true); setError('');
    try {
      await llamar(escrito, acepto);
      ref.current?.close();
      alTerminar();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo borrar.'); }
    finally { setOcupado(false); }
  }

  const hayNotas = resumen?.bloqueos.includes('notas_publicadas') ?? false;
  const sellado = resumen?.bloqueos.includes('con_sello') ?? false;
  const bloqueado = sellado;
  const falta = hayNotas && !acepto;
  const filas = resumen ? ETIQUETAS.filter(([k]) => typeof resumen[k] === 'number' && (resumen[k] as number) > 0) : [];

  return (
    <>
      {senal === undefined && <button type="button" className="peligro" onClick={() => void abrir()}>{boton}</button>}
      <dialog ref={ref} className="dialogo" aria-labelledby="bt-titulo" onCancel={(e) => { e.preventDefault(); cerrar(); }}>
        <h2 id="bt-titulo">Borrar definitivamente {que}</h2>
        {!resumen && !error && <p>Revisando qué se borraría…</p>}
        {resumen && (
          <>
            {filas.length > 0
              ? <p>Se borrará para siempre, sin poder recuperarlo: {filas.map(([k, s, p]) => `${resumen[k]} ${resumen[k] === 1 ? s : p}`).join(', ')}.</p>
              : <p>No tiene datos asociados. Se borrará solo {que}.</p>}
            {sellado && (
              <p role="alert" className="error">
                No se puede borrar: tiene {resumen.reportes_sellados} reporte(s) sellado(s), que son prueba oficial y no se tocan.
                {palabra.length > 0 && que.startsWith('la unidad') ? ' Usa «Archivar» en su lugar.' : ''}
              </p>
            )}
            {hayNotas && !sellado && (
              <label className="casilla">
                <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} />
                Tiene notas publicadas. Entiendo que se perderán y quiero borrarlo igualmente.
              </label>
            )}
            {!bloqueado && (
              <label>Para confirmar, escribe exactamente <strong>{palabra}</strong>
                <input value={escrito} onChange={(e) => setEscrito(e.target.value)} autoComplete="off" />
              </label>
            )}
          </>
        )}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="acciones">
          <button type="button" autoFocus onClick={cerrar} disabled={ocupado}>Cancelar</button>
          {resumen && !bloqueado && (
            <button type="button" className="peligro" disabled={ocupado || escrito !== palabra || falta} onClick={() => void borrar()}>
              {ocupado ? 'Borrando…' : 'Borrar definitivamente'}
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}
