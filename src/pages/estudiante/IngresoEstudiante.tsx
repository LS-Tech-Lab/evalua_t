import BotonTema from '../../components/BotonTema';
import Logo from '../../components/Logo';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { estudianteApi } from '../../lib/api';
import { IconoCampana, IconoEvaluaciones, IconoMarca } from '../../components/Iconos';

export default function IngresoEstudiante() {
  const navegar = useNavigate();
  const [cedula, setCedula] = useState('');
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [ver, setVer] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      const r = await estudianteApi.ingresar(cedula, codigo);
      // Con la clave temporal, lo único que puede hacer es crear la suya.
      navegar(r.debe_cambiar_clave ? '/cambiar-clave' : '/mis-evaluaciones', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo ingresar.');
      setCodigo('');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="ingreso">
      <BotonTema flotante />
      <section className="ingreso-marca" aria-label="Evalúa-T">
        <Logo sobreOscuro />
        <h2 className="ingreso-lema">Tus evaluaciones, en un solo lugar</h2>
        <ul className="ingreso-puntos">
          <li><IconoEvaluaciones /> Presenta tus exámenes y entrega tus talleres</li>
          <li><IconoMarca /> Revisa tus notas y tus respuestas cuando se publiquen</li>
          <li><IconoCampana /> Recibe avisos cuando haya una evaluación nueva</li>
        </ul>
      </section>
      <section className="ingreso-form">
        <div className="ingreso-tarjeta">
          <h1>Ingresar</h1>
          <p className="suave">Escribe tu cédula y tu clave. Si es tu primer ingreso, tu clave son los últimos 4 dígitos de tu cédula; después te pediremos crear una propia.</p>
          <form onSubmit={enviar} noValidate>
            <label htmlFor="cedula">Cédula</label>
            <input id="cedula" name="cedula" value={cedula} onChange={(e) => setCedula(e.target.value)}
              autoComplete="username" autoCapitalize="characters" placeholder="V-12345678" required />

            <label htmlFor="codigo">Clave</label>
            <input id="codigo" name="codigo" value={codigo} onChange={(e) => setCodigo(e.target.value)}
              autoComplete="current-password" autoCapitalize="characters" spellCheck={false}
              type={ver ? 'text' : 'password'} required />
            <label className="casilla" htmlFor="ver">
              <input id="ver" type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} /> Mostrar la clave
            </label>

            <p className="error" role="alert" aria-live="assertive">{error}</p>
            <button type="submit" className="primario" disabled={enviando || !cedula || !codigo}>
              {enviando ? 'Verificando…' : 'Entrar'}
            </button>
          </form>
          <Link className="boton fantasma" to="/probar">Probar mi teléfono antes del examen</Link>
        </div>
      </section>
    </main>
  );
}
