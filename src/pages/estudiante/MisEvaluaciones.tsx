import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ErrorApi, estudianteApi, examenApi, talleresApi, type PerfilEstudiante } from '../../lib/api';
import type { Aviso, EvaluacionEstudiante, ResultadoEstudiante, TallerEstudiante } from '../../lib/tipos';
import BotonTema from '../../components/BotonTema';
import { numero } from '../../lib/util';
import { fecha } from '../../lib/util';
import Cargando from '../../components/Cargando';

export default function MisEvaluaciones() {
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
        !confirm(`Tendrás ${e.tiempo_limite_min} minutos desde que empieces y el tiempo no se detiene si sales. ¿Comenzar ahora?`)) return;
    setIniciando(e.evaluacion_id);
    try {
      const id = await examenApi.iniciar(e.evaluacion_id);
      navegar(`/rendir/${id}`);
    } catch (er) { alFallar(er, 'No se pudo iniciar.'); await cargar(); }
    setIniciando(null);
  }

  if (!perfil && error) return <main className="tarjeta-centrada">{error && <p className="error" role="alert">{error}</p>}</main>;
  if (!perfil || !evals) return <Cargando pantalla />;

  const vigentes = evals.filter((e) => e.ventana !== 'cerrada' || e.intento_en_curso);
  const nAvisos = avisos.filter((a) => !a.leida).length;
  const nTalleres = talleres.filter((t) => t.ventana === 'abierta' && !t.calificada).length;
  const cerradas = evals.filter((e) => e.ventana === 'cerrada' && !e.intento_en_curso);

  return (
    <main className="pagina-estrecha">
      <header className="barra-simple">
        <div>
          <h1 className="titulo-barra">{perfil.nombre}</h1>
          <div className="suave">{perfil.universidad}</div>
        </div>
        <div className="acciones">
          <BotonTema />
          <button onClick={() => void salir()}>Salir</button>
        </div>
      </header>

      {(nAvisos > 0 || nTalleres > 0 || notas.length > 0) && (
        <nav className="resumen-chips" aria-label="Ir a">
          {nAvisos > 0 && <a href="#avi"><strong>{nAvisos}</strong> {nAvisos === 1 ? 'aviso nuevo' : 'avisos nuevos'}</a>}
          {nTalleres > 0 && <a href="#tal"><strong>{nTalleres}</strong> {nTalleres === 1 ? 'taller por entregar' : 'talleres por entregar'}</a>}
          {notas.length > 0 && <a href="#not"><strong>{notas.length}</strong> {notas.length === 1 ? 'nota publicada' : 'notas publicadas'}</a>}
        </nav>
      )}

      {state?.aviso && <p className="ok" role="status">{state.aviso}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <section aria-labelledby="pend">
        <h2 id="pend">Mis evaluaciones</h2>
        {vigentes.length === 0 ? <p className="vacio">Por ahora no tienes evaluaciones pendientes.</p> : (
          <ul className="lista-tarjetas">
            {vigentes.map((e) => <Tarjeta key={e.evaluacion_id} e={e} ocupado={iniciando === e.evaluacion_id} onComenzar={() => void comenzar(e)} />)}
          </ul>
        )}
      </section>

      {avisos.length > 0 && (
        <section aria-labelledby="avi">
          <h2 id="avi">Avisos {avisos.some((a) => !a.leida) && <span className="etiqueta ok">{nAvisos} {nAvisos === 1 ? 'nuevo' : 'nuevos'}</span>}</h2>
          <ul className="lista-tarjetas">
            {avisos.slice(0, 8).map((a) => (
              <li key={a.id} className={a.leida ? undefined : 'sin-leer'}>
                <strong>{a.titulo}</strong>
                {a.cuerpo && <span className="suave">{a.cuerpo}</span>}
                <span className="suave">{fecha(a.creada_en)}</span>
              </li>
            ))}
          </ul>
          {avisos.some((a) => !a.leida) && <button onClick={() => void marcarLeidos()}>Marcar como leídos</button>}
        </section>
      )}

      {talleres.length > 0 && (
        <section aria-labelledby="tal">
          <h2 id="tal">Talleres</h2>
          <ul className="lista-tarjetas">
            {talleres.map((t) => (
              <li key={t.evaluacion_id}>
                <strong>{t.titulo}</strong>
                <span className="suave">{t.curso_codigo} · {t.ventana === 'proxima' ? `Abre el ${fecha(t.abre_en)}` : `${t.ventana === 'cerrada' ? 'Cerró' : 'Cierra'} el ${fecha(t.cierra_en)}`}</span>
                <span>{t.calificada ? 'Calificado' : t.archivos.length > 0 ? `Entregado (${t.archivos.length} archivo${t.archivos.length > 1 ? 's' : ''})` : t.ventana === 'cerrada' ? 'No entregado' : 'Pendiente'}</span>
                <Link className={`boton ${t.ventana === 'abierta' && !t.calificada ? 'primario' : ''}`} to={`/taller/${t.evaluacion_id}`}>
                  {t.ventana === 'abierta' && !t.calificada ? 'Entregar' : 'Ver'}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {notas.length > 0 && (
        <section aria-labelledby="not">
          <h2 id="not">Mis notas</h2>
          <ul className="lista-tarjetas">
            {notas.map((n) => (
              <li key={n.evaluacion_id} className="con-nota">
                <strong>{n.titulo}</strong>
                {n.presentado && n.nota != null
                  ? <span className="nota-grande">{numero(n.nota)} <small>de {numero(n.nota_maxima)}</small></span>
                  : <span className="suave">{n.presentado ? 'Sin calificar' : 'No presentado'}</span>}
                <span className="suave">{n.curso_codigo} · {n.tipo === 'taller' ? 'Taller' : 'Examen'}</span>
                {n.comentario && <span className="suave">{n.comentario}</span>}
                {n.mostrar_detalle && n.presentado && <Link className="boton chico" to={`/resultado/${n.evaluacion_id}`}>Ver mis respuestas</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {cerradas.length > 0 && (
        <section aria-labelledby="cer">
          <h2 id="cer">Cerradas</h2>
          <ul className="lista-tarjetas">
            {cerradas.map((e) => (
              <li key={e.evaluacion_id}>
                <strong>{e.titulo}</strong>
                <span className="suave">{e.curso_codigo} · cerró el {fecha(e.cierra_en)}</span>
                <span>{e.intentos_usados > 0 ? 'Enviado' : 'No lo presentaste'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="cur">
        <h2 id="cur">Mis cursos</h2>
        {perfil.cursos.length === 0 ? <p className="vacio">Todavía no estás inscrito en ningún curso.</p> : (
          <ul className="lista-tarjetas">
            {perfil.cursos.map((c) => (
              <li key={c.id}><strong>{c.nombre}</strong><span className="suave">{c.codigo} · {c.periodo}</span></li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function Tarjeta({ e, ocupado, onComenzar }: { e: EvaluacionEstudiante; ocupado: boolean; onComenzar: () => void }) {
  const quedan = e.intentos - e.intentos_usados;
  return (
    <li>
      <strong>{e.titulo}</strong>
      <span className="suave">{e.curso_codigo} · {e.curso_nombre}</span>
      <span className="suave">
        {e.ventana === 'proxima' ? `Abre el ${fecha(e.abre_en)}` : `Cierra el ${fecha(e.cierra_en)}`}
        {e.tiempo_limite_min ? ` · ${e.tiempo_limite_min} min` : ''}
        {e.intentos > 1 ? ` · intentos: ${e.intentos_usados}/${e.intentos}` : ''}
      </span>
      {e.intento_en_curso ? (
        <button className="primario" onClick={onComenzar} disabled={ocupado}>Continuar</button>
      ) : e.ventana === 'proxima' ? (
        <button disabled>Aún no abre</button>
      ) : quedan > 0 ? (
        <button className="primario" onClick={onComenzar} disabled={ocupado}>{ocupado ? 'Abriendo…' : 'Comenzar'}</button>
      ) : (
        <span>Enviado ✓</span>
      )}
    </li>
  );
}
