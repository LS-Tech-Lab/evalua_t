import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorApi, talleresApi } from '../../lib/api';
import type { RubricaEstudiante, TallerEstudiante } from '../../lib/tipos';
import RubricaVista from '../../components/RubricaVista';
import { fecha, plural } from '../../lib/util';
import { duracion, faltan } from '../../lib/tiempo';
import Cargando from '../../components/Cargando';
import CabeceraEst from '../../components/CabeceraEst';
import { IconoArchivo, IconoCalendario, IconoReloj, IconoSubir } from '../../components/Iconos';
import { Mensaje } from '../../components/Avisos';
import { useConfirmar } from '../../components/Confirmar';

const mb = (b: number) => `${(b / 1048576).toFixed(b < 1048576 ? 2 : 1)} MB`;

export default function TallerEntrega() {
  const { confirmar, dialogo } = useConfirmar();
  const { evaluacionId } = useParams<{ evaluacionId: string }>();
  const navegar = useNavigate();
  const [t, setT] = useState<TallerEstudiante | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [subiendo, setSubiendo] = useState(false);
  const [rubrica, setRubrica] = useState<RubricaEstudiante | null>(null);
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
  // La rúbrica es un extra: si falla, el taller se entrega igual.
  useEffect(() => {
    if (evaluacionId) talleresApi.rubrica(evaluacionId).then(setRubrica).catch(() => setRubrica(null));
  }, [evaluacionId]);

  if (t === undefined) return error ? <main className="tarjeta-centrada"><p className="error" role="alert">{error}</p></main> : <Cargando pantalla />;
  if (t === null) return (
    <main className="est est-pagina">
      <CabeceraEst titulo="Taller no disponible" />
      <div className="est-cuerpo-uno"><div className="est-vacio"><strong>No existe o no es de tus unidades curriculares</strong><p>Vuelve a tu lista para ver los talleres que tienes.</p><Link className="boton primario" to="/mis-evaluaciones">Ir a mis evaluaciones</Link></div></div>
    </main>
  );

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
    if (!(await confirmar({ titulo: 'Quitar archivo', texto: `¿Quitar "${nombre}" de tu entrega?`, boton: 'Quitar', peligro: true }))) return;
    setError(''); setAviso('');
    try { await talleresApi.quitarArchivo(id); setAviso('Archivo quitado.'); } catch (e) { alFallar(e); }
    await cargar();
  }

  const resto = faltan(t.cierra_en, t.ahora);
  const etiqueta = t.calificada ? 'Calificado' : t.ventana === 'proxima' ? 'Próximo' : t.archivos.length > 0 ? 'Entregado' : t.ventana === 'cerrada' ? 'No entregado' : 'Pendiente';
  const estado = t.calificada ? 'enviada' : t.ventana === 'proxima' ? 'proxima' : t.ventana === 'cerrada' ? 'cerrada' : 'abierta';

  return (
    <main className="est est-pagina">
      {dialogo}
      <CabeceraEst titulo={t.titulo}>
        <p>{t.curso_codigo} · {t.curso_nombre}</p>
      </CabeceraEst>

      <div className="est-cuerpo-uno">
        <section className="est-panel est-ficha" aria-label="Datos del taller">
          <div className="est-card-cab">
            <span className="est-pildora" data-estado={estado}>{etiqueta}</span>
            {abierto && <span className={`est-cuenta${resto < 2 * 3600e3 ? ' urgente' : ''}`}><IconoReloj /> Cierra en {duracion(resto)}</span>}
          </div>
          <div className="est-datos">
            <span><IconoCalendario /> {t.ventana === 'proxima' ? `Abre el ${fecha(t.abre_en)}` : `${t.ventana === 'cerrada' ? 'Cerró' : 'Cierra'} el ${fecha(t.cierra_en)}`}</span>
            <span><IconoArchivo /> Hasta {plural(t.max_archivos, 'archivo', 'archivos')}, de máximo {t.tam_max_mb} MB cada uno</span>
          </div>
          {t.instrucciones && <p className="instrucciones" style={{ whiteSpace: 'pre-wrap' }}>{t.instrucciones}</p>}
          {rubrica && (
            <details className="nota-plegable" open>
              <summary>Rúbrica: así se calificará</summary>
              <RubricaVista criterios={rubrica.criterios} puntajes={rubrica.puntajes} />
            </details>
          )}
          <details className="nota-plegable">
            <summary>Tipos de archivo permitidos</summary>
            <p>PDF, Word, Excel, PowerPoint, OpenDocument, TXT, CSV, PNG, JPG, ZIP, bases de datos (.db, .sqlite, .sqlite3, .db3) y .sql.</p>
          </details>
        </section>

        <Mensaje tipo="error" texto={error} />
        <Mensaje tipo="ok" texto={aviso} />
        <section aria-labelledby="mis-arch">
          <h2 id="mis-arch" className="est-h2">Tu entrega <span className="etiqueta">{t.archivos.length} de {t.max_archivos}</span></h2>
          {t.archivos.length === 0 ? (
            <div className="est-vacio">
              <span className="est-vacio-icono" aria-hidden="true"><IconoSubir /></span>
              <strong>Todavía no has entregado nada</strong>
              {abierto && <p>Elige el archivo de tu taller para entregarlo. Podrás cambiarlo mientras el taller esté abierto.</p>}
            </div>
          ) : (
            <ul className="est-archivos">
              {t.archivos.map((a) => (
                <li key={a.id}>
                  <span className="est-aviso-icono" aria-hidden="true"><IconoArchivo /></span>
                  <div>
                    <strong>{a.nombre}</strong>
                    <span className="suave">{mb(a.tam_bytes)} · subido el {fecha(a.subido_en)}</span>
                  </div>
                  {abierto && <button className="chico" onClick={() => void quitar(a.id, a.nombre)} disabled={subiendo}>Quitar</button>}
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
                <label htmlFor="arch" className="boton primario est-subir"><IconoSubir /> {subiendo ? 'Subiendo…' : 'Elegir archivo'}</label>
                <input id="arch" ref={entrada} type="file" hidden disabled={subiendo} onChange={(e) => void elegir(e.target.files)} />
              </>
            )
          )}
        </section>
      </div>
    </main>
  );
}
