import { useRef, useState } from 'react';
import { adminEvalApi } from '../lib/api';
import { prepararClase, revisarArchivoClase, type ClasePreparada } from '../lib/prepararClase';
import { plural } from '../lib/util';
import type { ClaseDocente } from '../lib/tipos';
import { Mensaje } from './Avisos';
import { useConfirmar } from './Confirmar';
import { origenTexto } from './origenTexto';

/**
 * «Reemplazar»: cambia el HTML de una clase que ya existe sin borrarla. Conserva su lugar en la lista, si está publicada u oculta
 * y el avance de los estudiantes (que se ajusta si cambia el número de diapositivas).
 */
export default function ReemplazarClase({ universidadId, clase, empezaron, alCerrar, alReemplazar }: {
  universidadId: string; clase: ClaseDocente; empezaron: number; alCerrar: () => void; alReemplazar: () => void;
}) {
  const [prep, setPrep] = useState<ClasePreparada | null>(null);
  const [nombre, setNombre] = useState('');
  const [titulo, setTitulo] = useState(clase.titulo);
  const [resumen, setResumen] = useState(clase.resumen ?? '');
  const [total, setTotal] = useState(String(clase.total_diapositivas));
  const [error, setError] = useState('');
  const [subiendo, setSubiendo] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const { confirmar, dialogo } = useConfirmar();

  async function elegir(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setError(''); setPrep(null);
    if (!f) return;
    let texto = '';
    try { texto = await f.text(); } catch { setError('No se pudo leer el archivo.'); return; }
    const problema = revisarArchivoClase(f.name, f.size, texto);
    if (problema) { setError(problema); return; }
    const p = prepararClase(texto);
    setPrep(p);
    setNombre(f.name);
    // El número se actualiza con el de la clase nueva si se pudo detectar; si no, se queda el actual y se avisa abajo.
    setTotal(p.total ? String(p.total) : String(clase.total_diapositivas));
    // El resumen escrito a mano se respeta; solo se rellena con el de la clase nueva cuando todavía no había uno.
    if (!clase.resumen && p.resumen) setResumen(p.resumen);
  }

  async function reemplazar(e: React.FormEvent) {
    e.preventDefault();
    if (!prep) return;
    const n = Number(total);
    if (titulo.trim().length < 2) { setError('Escribe el título de la clase.'); return; }
    if (!Number.isInteger(n) || n < 1 || n > 500) { setError('Indica cuántas diapositivas tiene la clase (de 1 a 500).'); return; }
    const cambioTotal = n !== clase.total_diapositivas;
    const ok = await confirmar({
      titulo: '¿Reemplazar esta clase?',
      texto: `«${clase.titulo}» pasará a usar el archivo nuevo.${clase.publicada ? ' Como está publicada, los estudiantes verán la versión nueva la próxima vez que la abran.' : ' Sigue oculta.'}`
        + ` ${empezaron ? `Se conserva el avance de ${plural(empezaron, 'estudiante', 'estudiantes')}${cambioTotal ? ' y se ajusta al nuevo número de diapositivas' : ''}.` : 'Nadie la ha empezado todavía.'}`
        + ' El archivo anterior se borra y no se puede recuperar.',
      boton: 'Reemplazar clase',
    });
    if (!ok) return;
    setError(''); setSubiendo(true);
    try {
      await adminEvalApi.reemplazarClase({
        universidad_id: universidadId, clase_id: clase.id, curso_id: clase.curso_id, html: prep.html,
        titulo: titulo.trim(), resumen: resumen.trim(), total_diapositivas: n,
      });
      alReemplazar();
    } catch (er) {
      setError(er instanceof Error && er.message ? er.message : 'No se pudo reemplazar la clase. Intenta de nuevo.');
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <form onSubmit={(e) => void reemplazar(e)} className="formulario panel" aria-label={`Reemplazar la clase ${clase.titulo}`}>
      <p className="suave">
        Elige el archivo HTML corregido de «<strong>{clase.titulo}</strong>». La clase conserva su lugar, su estado ({clase.publicada ? 'publicada' : 'oculta'}) y el avance de los estudiantes.
      </p>
      <label htmlFor="rc-archivo">Archivo nuevo (.html, hasta 5 MB)</label>
      <input id="rc-archivo" ref={entrada} type="file" accept=".html,.htm,text/html" onChange={(e) => void elegir(e)} />
      <Mensaje tipo="error" texto={error} />
      {prep && (
        <>
          {prep.problemas.map((t) => <p key={t} className="aviso" role="alert">{t}</p>)}
          {prep.avisos.length > 0 && <ul className="suave">{prep.avisos.map((t) => <li key={t}>{t}</li>)}</ul>}
          <label htmlFor="rc-titulo">Título</label>
          <input id="rc-titulo" value={titulo} maxLength={160} onChange={(e) => setTitulo(e.target.value)} />
          <label htmlFor="rc-resumen">Resumen (opcional)</label>
          <textarea id="rc-resumen" rows={2} maxLength={400} value={resumen} onChange={(e) => setResumen(e.target.value)} />
          <label htmlFor="rc-total">Número de diapositivas</label>
          <input id="rc-total" inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value.replace(/\D/g, '').slice(0, 3))} aria-describedby="rc-total-ayuda" />
          <p id="rc-total-ayuda" className="suave">
            {prep.total
              ? `Se detectaron ${prep.total} en «${nombre}»${origenTexto(prep.origenTotal)}${prep.total !== clase.total_diapositivas ? `; la clase tenía ${clase.total_diapositivas}` : ''}. Corrígelo si no es así.`
              : `No se pudo contarlas solo: se dejó el número actual (${clase.total_diapositivas}). Corrígelo si cambió.`}
          </p>
        </>
      )}
      <div className="acciones">
        <button className="primario" disabled={!prep || subiendo}>{subiendo ? 'Reemplazando…' : 'Reemplazar clase'}</button>
        <button type="button" onClick={alCerrar} disabled={subiendo}>Cancelar</button>
      </div>
      {dialogo}
    </form>
  );
}
