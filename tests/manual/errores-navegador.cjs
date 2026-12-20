// Navegador real: el registro de errores manda un reporte limpio a /api/error-cliente (lote 5).
// Corre en CI (job e2e) y a mano con «bash scripts/e2e.sh». Necesita la app servida en el puerto 4173.
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext()).newPage();
  const reportes = [];
  await page.route('**/api/error-cliente', (route) => { reportes.push(route.request().postDataJSON()); return route.fulfill({ status: 204 }); });
  await page.goto('http://localhost:4173/');
  await page.waitForTimeout(500);
  // Un error que nadie atrapó, con datos personales dentro del mensaje
  await page.evaluate(() => { setTimeout(() => { throw new Error('falló para ana@correo.com cédula 12345678'); }, 0); });
  // Y una promesa rechazada
  await page.evaluate(() => { Promise.reject(new Error('promesa rota')); });
  await page.waitForTimeout(800);
  // El mismo error repetido no se reenvía
  await page.evaluate(() => { for (let i = 0; i < 3; i++) setTimeout(() => { throw new Error('falló para ana@correo.com cédula 12345678'); }, 0); });
  await page.waitForTimeout(500);
  await browser.close();

  const r = [];
  const ok = (n, c, x = '') => r.push([c ? 'PASS' : 'FAIL', n, x]);
  const err = reportes.find((x) => x.tipo === 'error');
  const prom = reportes.find((x) => x.tipo === 'promesa');
  ok('Se envía el error no atrapado', !!err, JSON.stringify(reportes));
  ok('El mensaje sale sin correo ni cédula', err && !/ana@|12345678/.test(err.mensaje) && /\[correo\]/.test(err.mensaje) && /\[número\]/.test(err.mensaje), err?.mensaje);
  ok('Se envía la promesa rechazada', !!prom);
  ok('No se repite el mismo error', reportes.filter((x) => x.tipo === 'error').length === 1, String(reportes.length));
  for (const [e, n, x] of r) console.log(e, '-', n, x);
  process.exit(r.some((x) => x[0] === 'FAIL') ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message); process.exit(2); });
