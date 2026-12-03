import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import BotonTema from '../../components/BotonTema';
import Logo from '../../components/Logo';
import { ErrorApi, estudianteApi } from '../../lib/api';
import Cargando from '../../components/Cargando';
import { IconoCampana, IconoEvaluaciones, IconoMarca } from '../../components/Iconos';

/** Misma regla que el servidor: se ignoran espacios y guiones; 8 o más letras o números. */
function limpiar(v: string): string {
  return v.toUpperCase().replace(/[\s-]/g, '');
}

export default function CambiarClave() {
  const navegar = useNavigate();
  const [nueva, setNueva] = useState('');
  const [repetir, setRepetir] = useState('');
  const [ver, setVer] = useState(false);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);

  // Solo tiene sentido con una sesión que debe cambiar la clave.
  useEffect(() => {
    estudianteApi.perfil()
      .then((p) => { if (!('debe_cambiar_clave' in p)) navegar('/mis-evaluaciones', { replace: true }); else setListo(true); })
      .catch((e) => { if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true }); else setListo(true); });
  }, [navegar]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError('');
    const a = limpiar(nueva);
    if (a.length < 8) return setError('La clave debe tener al menos 8 caracteres.');
    if (!/^[A-Z0-9]+$/.test(a)) return setError('Usa solo letras y números (sin símbolos).');
    if (a !== limpiar(repetir)) return setError('Las dos claves no son iguales.');
    setEnviando(true);
    try {
      await estudianteApi.cambiarClave(nueva);
      navegar('/mis-evaluaciones', { replace: true, state: { aviso: 'Tu clave nueva quedó guardada. Úsala la próxima vez que ingreses.' } });
    } catch (err) {
      if (err instanceof ErrorApi && err.estado === 401) { navegar('/', { replace: true }); return; }
      setError(err instanceof Error ? err.message : 'No se pudo guardar la clave.');
    } finally {
      setEnviando(false);
    }
  }

  async function salir() {
    await estudianteApi.salir().catch(() => undefined);
    navegar('/', { replace: true });
  }

  if (!listo) return <Cargando pantalla />;

  return (
    <main className="ingreso">
      <BotonTema flotante />
      <section className="ingreso-marca" aria-label="Evalúa-T">
        <Logo sobreOscuro />
        <h2 className="ingreso-lema">Crea tu clave y entra</h2>
        <ul className="ingreso-puntos">
          <li><IconoMarca /> Mínimo 8 caracteres, solo letras y números</li>
          <li><IconoEvaluaciones /> No uses tu cédula. No distingue mayúsculas de minúsculas</li>
          <li><IconoCampana /> Anótala: si la olvidas, tu profesor te dará una nueva</li>
        </ul>
      </section>
      <section className="ingreso-form">
        <div className="ingreso-tarjeta">
          <h1>Crea tu clave</h1>
          <p className="suave">Entraste con una clave temporal. Para continuar, elige una clave propia. La temporal dejará de funcionar.</p>
          <form onSubmit={enviar} noValidate>
            <label htmlFor="nueva">Clave nueva</label>
            <input id="nueva" name="nueva" type={ver ? 'text' : 'password'} value={nueva} onChange={(e) => setNueva(e.target.value)}
              autoComplete="new-password" autoCapitalize="characters" spellCheck={false} required />

            <label htmlFor="repetir">Repite la clave</label>
            <input id="repetir" name="repetir" type={ver ? 'text' : 'password'} value={repetir} onChange={(e) => setRepetir(e.target.value)}
              autoComplete="new-password" autoCapitalize="characters" spellCheck={false} required />

            <label className="casilla" htmlFor="ver">
              <input id="ver" type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} /> Mostrar la clave
            </label>
            <p className="suave solo-movil">Mínimo 8 caracteres, solo letras y números. No uses tu cédula. No distingue mayúsculas de minúsculas. Anótala: si la olvidas, tu profesor te dará una nueva.</p>

            <p className="error" role="alert" aria-live="assertive">{error}</p>
            <button type="submit" className="primario" disabled={enviando || !nueva || !repetir}>
              {enviando ? 'Guardando…' : 'Guardar mi clave'}
            </button>
          </form>
          <button type="button" className="fantasma" onClick={() => void salir()}>Salir sin cambiarla</button>
        </div>
      </section>
    </main>
  );
}
