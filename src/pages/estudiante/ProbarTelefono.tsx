import { useEffect, useState } from 'react';
import CabeceraEst from '../../components/CabeceraEst';

type Estado = 'revisando' | 'ok' | 'mal';
type Bateria = { level: number; charging: boolean };

/** Página pública: el estudiante revisa su teléfono antes del examen. No cuenta para ninguna nota. */
export default function ProbarTelefono() {
  const [conexion, setConexion] = useState<{ estado: Estado; ms?: number }>({ estado: 'revisando' });
  const [toques, setToques] = useState(0);
  const [numero, setNumero] = useState('');
  const [guardaLocal, setGuardaLocal] = useState<Estado>('revisando');
  const [bateria, setBateria] = useState<Bateria | null>(null);
  const [pantalla, setPantalla] = useState({ w: window.innerWidth, h: window.innerHeight });

  useEffect(() => {
    const t0 = performance.now();
    // Cualquier respuesta del servidor (incluso «sin sesión») prueba que hay conexión.
    fetch('/api/estudiante/me', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'plataforma' }, body: '{}' })
      .then(() => setConexion({ estado: 'ok', ms: Math.round(performance.now() - t0) }))
      .catch(() => setConexion({ estado: 'mal' }));

    try { localStorage.setItem('ev:prueba', '1'); setGuardaLocal(localStorage.getItem('ev:prueba') === '1' ? 'ok' : 'mal'); localStorage.removeItem('ev:prueba'); }
    catch { setGuardaLocal('mal'); }

    const nav = navigator as Navigator & { getBattery?: () => Promise<Bateria> };
    nav.getBattery?.().then((b) => setBateria({ level: b.level, charging: b.charging })).catch(() => undefined);

    const alCambiar = () => setPantalla({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', alCambiar);
    return () => window.removeEventListener('resize', alCambiar);
  }, []);

  const numeroOk = numero.trim() === '12,5' || numero.trim() === '12.5';
  const vertical = pantalla.h >= pantalla.w;

  return (
    <main className="est est-pagina prueba-telefono">
      <CabeceraEst volver="/" etiquetaVolver="Volver al inicio" titulo="Probar mi teléfono">
        <p>Esto no cuenta para ninguna evaluación.</p>
      </CabeceraEst>
      <div className="est-cuerpo-uno">

      <section className="tarjeta" aria-labelledby="p1">
        <h2 id="p1">1. Conexión</h2>
        <p role="status">
          {conexion.estado === 'revisando' && 'Comprobando…'}
          {conexion.estado === 'ok' && <span className="ok">Hay conexión ({conexion.ms} ms).</span>}
          {conexion.estado === 'mal' && <span className="error">Sin conexión. Acércate al router o cambia a datos móviles.</span>}
        </p>
      </section>

      <section className="tarjeta" aria-labelledby="p2">
        <h2 id="p2">2. Toque</h2>
        <button onClick={() => setToques((t) => t + 1)}>Toca aquí</button>
        <p role="status">{toques === 0 ? 'Aún no tocas el botón.' : <span className="ok">Funciona: {toques} toque{toques === 1 ? '' : 's'}.</span>}</p>
      </section>

      <section className="tarjeta" aria-labelledby="p3">
        <h2 id="p3">3. Teclado numérico</h2>
        <label htmlFor="num-prueba">Escribe 12,5</label>
        <input id="num-prueba" className="numero" inputMode="decimal" autoComplete="off" value={numero} onChange={(e) => setNumero(e.target.value)} />
        <p role="status">{numero && (numeroOk ? <span className="ok">Correcto.</span> : <span className="suave">Escribe exactamente 12,5.</span>)}</p>
      </section>

      <section className="tarjeta" aria-labelledby="p4">
        <h2 id="p4">4. Pantalla y almacenamiento</h2>
        <p>Pantalla: <span className="mono">{pantalla.w} × {pantalla.h}</span>. {vertical ? <span className="ok">Está en vertical.</span> : <span>Pon el teléfono en vertical.</span>}</p>
        <p>
          Copia de respuestas en el teléfono:{' '}
          {guardaLocal === 'ok' && <span className="ok">disponible (si se cae la señal, no pierdes lo escrito).</span>}
          {guardaLocal === 'mal' && <span className="error">no disponible. Sal de la pestaña privada o permite el almacenamiento del sitio.</span>}
        </p>
        {bateria && (
          <p>Batería: <span className="mono">{Math.round(bateria.level * 100)} %</span>{bateria.charging ? ' (cargando)' : ''}.
            {!bateria.charging && bateria.level < 0.3 && <span className="error"> Conecta el cargador antes de empezar.</span>}</p>
        )}
      </section>

      <section className="tarjeta" aria-labelledby="p5">
        <h2 id="p5">Antes de empezar</h2>
        <ul>
          <li>Activa «No molestar» y sube el brillo.</li>
          <li>Conecta el cargador o verifica la batería.</li>
          <li>Cierra las demás aplicaciones.</li>
          <li>Mantén el teléfono en vertical.</li>
          <li>Si el examen tiene calculadora, está dentro de la página: no necesitas salir de ella.</li>
          <li>Tus respuestas se guardan solas. Si pierdes señal, no cierres la página: se enviarán cuando regrese.</li>
        </ul>
      </section>
      </div>
    </main>
  );
}
