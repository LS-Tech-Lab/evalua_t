import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorApi, talleresApi } from '../../lib/api';
import type { TallerEstudiante } from '../../lib/tipos';
import { fecha } from '../../lib/util';
import Cargando from '../../components/Cargando';

const mb = (b: number) => `${(b / 1048576).toFixed(b < 1048576 ? 2 : 1)} MB`;

export default function TallerEntrega() {
  const { evaluacionId } = useParams<{ evaluacionId: string }>();
  const navegar = useNavigate();
  const [t, setT] = useState<TallerEstudiante | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [subiendo, setSubiendo] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  const alFallar = useCallback((e: unknown) => {
    if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true });
    else setError(e instanceof Error ? e.message : 'No se pudo completar la acción.');
  }, [navegar]);

  const cargar = useCallback(async () => {
    try {
      const lista = await talleresApi.listar();
      setT(lista.find((x) => x.evaluacion_id === evaluacionId) ?? null);
    } catch (e) { alFallar(e); }
  }, [evaluacionId, alFallar]);
  useEffect(() => { void cargar(); }, [cargar]);

  if (t === undefined) return error ? <main className="tarjeta-centrada"><p className="error" role="alert">{error}</p></main> : <Cargando pantalla />;
  if (t === null) return <main className="pagina-estrecha"><h1>Taller no disponible</h1><p>No existe o no es de tus cursos.</p><Link to="/mis-evaluaciones">Volver</Link></main>;

  const abierto = t.ventana === 'abierta' && !t.calificada;
  const lleno = t.archivos.length >= t.max_archivos;

  async function elegir(archivos: FileList | null) {
    const f = archivos?.[0];
    if (entrada.current) entrada.current.value = '';
    if (!f || !t) return;
    setError(''); setAviso('');
    if (f.size > t.tam_max_mb * 1048576) { setError(`El archivo pesa ${mb(f.size)} y el máximo es ${t.tam_max_mb} MB.`); return; }
    setSubiendo(true);
    try { await talleresApi.subirArchivo(t.evaluacion_id, f); setAviso('Archivo entregado.'); }
    catch (e) { alFallar(e); }
    setSubiendo(false);
    await cargar();
  }

  async function quitar(id: string, nombre: string) {
    if (!confirm(`¿Quitar "${nombre}" de tu entrega?`)) return;
    setError(''); setAviso('');
    try { await talleresApi.quitarArchivo(id); setAviso('Archivo quitado.'); } catch (e) { alFallar(e); }
    await cargar();
  }

  return (
    <main className="pagina-estrecha">
      <Link className="boton chico fantasma" to="/mis-evaluaciones">Mis evaluaciones</Link>
      <h1>{t.titulo}</h1>
      <p className="suave">{t.curso_codigo} · {t.curso_nombre} · {t.ventana === 'proxima' ? `Abre el ${fecha(t.abre_en)}` : `Cierra el ${fecha(t.cierra_en)}`}</p>
      {t.instrucciones && <p className="instrucciones" style={{ whiteSpace: 'pre-wrap' }}>{t.instrucciones}</p>}
      <p className="suave">Hasta {t.max_archivos} archivo(s) de máximo {t.tam_max_mb} MB cada uno. Tipos: PDF, Word, Excel, PowerPoint, OpenDocument, TXT, CSV, PNG, JPG, ZIP.</p>

      <p className="error" role="alert">{error}</p>
      <p className="ok" role="status">{aviso}</p>

      <section className="panel" aria-labelledby="mis-arch">
        <h2 id="mis-arch">Tu entrega ({t.archivos.length}/{t.max_archivos})</h2>
        {t.archivos.length === 0 ? <p className="vacio">Todavía no has entregado nada.</p> : (
          <ul className="lista-tarjetas">
            {t.archivos.map((a) => (
              <li key={a.id}>
                <strong>{a.nombre}</strong>
                <span className="suave">{mb(a.tam_bytes)} · subido el {fecha(a.subido_en)}</span>
                {abierto && <button onClick={() => void quitar(a.id, a.nombre)} disabled={subiendo}>Quitar</button>}
              </li>
            ))}
          </ul>
        )}
        {t.calificada && <p className="suave">Tu entrega ya fue calificada y no se puede cambiar.</p>}
        {t.ventana === 'proxima' && <p className="suave">Todavía no está abierto.</p>}
        {t.ventana === 'cerrada' && !t.calificada && <p className="suave">El plazo terminó.</p>}
        {abierto && (
          lleno ? <p className="suave">Llegaste al máximo. Quita un archivo si quieres cambiarlo.</p> : (
            <>
              <label htmlFor="arch" className="boton primario" style={{ display: 'inline-block' }}>{subiendo ? 'Subiendo…' : 'Elegir archivo'}</label>
              <input id="arch" ref={entrada} type="file" hidden disabled={subiendo} onChange={(e) => void elegir(e.target.files)} />
            </>
          )
        )}
      </section>
    </main>
  );
}
