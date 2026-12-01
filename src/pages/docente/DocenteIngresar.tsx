import Logo from '../../components/Logo';
import BotonTema from '../../components/BotonTema';
import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { useDocente } from '../../context/Docente';
import { supabase } from '../../lib/supabase';

type Paso = 'clave' | 'verificar' | 'inscribir';

export default function DocenteIngresar() {
  const { cargando, autorizado, refrescar } = useDocente();
  const [paso, setPaso] = useState<Paso>('clave');
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [codigo, setCodigo] = useState('');
  const [factorId, setFactorId] = useState('');
  const [qr, setQr] = useState('');
  const [secreto, setSecreto] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  // Si ya hay sesión pero falta el segundo factor, continuar desde ese paso.
  useEffect(() => {
    if (cargando || autorizado) return;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session) await prepararSegundoFactor();
    })();
  }, [cargando, autorizado]);

  async function prepararSegundoFactor() {
    const { data, error: e } = await supabase.auth.mfa.listFactors();
    if (e) { setError('No se pudo preparar el segundo factor.'); return; }
    const verificado = data.totp.find((f) => f.status === 'verified');
    if (verificado) {
      setFactorId(verificado.id);
      setPaso('verificar');
      return;
    }
    // Primera vez: se limpian inscripciones a medias y se crea una nueva.
    for (const f of data.all.filter((x) => x.status === 'unverified')) await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data: nuevo, error: e2 } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Aplicación autenticadora' });
    if (e2 || !nuevo) { setError('No se pudo crear el segundo factor.'); return; }
    setFactorId(nuevo.id);
    setQr(nuevo.totp.qr_code);
    setSecreto(nuevo.totp.secret);
    setPaso('inscribir');
  }

  async function enviarClave(e: FormEvent) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email: correo.trim(), password: clave });
    if (err) setError('Correo o clave incorrectos.');
    else await prepararSegundoFactor();
    setClave('');
    setEnviando(false);
  }

  async function enviarCodigo(e: FormEvent) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: codigo.trim() });
    if (err) { setError('Código incorrecto. Revisa que el reloj del teléfono esté en hora.'); setCodigo(''); }
    else await refrescar();
    setEnviando(false);
  }

  if (!cargando && autorizado) return <Navigate to="/docente" replace />;

  return (
    <main className="tarjeta-centrada">
      <Logo />
      <BotonTema flotante />
      <h1>Ingreso del docente</h1>

      {paso === 'clave' && (
        <form onSubmit={enviarClave}>
          <label htmlFor="correo">Correo</label>
          <input id="correo" type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} required />
          <label htmlFor="clave">Clave</label>
          <input id="clave" type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} required />
          <p className="error" role="alert">{error}</p>
          <button className="primario" disabled={enviando}>{enviando ? 'Ingresando…' : 'Ingresar'}</button>
        </form>
      )}

      {paso === 'inscribir' && (
        <form onSubmit={enviarCodigo}>
          <p>Primera vez: activa el segundo factor. Escanea este código con una aplicación autenticadora (Google Authenticator, Aegis, etc.) y escribe el número de 6 dígitos que muestre.</p>
          <img src={qr} alt="Código QR para la aplicación autenticadora" className="qr" />
          <p className="suave">Si no puedes escanear, escribe esta clave en la aplicación: <code>{secreto}</code></p>
          <label htmlFor="codigo2fa">Código de 6 dígitos</label>
          <input id="codigo2fa" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value)} required />
          <p className="error" role="alert">{error}</p>
          <button className="primario" disabled={enviando || codigo.length !== 6}>Activar y entrar</button>
        </form>
      )}

      {paso === 'verificar' && (
        <form onSubmit={enviarCodigo}>
          <p>Escribe el código de 6 dígitos de tu aplicación autenticadora.</p>
          <label htmlFor="codigo2fa">Código de 6 dígitos</label>
          <input id="codigo2fa" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value)} required autoFocus />
          <p className="error" role="alert">{error}</p>
          <button className="primario" disabled={enviando || codigo.length !== 6}>Verificar</button>
        </form>
      )}
    </main>
  );
}
