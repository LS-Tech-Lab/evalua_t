/**
 * Registro de errores del navegador, propio y sin servicios externos (no sale ningún dato a terceros).
 * Manda a `/api/error-cliente` un reporte mínimo y limpio; ahí queda como una línea en los registros de Vercel.
 * Nunca debe romper la app: todo está envuelto y falla en silencio.
 */

export type ReporteError = { tipo: 'error' | 'promesa' | 'pantalla'; mensaje: string; pila: string; ruta: string; version: string };

const MAX_MENSAJE = 300;
const MAX_PILA = 600;
export const MAX_POR_SESION = 5;

/** Quita lo que pueda identificar a una persona: correos, números largos (cédulas), identificadores y claves. */
export function limpiarTexto(s: unknown, max = MAX_MENSAJE): string {
  if (typeof s !== 'string') return '';
  return s
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[correo]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, ':id')
    .replace(/\b\d{6,}\b/g, '[número]')
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '[clave]')
    .replace(/(https?:\/\/[^\s)?#]+)[?#][^\s)]*/g, '$1')
    .slice(0, max);
}

/** Deja solo las primeras líneas de la pila, ya limpias. */
export function limpiarPila(pila: unknown): string {
  if (typeof pila !== 'string') return '';
  return limpiarTexto(pila.split('\n').slice(0, 5).join('\n'), MAX_PILA);
}

/** La ruta sin identificadores ni parámetros: «/rendir/:id», «/u/:id/auditoria». */
export function rutaGenerica(ruta: unknown): string {
  if (typeof ruta !== 'string') return '';
  return ruta.split(/[?#]/)[0]
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:id')
    .replace(/\/[A-Za-z0-9_-]{16,}/g, '/:id')
    .slice(0, 120);
}

export function armarReporte(tipo: ReporteError['tipo'], error: unknown, ruta: string, version = ''): ReporteError {
  const e = error as { message?: unknown; stack?: unknown } | string | null | undefined;
  const mensaje = typeof e === 'string' ? e : typeof e?.message === 'string' ? e.message : String(e ?? '');
  const pila = typeof e === 'object' && e && typeof e.stack === 'string' ? e.stack : '';
  return { tipo, mensaje: limpiarTexto(mensaje), pila: limpiarPila(pila), ruta: rutaGenerica(ruta), version: limpiarTexto(version, 20) };
}

/** Ruido que no es un fallo de la app: extensiones del navegador y avisos inofensivos. */
export function esRuido(mensaje: string, pila: string): boolean {
  return /ResizeObserver loop|chrome-extension:|moz-extension:|safari-extension:|Script error\.?$/i.test(`${mensaje}\n${pila}`);
}

export type EstadoEnvio = { enviados: number; vistos: Set<string> };
export const estadoNuevo = (): EstadoEnvio => ({ enviados: 0, vistos: new Set() });

/** Máximo 5 por sesión y sin repetir el mismo error. Si se puede enviar, lo anota. */
export function permitirEnvio(estado: EstadoEnvio, r: ReporteError): boolean {
  if (estado.enviados >= MAX_POR_SESION || esRuido(r.mensaje, r.pila)) return false;
  const huella = `${r.tipo}|${r.mensaje}|${r.pila.split('\n')[0] ?? ''}`;
  if (estado.vistos.has(huella)) return false;
  estado.vistos.add(huella);
  estado.enviados += 1;
  return true;
}

const estado = estadoNuevo();

export function reportarError(tipo: ReporteError['tipo'], error: unknown): void {
  try {
    const r = armarReporte(tipo, error, window.location.pathname, (import.meta.env.VITE_VERSION as string | undefined) ?? '');
    if (!permitirEnvio(estado, r)) return;
    void fetch('/api/error-cliente', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r), keepalive: true,
    }).catch(() => { /* sin red: no pasa nada */ });
  } catch { /* nunca romper la app por reportar */ }
}

/** Se llama una vez al arrancar: escucha los errores que nadie atrapó. */
export function instalarReporteErrores(): void {
  window.addEventListener('error', (ev) => reportarError('error', ev.error ?? ev.message));
  window.addEventListener('unhandledrejection', (ev) => reportarError('promesa', ev.reason));
}
