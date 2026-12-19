// Prueba manual en navegador real (NO corre en CI) del bloqueo de copiar/pegar (lote 2b).
// Sirve la app con «npm run build && npx vite preview --port 4173». Uso: node tests/manual/copia-pega-navegador.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

async function escenario(browser, { bloquea, falla }) {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  const eventos = [];
  await page.route('**/api/examen/**', async (route) => {
    const ruta = new URL(route.request().url()).pathname.split('/').pop();
    const cuerpo = route.request().postDataJSON() ?? {};
    const ahora = new Date().toISOString();
    if (ruta === 'intento') return route.fulfill({ json: { intento_id: 'abc', estado: 'en_curso', titulo: 'Examen de prueba', instrucciones: '', caso: null, calculadora: false, justificacion: null, secciones: [],
      vence_en: new Date(Date.now() + 30 * 60000).toISOString(), ahora, semilla: 1, aleatorio_preguntas: false, aleatorio_opciones: false,
      preguntas: [{ id: 'p1', tipo: 'ensayo', enunciado: 'Explica', puntaje: 5, clave: null, seccion: null, dificultad: null, pide_justificacion: false, opciones: [] }], respuestas: {},
      bloqueo: { salidas: 0, maximo_salidas: 1, bloqueado: false, pendiente_justificacion: false } } });
    if (ruta === 'integridad') return falla ? route.fulfill({ status: 500, json: { error: 'x' } }) : route.fulfill({ json: { bloquear_copia_pega: bloquea } });
    if (ruta === 'evento') { eventos.push(cuerpo.tipo); return route.fulfill({ json: { estado: 'anotado' } }); }
    if (ruta === 'guardar') return route.fulfill({ json: { ok: true, ahora } });
    return route.fulfill({ json: {} });
  });
  await page.goto('http://localhost:4173/rendir/abc');
  await page.waitForSelector('text=Pregunta 1 de 1');
  await page.waitForTimeout(400);
  const area = page.locator('textarea').first();
  await area.fill('hola mundo');
  await area.focus();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Control+C');
  await page.keyboard.press('Control+X');
  await page.keyboard.press('Control+V');
  await page.waitForTimeout(300);
  const valor = await area.inputValue();
  const aviso = await page.locator('.aviso-salidas', { hasText: 'no se puede copiar' }).count();
  const alerta = await page.locator('.aviso-tiempo', { hasText: 'no se puede copiar' }).count();
  await ctx.close();
  return { valor, eventos, aviso, alerta };
}

(async () => {
  const browser = await chromium.launch();
  const r = [];
  const ok = (n, c, x = '') => r.push([c ? 'PASS' : 'FAIL', n, x]);

  let e = await escenario(browser, { bloquea: true });
  ok('Bloqueado: el texto no se corta ni se duplica', e.valor === 'hola mundo', e.valor);
  ok('Bloqueado: se anotan copia, corte y pegado', ['copia', 'corte', 'pegado'].every((t) => e.eventos.includes(t)), e.eventos.join(','));
  ok('Bloqueado: el estudiante ve el aviso fijo y el mensaje al intentarlo', e.aviso === 1 && e.alerta === 1, `${e.aviso}/${e.alerta}`);

  e = await escenario(browser, { bloquea: false });
  ok('Sin bloqueo: copiar/cortar/pegar funciona (se corta y se pega)', e.valor === 'hola mundo', e.valor);
  ok('Sin bloqueo: no se anota nada ni hay aviso', e.eventos.length === 0 && e.aviso === 0, e.eventos.join(','));

  e = await escenario(browser, { bloquea: true, falla: true });
  ok('Si falla la consulta, no se bloquea nada (falla abierta)', e.eventos.length === 0 && e.aviso === 0);

  await browser.close();
  for (const [s, n, x] of r) console.log(s, n, x);
  assert.ok(r.every(([s]) => s === 'PASS'), 'hay comprobaciones que fallaron');
})();
