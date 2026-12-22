import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { adminApi, TANDA } from '../lib/api';
import { decodificarCsv, descargar, generarCsv, parsearCsv, type FilaCsv } from '../lib/csv';
import type { EstudianteFila, ResultadoFila, Universidad } from '../lib/tipos';
import { fecha } from '../lib/util';
import Cargando from './Cargando';
import BorradoTotal from './BorradoTotal';
import MenuMas from './MenuMas';
import { Mensaje } from './Avisos';
import AyudaBreve from './AyudaBreve';
import { useConfirmar } from './Confirmar';

type Props = { uni: Universidad; cursoId?: string; cursoCodigo?: string };

const formatoFecha = fecha;

/** Lista y gestión de estudiantes de la universidad activa (opcionalmente de un curso). */
export default function PanelEstudiantes({ uni, cursoId, cursoCodigo }: Props) {
  const { confirmar, dialogo } = useConfirmar();
  const [filas, setFilas] = useState<EstudianteFila[] | null>(null);
  const [busca, setBusca] = useState('');
  const [senales, setSenales] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  // Modo temporal: la clave de entrada son los últimos 4 dígitos de la cédula.
  const [claveCedula, setClaveCedula] = useState(true);
  // Estudiante cuyo nombre se está corrigiendo (uno a la vez).
  const [editando, setEditando] = useState<{ id: string; nombre: string } | null>(null);
  const [guardandoNombre, setGuardandoNombre] = useState(false);
  // Códigos recién generados: se muestran UNA vez y no se guardan en ningún otro sitio.
  const [recien, setRecien] = useState<{ nombre: string; cedula: string; codigo: string }[]>([]);

  const cargar = useCallback(async () => {
    try { setFilas(await adminApi.listar(uni.id, cursoId)); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar.'); }
  }, [uni.id, cursoId]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function accion(texto: string, fn: () => Promise<unknown>) {
    setError(''); setAviso('');
    try { await fn(); setAviso(texto); await cargar(); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo completar.'); }
  }

  async function exportarFicha(f: EstudianteFila) {
    setError(''); setAviso('');
    try {
      const ficha = await adminApi.exportarFicha(uni.id, f.membresia_id);
      const nombreArchivo = `ficha-${uni.sigla || 'universidad'}-${f.nombre}.json`.replace(/[^\w.\-áéíóúñÁÉÍÓÚÑ]+/g, '_');
      descargar(nombreArchivo, JSON.stringify(ficha, null, 2), 'application/json');
      setAviso('Ficha descargada. Contiene datos personales: guárdala con cuidado.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo exportar la ficha.'); }
  }

  async function revocar(f: EstudianteFila) {
    if (await confirmar({ titulo: 'Revocar código', texto: `¿Revocar el código de ${f.nombre}? No podrá entrar hasta que le generes uno nuevo.`, boton: 'Revocar', peligro: true })) {
      await accion('Código revocado.', () => adminApi.revocar(uni.id, f.membresia_id));
    }
  }

  async function quitarDeLaUnidad(f: EstudianteFila) {
    if (!cursoId) return;
    const ok = await confirmar({
      titulo: 'Quitar de esta unidad curricular',
      texto: `¿Quitar a ${f.nombre} de ${cursoCodigo ?? 'esta unidad curricular'}? Ya no aparecerá aquí ni verá sus evaluaciones y clases. No se borra nada: sus notas, entregas y su código se conservan, sigue en sus otras unidades curriculares y puedes volver a matricularlo cuando quieras.`,
      boton: 'Quitar de la unidad',
      peligro: true,
    });
    if (ok) await accion('Estudiante quitado de la unidad curricular.', () => adminApi.retirarDeCurso(uni.id, cursoId, f.membresia_id));
  }

  async function regenerar(f: EstudianteFila) {
    if (!(await confirmar({ titulo: 'Generar código nuevo', texto: `¿Generar un código nuevo para ${f.nombre}? El anterior dejará de funcionar y se cerrará su sesión.`, boton: 'Generar código' }))) return;
    setError(''); setAviso('');
    try {
      const codigo = await adminApi.regenerar(uni.id, f.membresia_id, undefined, claveCedula);
      setRecien([{ nombre: f.nombre, cedula: f.cedula, codigo }]);
      await cargar();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo generar.'); }
  }

  async function guardarNombre(ev: FormEvent) {
    ev.preventDefault();
    if (!editando) return;
    setError(''); setAviso('');
    setGuardandoNombre(true);
    try {
      const nombre = await adminApi.renombrar(uni.id, editando.id, editando.nombre);
      setEditando(null);
      setAviso(`Nombre actualizado: ${nombre}.`);
      await cargar();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cambiar el nombre.'); }
    setGuardandoNombre(false);
  }

  function descargarCodigos() {
    const csv = generarCsv(['nombre', 'cedula', 'codigo'], recien.map((r) => [r.nombre, r.cedula, r.codigo]));
    descargar(`codigos-${uni.sigla}${cursoCodigo ? '-' + cursoCodigo : ''}.csv`, csv);
  }

  const visibles = (filas ?? []).filter((f) => `${f.nombre} ${f.cedula}`.toLowerCase().includes(busca.toLowerCase()));

  return (
    <>
      {dialogo}
      <Mensaje tipo="error" texto={error} />
      <Mensaje tipo="ok" texto={aviso} />

      <AyudaBreve titulo="¿Cómo entran los estudiantes?">
        <p>Entran con su cédula y una clave. Al crearlos se genera un código que se muestra una sola vez; también puedes usar como clave temporal los últimos 4 dígitos de la cédula, y en su primer ingreso se les pide crear una propia.</p>
        <p>Si alguien olvida su clave, usa «Regenerar» en su fila. «Quitar» de una unidad curricular no borra sus notas; borrar de toda la universidad sí es definitivo y pide confirmación escrita.</p>
        <p>Con «Exportar ficha» en el menú ⋯ descargas lo que se guarda de esa persona.</p>
      </AyudaBreve>

      {recien.length > 0 && (
        <section className="aviso-codigos" aria-labelledby="rc">
          <h2 id="rc">Códigos nuevos — guárdalos ahora</h2>
          <p>Por seguridad no se vuelven a mostrar. Si se pierde uno, se genera otro.</p>
          <ul>{recien.map((r, i) => <li key={i}><strong>{r.nombre}</strong> <span className="suave">{r.cedula}</span> <code>{r.codigo}</code></li>)}</ul>
          <button onClick={descargarCodigos}>Descargar lista (CSV)</button>{' '}
          <button onClick={() => setRecien([])}>Ya los guardé</button>
        </section>
      )}

      <div className="opcion-clave">
        <label className="casilla">
          <input type="checkbox" checked={claveCedula} onChange={(e) => setClaveCedula(e.target.checked)} />
          <span>Clave temporal: últimos 4 dígitos de la cédula</span>
        </label>
        {claveCedula && (
          <details className="nota-plegable">
            <summary>Qué implica</summary>
            <p className="suave">Es una clave débil: cualquiera que conozca la cédula la adivina. Tras 5 intentos fallidos la cuenta se bloquea 15 minutos. Si dos universidades tienen la misma cédula con la misma clave, la segunda se rechaza.</p>
          </details>
        )}
      </div>

      <div className="herramientas">
        <input type="search" aria-label="Buscar estudiante" placeholder="Buscar por nombre o cédula" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>

      {!filas ? <Cargando /> : visibles.length === 0 ? (
        <p className="vacio">{filas.length === 0 ? 'Aún no hay estudiantes.' : 'Nada coincide con la búsqueda.'}</p>
      ) : (
        <div className="tabla-envoltura">
          <table className="tabla-estu"><caption className="solo-lectores">Estudiantes y estado de su código</caption>
            <thead><tr><th scope="col">Nombre</th><th scope="col">Cédula</th>{!cursoId && <th scope="col">Unidades curriculares</th>}<th scope="col">Estado</th><th scope="col">Último ingreso</th><th scope="col">Acciones</th></tr></thead>
            <tbody>
              {visibles.map((f) => {
                const bloqueado = f.bloqueado_hasta && new Date(f.bloqueado_hasta) > new Date();
                return (
                  <tr key={f.membresia_id}>
                    <td>
                      {editando?.id === f.membresia_id ? (
                        <form className="edicion-nombre" onSubmit={(ev) => void guardarNombre(ev)}>
                          <label className="solo-lectores" htmlFor={`nom-${f.membresia_id}`}>Nombre de {f.nombre}</label>
                          <input id={`nom-${f.membresia_id}`} value={editando.nombre} onChange={(e) => setEditando({ id: f.membresia_id, nombre: e.target.value })} required minLength={2} maxLength={160} autoFocus />
                          <button className="primario" disabled={guardandoNombre}>Guardar</button>
                          <button type="button" onClick={() => setEditando(null)}>Cancelar</button>
                        </form>
                      ) : f.nombre}
                    </td>
                    <td data-label="Cédula">{f.cedula}</td>
                    {!cursoId && <td>{f.cursos.map((c) => c.codigo).join(', ') || '—'}</td>}
                    <td>
                      {bloqueado ? <span className="etiqueta alerta">Bloqueado hasta {formatoFecha(f.bloqueado_hasta)}</span>
                        : f.codigo_estado === 'activo' ? <span className="etiqueta ok">Código activo</span>
                        : <span className="etiqueta">Sin código activo</span>}
                    </td>
                    <td>{formatoFecha(f.ultimo_uso)}</td>
                    <td>
                     <div className="acciones">
                      <button onClick={() => void regenerar(f)}>{f.codigo_estado === 'activo' ? 'Regenerar' : 'Generar'}</button>
                      {bloqueado && <button onClick={() => void accion('Estudiante desbloqueado.', () => adminApi.desbloquear(uni.id, f.membresia_id))}>Desbloquear</button>}
                      <MenuMas etiqueta={`Más acciones para ${f.nombre}`} items={[
                        { texto: 'Editar nombre', alElegir: () => { setError(''); setAviso(''); setEditando({ id: f.membresia_id, nombre: f.nombre }); } },
                        { texto: 'Exportar ficha (JSON)', alElegir: () => void exportarFicha(f) },
        ...(f.codigo_estado === 'activo' ? [{ texto: 'Revocar código', alElegir: () => void revocar(f) }] : []),
                        // Dentro de una unidad curricular solo se puede QUITAR de ella; el borrado total vive en la lista general de estudiantes.
                        ...(cursoId
                          ? [{ texto: 'Quitar de esta unidad curricular', peligro: true, alElegir: () => void quitarDeLaUnidad(f) }]
                          : [{ texto: 'Borrar de toda la universidad', peligro: true, alElegir: () => setSenales((p) => ({ ...p, [f.membresia_id]: (p[f.membresia_id] ?? 0) + 1 })) }]),
                      ]} />
                      <BorradoTotal boton="Borrar" que={`al estudiante ${f.nombre} de toda la universidad`} palabra={f.nombre} senal={senales[f.membresia_id] ?? 0}
                        llamar={(c, forz) => adminApi.borrarTotal(uni.id, f.membresia_id, c, forz)}
                        alTerminar={() => { setAviso('Estudiante borrado definitivamente.'); void cargar(); }} />
                     </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {cursoId ? (
        <>
          <AltaManual uni={uni} cursoId={cursoId} claveCedula={claveCedula} onCreado={(r) => { setRecien((p) => [...p, ...r]); void cargar(); }} />
          <CargaCsv uni={uni} cursoId={cursoId} claveCedula={claveCedula} onCreados={(r) => { setRecien((p) => [...p, ...r]); void cargar(); }} />
        </>
      ) : (
        <p className="suave">Para agregar estudiantes, abre una unidad curricular desde la sección Unidades curriculares.</p>
      )}
    </>
  );
}

// ------------------------------------------------------------- alta manual

function AltaManual({ uni, cursoId, claveCedula, onCreado }: { uni: Universidad; cursoId: string; claveCedula: boolean; onCreado: (r: { nombre: string; cedula: string; codigo: string }[]) => void }) {
  const [f, setF] = useState({ nombre: '', cedula: '', codigo: '' });
  const [error, setError] = useState('');
  const [nota, setNota] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(''); setNota(''); setEnviando(true);
    try {
      const r = await adminApi.crear(uni.id, cursoId, { nombre: f.nombre, cedula: f.cedula, codigo: f.codigo || undefined }, claveCedula);
      if (r.estado === 'error') setError(r.mensaje ?? 'No se pudo crear.');
      else {
        if (r.estado === 'creado' && r.codigo) onCreado([{ nombre: r.nombre ?? f.nombre, cedula: r.cedula ?? '', codigo: r.codigo }]);
        else setNota(r.mensaje ?? 'Matriculado.');
        setF({ nombre: '', cedula: '', codigo: '' });
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo crear.'); }
    setEnviando(false);
  }

  return (
    <details>
      <summary>Agregar un estudiante</summary>
      <form onSubmit={enviar} className="formulario fila">
        <div><label htmlFor="an">Nombre completo</label><input id="an" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} required /></div>
        <div><label htmlFor="ac">Cédula</label><input id="ac" value={f.cedula} onChange={(e) => setF({ ...f, cedula: e.target.value })} required placeholder="V-12345678" /></div>
        {!claveCedula && <div><label htmlFor="ak">Código (opcional)</label><input id="ak" value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} placeholder="Se genera solo" autoComplete="off" /></div>}
        <button className="primario" disabled={enviando}>Agregar</button>
      </form>
      <Mensaje tipo="error" texto={error} />
      <Mensaje tipo="ok" texto={nota} />
    </details>
  );
}

// ----------------------------------------------------------------- carga CSV

function CargaCsv({ uni, cursoId, claveCedula, onCreados }: { uni: Universidad; cursoId: string; claveCedula: boolean; onCreados: (r: { nombre: string; cedula: string; codigo: string }[]) => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [filas, setFilas] = useState<FilaCsv[]>([]);
  const [previa, setPrevia] = useState<ResultadoFila[] | null>(null);
  const [error, setError] = useState('');
  const [progreso, setProgreso] = useState('');
  const [ocupado, setOcupado] = useState(false);

  /** Envía por tandas (el hash de cada código es costoso) y junta los resultados. */
  async function porTandas(filas: FilaCsv[], confirmar: boolean): Promise<ResultadoFila[]> {
    const todos: ResultadoFila[] = [];
    for (let i = 0; i < filas.length; i += TANDA) {
      setProgreso(`${confirmar ? 'Creando' : 'Revisando'} ${Math.min(i + TANDA, filas.length)} de ${filas.length}…`);
      const lote = filas.slice(i, i + TANDA).map((f) => ({ nombre: f.nombre, cedula: f.cedula, codigo: f.codigo || undefined }));
      const r = await adminApi.importar(uni.id, cursoId, lote, confirmar, claveCedula);
      todos.push(...r.map((x) => ({ ...x, fila: x.fila + i })));
    }
    return todos;
  }

  async function elegir(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    setError(''); setPrevia(null);
    if (!archivo) return;
    if (archivo.size > 1_000_000) { setError('El archivo es demasiado grande (máximo 1 MB).'); return; }
    const { filas: leidas, error: err } = parsearCsv(decodificarCsv(await archivo.arrayBuffer()));
    if (err) { setError(err); setFilas([]); return; }
    if (leidas.length > 500) { setError('Máximo 500 filas por archivo.'); return; }
    setFilas(leidas);
    setOcupado(true);
    try { setPrevia(await porTandas(leidas, false)); }
    catch (er) { setError(er instanceof Error ? er.message : 'No se pudo revisar el archivo.'); }
    setProgreso(''); setOcupado(false);
  }

  async function confirmar() {
    setOcupado(true); setError('');
    try {
      const r = await porTandas(filas, true);
      const nuevos = r.filter((x) => x.estado === 'creado' && x.codigo).map((x) => ({ nombre: x.nombre ?? '', cedula: x.cedula ?? '', codigo: x.codigo! }));
      onCreados(nuevos);
      setPrevia(null); setFilas([]);
      if (entrada.current) entrada.current.value = '';
    } catch (er) { setError(er instanceof Error ? er.message : 'Falló la carga. Revisa la lista antes de repetir.'); }
    setProgreso(''); setOcupado(false);
  }

  const errores = previa?.filter((r) => r.estado === 'error') ?? [];
  const validas = (previa?.length ?? 0) - errores.length;

  return (
    <details>
      <summary>Cargar estudiantes desde CSV</summary>
      <p className="suave">Columnas: <code>nombre</code>, <code>cedula</code> y, si quieres, <code>codigo</code>. Si no pones código, se genera uno.</p>
      <input ref={entrada} type="file" accept=".csv,text/csv" onChange={(e) => void elegir(e)} aria-label="Archivo CSV" disabled={ocupado} />
      <Mensaje tipo="error" texto={error} />
      <p role="status">{progreso}</p>

      {previa && (
        <>
          <p><strong>{validas}</strong> filas válidas, <strong>{errores.length}</strong> con error. Nada se crea hasta que confirmes.</p>
          <div className="tabla-envoltura">
            <table>
              <thead><tr><th scope="col">#</th><th scope="col">Nombre</th><th scope="col">Cédula</th><th scope="col">Resultado</th></tr></thead>
              <tbody>
                {previa.map((r) => (
                  <tr key={r.fila} className={r.estado === 'error' ? 'fila-error' : undefined}>
                    <td>{r.fila + 2}</td><td>{r.nombre ?? '—'}</td><td>{r.cedula ?? '—'}</td>
                    <td>{r.estado === 'error' ? r.mensaje : r.estado === 'existente' ? r.mensaje : 'Se creará'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>Las filas con error se omiten. El número es la línea del archivo.</p>
          <button className="primario" onClick={() => void confirmar()} disabled={ocupado || validas === 0}>Confirmar y crear {validas}</button>{' '}
          <button onClick={() => { setPrevia(null); setFilas([]); if (entrada.current) entrada.current.value = ''; }} disabled={ocupado}>Cancelar</button>
        </>
      )}
    </details>
  );
}
