import { useRef, useState } from 'react';
import { adminEvalApi } from '../lib/api';
import { prepararClase, revisarArchivoClase, type ClasePreparada } from '../lib/prepararClase';
import { Mensaje } from './Avisos';
import { origenTexto } from './origenTexto';

/** «Agregar clase»: eliges el HTML, la plataforma lo prepara y lo guarda. Queda oculta hasta que la publiques. */
export default function AgregarClase({ universidadId, cursoId, alAgregar }: { universidadId: string; cursoId: string; alAgregar: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [prep, setPrep] = useState<ClasePreparada | null>(null);
  const [nombre, setNombre] = useState('');
  const [titulo, setTitulo] = useState('');
  const [resumen, setResumen] = useState('');
  const [total, setTotal] = useState('');
  const [error, setError] = useState('');
  const [subiendo, setSubiendo] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  function cerrar() {
    setAbierto(false); setPrep(null); setNombre(''); setTitulo(''); setResumen(''); setTotal(''); setError('');
    if (entrada.current) entrada.current.value = '';
  }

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
    setTitulo((p.titulo ?? f.name.replace(/\.html?$/i, '').replace(/[-_]+/g, ' ')).slice(0, 160));
    setTotal(p.total ? String(p.total) : '');
    setResumen(p.resumen ?? '');
  }

  async function subir(e: React.FormEvent) {
    e.preventDefault();
    if (!prep) return;
    const n = Number(total);
    if (titulo.trim().length < 2) { setError('Escribe el título de la clase.'); return; }
    if (!Number.isInteger(n) || n < 1 || n > 500) { setError('Indica cuántas diapositivas tiene la clase (de 1 a 500).'); return; }
    setError(''); setSubiendo(true);
    try {
      await adminEvalApi.agregarClase({ universidad_id: universidadId, curso_id: cursoId, html: prep.html, titulo: titulo.trim(), resumen: resumen.trim(), total_diapositivas: n });
      cerrar();
      alAgregar();
    } catch (er) {
      setError(er instanceof Error && er.message ? er.message : 'No se pudo guardar la clase. Intenta de nuevo.');
    } finally {
      setSubiendo(false);
    }
  }

  if (!abierto) {
    return <div className="acciones"><button type="button" className="primario" onClick={() => setAbierto(true)}>+ Agregar clase</button></div>;
  }

  return (
    <form onSubmit={(e) => void subir(e)} className="formulario panel" aria-label="Agregar clase">
      <p className="suave">Elige el archivo HTML de la clase. La plataforma lo prepara y lo guarda; queda <strong>oculta</strong> hasta que la publiques.</p>
      <label htmlFor="ac-archivo">Archivo de la clase (.html, hasta 5 MB)</label>
      <input id="ac-archivo" ref={entrada} type="file" accept=".html,.htm,text/html" onChange={(e) => void elegir(e)} />
      <Mensaje tipo="error" texto={error} />
      {prep && (
        <>
          {prep.problemas.map((t) => <p key={t} className="aviso" role="alert">{t}</p>)}
          {prep.avisos.length > 0 && <ul className="suave">{prep.avisos.map((t) => <li key={t}>{t}</li>)}</ul>}
          <label htmlFor="ac-titulo">Título</label>
          <input id="ac-titulo" value={titulo} maxLength={160} onChange={(e) => setTitulo(e.target.value)} />
          <label htmlFor="ac-resumen">Resumen (opcional)</label>
          <textarea id="ac-resumen" rows={2} maxLength={400} value={resumen} onChange={(e) => setResumen(e.target.value)} aria-describedby="ac-resumen-ayuda" />
          <p id="ac-resumen-ayuda" className="suave">{prep.resumen ? 'Se tomó de la descripción de la clase. Puedes cambiarlo.' : 'La clase no trae descripción: escríbelo si quieres que los estudiantes vean un resumen.'}</p>
          <label htmlFor="ac-total">Número de diapositivas</label>
          <input id="ac-total" inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value.replace(/\D/g, '').slice(0, 3))} aria-describedby="ac-total-ayuda" />
          <p id="ac-total-ayuda" className="suave">
            {prep.total ? `Se detectaron ${prep.total} en «${nombre}»${origenTexto(prep.origenTotal)}. Corrígelo si no es así.` : 'No se pudo contarlas solo: escribe cuántas tiene. Con eso se mide el avance de cada estudiante.'}
          </p>
        </>
      )}
      <div className="acciones">
        <button className="primario" disabled={!prep || subiendo}>{subiendo ? 'Guardando…' : 'Guardar clase'}</button>
        <button type="button" onClick={cerrar} disabled={subiendo}>Cancelar</button>
      </div>
    </form>
  );
}
