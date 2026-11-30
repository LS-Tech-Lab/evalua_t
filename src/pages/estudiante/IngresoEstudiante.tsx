import BotonTema from '../../components/BotonTema';
import { IconoEvaluaciones } from '../../components/Iconos';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { estudianteApi } from '../../lib/api';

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
    <main className="tarjeta-centrada">
      <BotonTema flotante />
      <div className="marca-ingreso"><span className="marca" aria-hidden="true"><IconoEvaluaciones /></span><span>Plataforma de evaluaciones</span></div>
      <h1>Ingresar</h1>
      <p className="suave">Escribe tu cédula y tu clave. Si es tu primer ingreso, tu clave son los últimos 4 dígitos de tu cédula; después te pediremos crear una propia.</p>
      <form onSubmit={enviar} noValidate>
        <label htmlFor="cedula">Cédula</label>
        <input id="cedula" name="cedula" value={cedula} onChange={(e) => setCedula(e.target.value)}
          autoComplete="off" autoCapitalize="characters" placeholder="V-12345678" required />

        <label htmlFor="codigo">Clave</label>
        <input id="codigo" name="codigo" value={codigo} onChange={(e) => setCodigo(e.target.value)}
          autoComplete="off" autoCapitalize="characters" spellCheck={false}
          type={ver ? 'text' : 'password'} required />
        <label className="casilla" htmlFor="ver">
          <input id="ver" type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} /> Mostrar la clave
        </label>

        <p className="error" role="alert" aria-live="assertive">{error}</p>
        <button type="submit" className="primario" disabled={enviando || !cedula || !codigo}>
          {enviando ? 'Verificando…' : 'Entrar'}
        </button>
      </form>
      <p className="suave centrado-texto"><Link to="/probar">Probar mi teléfono antes del examen</Link></p>
    </main>
  );
}
