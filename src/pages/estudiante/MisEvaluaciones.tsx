import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ErrorApi, estudianteApi, examenApi, talleresApi, type PerfilEstudiante } from '../../lib/api';
import type { Aviso, EvaluacionEstudiante, ResultadoEstudiante, RubricaEstudiante, TallerEstudiante } from '../../lib/tipos';
import RubricaVista from '../../components/RubricaVista';
import BotonTema from '../../components/BotonTema';
import { fecha, numero, plural } from '../../lib/util';
import { duracion, faltan, iniciales, nombrePropio, saludo } from '../../lib/tiempo';
import Cargando from '../../components/Cargando';
import Logo from '../../components/Logo';
import LogoUniversidad, { marcaDeAgua } from '../../components/LogoUniversidad';
import { IconoCalendario, IconoCampana, IconoCursos, IconoEvaluaciones, IconoMarca, IconoReintento, IconoReloj, IconoSalir, IconoSiguiente, IconoSubir } from '../../components/Iconos';
import { Mensaje } from '../../components/Avisos';
import { useConfirmar } from '../../components/Confirmar';

export default function MisEvaluaciones() {
  const { confirmar, dialogo } = useConfirmar();
  const navegar = useNavigate();
  const { state } = useLocation() as { state: { aviso?: string } | null };
  const [perfil, setPerfil] = useState<PerfilEstudiante | null>(null);
  const [evals, setEvals] = useState<EvaluacionEstudiante[] | null>(null);
  const [talleres, setTalleres] = useState<TallerEstudiante[]>([]);
  const [notas, setNotas] = useState<ResultadoEstudiante[]>([]);
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [error, setError] = useState('');
  const [iniciando, setIniciando] = useState<string | null>(null);

  const alFallar = useCallback((e: unknown, porDefecto: string) => {
    if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true });
    else if (e instanceof ErrorApi && e.codigo === 'cambiar_clave') navegar('/cambiar-clave', { replace: true });
    else setError(e instanceof Error ? e.message : porDefecto);
  }, [navegar]);

  const cargar = useCallback(async () => {
    try {
      const [p, l, t, n, a] = await Promise.all([
        estudianteApi.perfil(), examenApi.listar(), talleresApi.listar(), talleresApi.resultados(), talleresApi.avisos(),
      ]);
      if ('debe_cambiar_clave' in p) { navegar('/cambiar-clave', { replace: true }); return; }
      setPerfil(p); setEvals(l); setTalleres(t); setNotas(n); setAvisos(a);
    } catch (e) { alFallar(e, 'No se pudo cargar tu información. Intenta de nuevo.'); }
  }, [alFallar]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function salir() {
    await estudianteApi.salir().catch(() => undefined);
    navegar('/', { replace: true });
  }

  async function marcarLeidos() {
    try { await talleresApi.marcarAvisos(); setAvisos((a) => a.map((x) => ({ ...x, leida: true }))); } catch (e) { alFallar(e, 'No se pudo marcar.'); }
  }

  async function comenzar(e: EvaluacionEstudiante) {
    setError('');
    if (!e.intento_en_curso && e.tiempo_limite_min &&
        !(await confirmar({ titulo: 'Antes de comenzar', texto: `Tendrás ${e.tiempo_limite_min} minutos desde que empieces y el tiempo no se detiene si sales. ¿Comenzar ahora?`, boton: 'Comenzar ahora' }))) return;
    setIniciando(e.evaluacion_id);
    try {
      const id = await examenApi.iniciar(e.evaluacion_id);
      navegar(`/rendir/${id}`);
    } catch (er) { alFallar(er, 'No se pudo iniciar.'); await cargar(); }
    setIniciando(null);
  }

  if (!perfil && error) return <main className="tarjeta-centrada"><Mensaje tipo="error" texto={error} /></main>;
  if (!perfil || !evals) return <Cargando pantalla />;

  const vigentes = evals.filter((e) => e.ventana !== 'cerrada' || e.intento_en_curso);
  const nAvisos = avisos.filter((a) => !a.leida).length;
  const talleresPorEntregar = talleres.filter((t) => t.ventana === 'abierta' && !t.calificada);
  const nTalleres = talleresPorEntregar.length;
  const cerradas = evals.filter((e) => e.ventana === 'cerrada' && !e.intento_en_curso);
  const porPresentar = vigentes.filter((e) => e.intento_en_curso || (e.ventana === 'abierta' && e.intentos_usados < e.intentos)).length;

  return (
    <main className="est">
      {dialogo}
      <header className="est-hero" style={marcaDeAgua(null, perfil.universidad)}>
        <div className="est-hero-fila">
          <div className="est-hero-marcas"><Logo solo sobreOscuro /><LogoUniversidad nombre={perfil.universidad} sobreOscuro /></div>
          <div className="est-hero-acciones">
            {nAvisos > 0 && (
              <a className="boton chico est-campana" href="#avi" aria-label={`${plural(nAvisos, 'aviso nuevo', 'avisos nuevos')}`}>
                <IconoCampana /><span className="est-campana-n">{nAvisos}</span>
              </a>
            )}
            <BotonTema />
            <button type="button" className="chico" onClick={() => void salir()}><IconoSalir /> Salir</button>
          </div>
        </div>
        <div className="est-hero-persona">
          <span className="est-avatar" aria-hidden="true">{iniciales(perfil.nombre)}</span>
          <div>
            <p className="est-saludo">{saludo(new Date().getHours())}</p>
            <h1 className="est-nombre">{nombrePropio(perfil.nombre)}</h1>
            <p className="est-uni">{perfil.universidad}</p>
          </div>
        </div>
      </header>

      <nav className="est-resumen" aria-label="Resumen">
        <a href="#pend" className={porPresentar === 0 ? 'est-cero' : undefined}>
          <IconoEvaluaciones /><strong>{porPresentar}</strong><span>{porPresentar === 1 ? 'evaluación por presentar' : 'evaluaciones por presentar'}</span>
        </a>
        <a href={talleres.length > 0 ? '#tal' : '#pend'} className={nTalleres === 0 ? 'est-cero' : undefined}>
          <IconoSubir /><strong>{nTalleres}</strong><span>{nTalleres === 1 ? 'taller por entregar' : 'talleres por entregar'}</span>
        </a>
        <a href={notas.length > 0 ? '#not' : '#pend'} className={notas.length === 0 ? 'est-cero' : undefined}>
          <IconoMarca /><strong>{notas.length}</strong><span>{notas.length === 1 ? 'nota publicada' : 'notas publicadas'}</span>
        </a>
      </nav>

      <Mensaje tipo="ok" texto={state?.aviso} />
      <Mensaje tipo="error" texto={error} />

      <div className="est-cuerpo">
        <div className="est-columna">
          <section aria-labelledby="pend">
            <h2 id="pend" className="est-h2">Mis evaluaciones</h2>
            {vigentes.length === 0 ? (
              <div className="est-vacio">
                <span className="est-vacio-icono" aria-hidden="true"><IconoEvaluaciones /></span>
                <strong>Todo al día</strong>
                <p>No tienes evaluaciones pendientes. Cuando tu profesor publique una, aparecerá aquí y te llegará un aviso.</p>
              </div>
            ) : (
              <ul className="est-lista">
                {vigentes.map((e) => <Tarjeta key={e.evaluacion_id} e={e} ocupado={iniciando === e.evaluacion_id} onComenzar={() => void comenzar(e)} />)}
              </ul>
            )}
          </section>

          {talleres.length > 0 && (
            <section aria-labelledby="tal">
              <h2 id="tal" className="est-h2">Talleres</h2>
              <ul className="est-lista">
                {talleres.map((t) => <TarjetaTaller key={t.evaluacion_id} t={t} />)}
              </ul>
            </section>
          )}

          {notas.length > 0 && (
            <section aria-labelledby="not">
              <h2 id="not" className="est-h2">Mis notas</h2>
              <ul className="est-notas">
                {notas.map((n) => <TarjetaNota key={n.evaluacion_id} n={n} />)}
              </ul>
            </section>
          )}
        </div>

        <aside className="est-columna est-lateral">
          {avisos.length > 0 && (
            <section aria-labelledby="avi">
              <h2 id="avi" className="est-h2">Avisos {nAvisos > 0 && <span className="etiqueta ok">{plural(nAvisos, 'nuevo', 'nuevos')}</span>}</h2>
              <div className="est-panel">
                <ul className="est-avisos">
                  {avisos.slice(0, 8).map((a) => (
                    <li key={a.id} className={a.leida ? undefined : 'sin-leer'}>
                      <span className="est-aviso-icono" aria-hidden="true"><IconoCampana /></span>
                      <div>
                        <strong>{a.titulo}</strong>
                        {a.cuerpo && <p>{a.cuerpo}</p>}
                        <span className="suave">{fecha(a.creada_en)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
                {nAvisos > 0 && <button type="button" className="chico fantasma" onClick={() => void marcarLeidos()}>Marcar como leídos</button>}
              </div>
            </section>
          )}

          <section aria-labelledby="cur">
            <h2 id="cur" className="est-h2">Mis unidades curriculares</h2>
            {perfil.cursos.length === 0 ? (
              <div className="est-vacio">
                <span className="est-vacio-icono" aria-hidden="true"><IconoCursos /></span>
                <strong>Aún no tienes unidades curriculares</strong>
                <p>Cuando tu profesor te inscriba en una unidad curricular, lo verás aquí.</p>
              </div>
            ) : (
              <ul className="est-cursos">
                {perfil.cursos.map((c) => (
                  <li key={c.id}>
                    <Link to={`/curso/${c.id}`} className="est-curso-enlace">
                      <span className="est-curso-codigo">{c.codigo}</span>
                      <strong>{c.nombre}</strong>
                      <span className="suave">Período {c.periodo}</span>
                      <span className="est-curso-ir">Ver clases <IconoSiguiente /></span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {cerradas.length > 0 && (
            <section aria-labelledby="cer">
              <h2 id="cer" className="est-h2">Cerradas</h2>
              <div className="est-panel">
                <ul className="est-filas">
                  {cerradas.map((e) => (
                    <li key={e.evaluacion_id}>
                      <div>
                        <strong>{e.titulo}</strong>
                        <span className="suave">{e.curso_codigo} · cerró el {fecha(e.cierra_en)}</span>
                      </div>
                      <span className={`etiqueta ${e.intentos_usados > 0 ? 'ok' : 'alerta'}`}>{e.intentos_usados > 0 ? 'Enviada' : 'No presentada'}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}

type Estado = 'curso' | 'abierta' | 'proxima' | 'enviada' | 'cerrada';

function Pildora({ estado, children }: { estado: Estado; children: string }) {
  return <span className="est-pildora" data-estado={estado}>{children}</span>;
}

function Tarjeta({ e, ocupado, onComenzar }: { e: EvaluacionEstudiante; ocupado: boolean; onComenzar: () => void }) {
  const quedan = e.intentos - e.intentos_usados;
  const estado: Estado = e.intento_en_curso ? 'curso' : e.ventana === 'proxima' ? 'proxima' : quedan > 0 ? 'abierta' : 'enviada';
  const resto = faltan(e.cierra_en, e.ahora);
  const urgente = estado === 'abierta' && resto < 2 * 3600e3;
  const etiqueta = { curso: 'En curso', abierta: 'Abierta', proxima: 'Próxima', enviada: 'Enviada', cerrada: 'Cerrada' }[estado];
  const cuenta =
    estado === 'curso' && e.intento_vence ? `Te quedan ${duracion(faltan(e.intento_vence, e.ahora))}`
    : estado === 'proxima' ? `Abre en ${duracion(faltan(e.abre_en, e.ahora))}`
    : estado === 'abierta' ? `Cierra en ${duracion(resto)}`
    : estado === 'curso' ? `Cierra en ${duracion(resto)}`
    : '';
  return (
    <li className="est-card" data-estado={estado}>
      <div className="est-card-cab">
        <Pildora estado={estado}>{etiqueta}</Pildora>
        {cuenta && <span className={`est-cuenta${urgente || estado === 'curso' ? ' urgente' : ''}`}><IconoReloj /> {cuenta}</span>}
      </div>
      <h3 className="est-titulo">{e.titulo}</h3>
      <p className="est-curso">{e.curso_codigo} · {e.curso_nombre}</p>
      <div className="est-datos">
        <span><IconoCalendario /> {e.ventana === 'proxima' ? `Abre el ${fecha(e.abre_en)}` : `Cierra el ${fecha(e.cierra_en)}`}</span>
        <span><IconoReloj /> {e.tiempo_limite_min ? `${e.tiempo_limite_min} min desde que empieces` : 'Sin límite de tiempo'}</span>
        {e.intentos > 1 && <span><IconoReintento /> Intentos: {e.intentos_usados} de {e.intentos}</span>}
      </div>
      {e.intento_en_curso ? (
        <button className="primario" onClick={onComenzar} disabled={ocupado}>Continuar</button>
      ) : e.ventana === 'proxima' ? (
        <button disabled>Aún no abre</button>
      ) : quedan > 0 ? (
        <button className="primario" onClick={onComenzar} disabled={ocupado}>{ocupado ? 'Abriendo…' : 'Comenzar'}</button>
      ) : (
        <p className="est-hecho"><IconoMarca /> Ya enviaste esta evaluación</p>
      )}
    </li>
  );
}

function TarjetaTaller({ t }: { t: TallerEstudiante }) {
  const entregado = t.archivos.length > 0;
  const estado: Estado = t.calificada ? 'enviada' : t.ventana === 'proxima' ? 'proxima' : t.ventana === 'cerrada' ? 'cerrada' : 'abierta';
  const etiqueta = t.calificada ? 'Calificado' : t.ventana === 'proxima' ? 'Próximo' : entregado ? 'Entregado' : t.ventana === 'cerrada' ? 'No entregado' : 'Pendiente';
  const resto = faltan(t.cierra_en, t.ahora);
  const abierto = t.ventana === 'abierta' && !t.calificada;
  return (
    <li className="est-card" data-estado={estado}>
      <div className="est-card-cab">
        <Pildora estado={estado}>{etiqueta}</Pildora>
        {abierto && <span className={`est-cuenta${resto < 2 * 3600e3 ? ' urgente' : ''}`}><IconoReloj /> Cierra en {duracion(resto)}</span>}
      </div>
      <h3 className="est-titulo">{t.titulo}</h3>
      <p className="est-curso">{t.curso_codigo} · {t.curso_nombre}</p>
      <div className="est-datos">
        <span><IconoCalendario /> {t.ventana === 'proxima' ? `Abre el ${fecha(t.abre_en)}` : `${t.ventana === 'cerrada' ? 'Cerró' : 'Cierra'} el ${fecha(t.cierra_en)}`}</span>
        {entregado && <span><IconoSubir /> {plural(t.archivos.length, 'archivo entregado', 'archivos entregados')}</span>}
      </div>
      <Link className={`boton ${abierto ? 'primario' : ''}`} to={`/taller/${t.evaluacion_id}`}>{abierto ? (entregado ? 'Cambiar entrega' : 'Entregar') : 'Ver'}</Link>
    </li>
  );
}

function TarjetaNota({ n }: { n: ResultadoEstudiante }) {
  const [rub, setRub] = useState<RubricaEstudiante | null>(null);
  const [verRub, setVerRub] = useState(false);
  const [errRub, setErrRub] = useState('');
  async function alternarRubrica() {
    if (verRub) { setVerRub(false); return; }
    setErrRub('');
    try { setRub(await talleresApi.rubrica(n.evaluacion_id)); setVerRub(true); }
    catch { setErrRub('No se pudo cargar la rúbrica.'); }
  }
  const hay = n.presentado && n.nota != null;
  const pct = hay && n.nota_maxima > 0 ? Math.max(0, Math.min(100, (Number(n.nota) / Number(n.nota_maxima)) * 100)) : 0;
  return (
    <li className="est-nota">
      <div className="est-nota-cab">
        <strong>{n.titulo}</strong>
        <span className="suave">{n.curso_codigo} · {n.tipo === 'taller' ? 'Taller' : 'Examen'}</span>
      </div>
      {hay ? (
        <>
          <span className="nota-grande">{numero(n.nota)} <small>de {numero(n.nota_maxima)}</small></span>
          <progress className="est-barra" value={pct} max={100} aria-label={`${numero(n.nota)} de ${numero(n.nota_maxima)}`} />
        </>
      ) : <span className="etiqueta alerta">{n.presentado ? 'Sin calificar' : 'No presentado'}</span>}
      {n.comentario && <p className="est-comentario">{n.comentario}</p>}
      {n.tipo === 'taller' && hay && (
        <>
          <button className="boton chico" onClick={() => void alternarRubrica()} aria-expanded={verRub}>{verRub ? 'Ocultar detalle' : 'Ver detalle de la nota'}</button>
          <Mensaje tipo="error" texto={errRub} />
          {verRub && (rub ? <RubricaVista criterios={rub.criterios} puntajes={rub.puntajes} /> : <p className="suave">Este taller se calificó con una sola nota.</p>)}
        </>
      )}
      {n.mostrar_detalle && n.presentado && <Link className="boton chico" to={`/resultado/${n.evaluacion_id}`}>Ver mis respuestas</Link>}
    </li>
  );
}
