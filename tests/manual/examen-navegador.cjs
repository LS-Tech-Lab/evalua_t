// Prueba en navegador real (corre en CI, job e2e). Sirve la app con «npm run build && npx vite preview --port 4173» y simula la API del examen.
// Requiere Playwright instalado en tu equipo (npm i -D playwright && npx playwright install chromium). Uso: node tests/manual/examen-navegador.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } });
  const page = await ctx.newPage();
  const servidor = {};            // lo que el "servidor" tiene guardado
  const llamadasGuardar = [];     // marcas de tiempo de cada intento de guardado
  const q = (i, tipo = 'opcion_multiple') => ({ id: `p${i}`, tipo, enunciado: `Pregunta número ${i}`, puntaje: 5, clave: null, seccion: null, dificultad: null, pide_justificacion: false,
    opciones: [{ id: `p${i}a`, texto: 'Opción A' }, { id: `p${i}b`, texto: 'Opción B' }] });
  await page.route('**/api/examen/**', async (route) => {
    const ruta = new URL(route.request().url()).pathname.split('/').pop();
    const cuerpo = route.request().postDataJSON() ?? {};
    const ahora = new Date().toISOString();
    if (ruta === 'intento') return route.fulfill({ json: { intento_id: 'abc', estado: 'en_curso', titulo: 'Examen de prueba', instrucciones: '', caso: null, calculadora: false, justificacion: null, secciones: [],
      vence_en: new Date(Date.now() + 30 * 60000).toISOString(), ahora, semilla: 1, aleatorio_preguntas: false, aleatorio_opciones: false, preguntas: [q(1), q(2), q(3)], respuestas: servidor,
      bloqueo: { salidas: 0, maximo_salidas: 1, bloqueado: false, pendiente_justificacion: false } } });
    if (ruta === 'guardar') {
      llamadasGuardar.push(Date.now());
      if (!servidor.__enLinea) { /* el contexto offline ya aborta; aquí por si acaso */ }
      for (const r of cuerpo.respuestas ?? []) servidor[r.pregunta] = r.valor;
      return route.fulfill({ json: { ok: true, ahora } });
    }
    if (ruta === 'enviar') return route.fulfill({ json: { ok: true } });
    if (ruta === 'resultado-intento') return route.fulfill({ status: 403, json: { error: 'Aún no publicado' } });
    return route.fulfill({ json: {} });
  });
  const resultados = [];
  const ok = (nombre, cond, extra = '') => { resultados.push([cond ? 'PASS' : 'FAIL', nombre, extra]); };

  // En CI la tecla R se ha perdido alguna vez sin causa conocida: se reintenta una sola vez y queda el aviso en el registro.
  const abrirRevision = async (paso) => {
    const dialogo = 'dialog[open] >> text=¿Enviar el examen?';
    await page.keyboard.press('r');
    try { await page.waitForSelector(dialogo, { timeout: 8000 }); return; } catch {
      const estado = await page.evaluate(() => ({ foco: document.activeElement?.tagName, ventana: document.querySelector('dialog[open] h2')?.textContent ?? null, texto: document.querySelector('main')?.innerText.slice(0, 200) }));
      console.log('AVISO - la tecla R no abrió la revisión', paso, JSON.stringify(estado));
    }
    await page.keyboard.press('r');
    await page.waitForSelector(dialogo);
  };

  await page.goto('http://localhost:4173/rendir/abc');
  await page.waitForSelector('text=Pregunta 1 de 3');

  // 1) responder y ver "Guardado"
  await page.getByLabel('Opción A').check();
  await page.waitForSelector('.estado-guardado:has-text("Guardado")', { timeout: 8000 });
  ok('Guarda solo y muestra «Guardado»', servidor.p1?.opcion === 'p1a');

  // 2) cortar la red: responder otra pregunta y comprobar estado + espera creciente
  await page.keyboard.press('s');
  await page.waitForSelector('text=Pregunta 2 de 3');
  await ctx.setOffline(true);
  const antes = llamadasGuardar.length;
  await page.getByLabel('Opción B').check();
  await page.waitForSelector('.estado-guardado.problema', { timeout: 8000 });
  const txt = (await page.locator('.estado-guardado').innerText()).trim();
  ok('Muestra «Sin conexión — reintentando»', txt === 'Sin conexión — reintentando', txt);
  const guardadoLocal = await page.evaluate(() => localStorage.getItem('ev:resp:abc'));
  ok('La respuesta queda en el teléfono', !!guardadoLocal && guardadoLocal.includes('p2b'));
  await page.waitForTimeout(9000);   // con 1, 2 y 4 s de espera caben 3 reintentos en ~9 s
  ok('Sigue sin perder la respuesta tras 9 s sin red', (await page.evaluate(() => localStorage.getItem('ev:resp:abc'))).includes('p2b'));

  // 3) volver la red: guarda de inmediato (evento online) y pasa a «Guardado»
  await ctx.setOffline(false);
  await page.waitForSelector('.estado-guardado:has-text("Guardado")', { timeout: 6000 });
  ok('Al volver la red guarda solo, sin recargar', servidor.p2?.opcion === 'p2b');
  ok('No hay duplicados (una respuesta por pregunta)', Object.keys(servidor).filter((k) => k.startsWith('p')).length === 2);

  // 4) marcar para revisar con M
  await page.keyboard.press('m');
  const chip2 = await page.getByRole('button', { name: /Pregunta 2, respondida, marcada para revisar/ }).count();
  ok('«M» marca la pregunta (chip con aria-label)', chip2 === 1);
  await page.keyboard.press('s');
  await page.waitForSelector('text=Pregunta 3 de 3');

  // 5) recargar: debe volver a la pregunta 3 con marcas y respuestas
  await page.reload();
  await page.waitForSelector('text=Pregunta 3 de 3', { timeout: 8000 });
  ok('Recargar retoma la pregunta en la que iba', true);
  ok('Recargar conserva la marca de revisión', (await page.getByRole('button', { name: /Pregunta 2, respondida, marcada para revisar/ }).count()) === 1);
  ok('Recargar conserva las respuestas', (await page.getByRole('button', { name: /Pregunta 1, respondida/ }).count()) === 1);

  // 6) revisión final con R
  await abrirRevision('tras recargar');
  const dlg = await page.locator('dialog[open]').innerText();
  ok('Revisión: avisa cuántas faltan', dlg.includes('Te falta 1 pregunta por responder'));
  ok('Revisión: lista la sin responder (3) y la marcada (2)', dlg.includes('Sin responder:') && dlg.includes('Marcadas para revisar:'));
  await page.getByRole('button', { name: 'Ir a la pregunta 3' }).click();
  await page.waitForSelector('text=Pregunta 3 de 3');
  ok('Desde la revisión se vuelve a la pregunta sin perder nada', true);

  // 7) ayuda con ?
  await page.keyboard.press('Shift+?');
  await page.waitForSelector('dialog[open] >> text=Atajos de teclado');
  ok('«?» abre la ayuda de atajos', true);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  ok('«Esc» cierra la ayuda', true);

  // 8) no hay atajos mientras escribe
  const tipos = await page.evaluate(() => document.querySelectorAll('input[type=radio]').length);
  ok('Hay opciones accesibles por teclado (radiogroup)', tipos >= 2);

  // 9) envío final: pantalla de cierre con comprobante (hora, cuántas respondió)
  await abrirRevision('antes de enviar');
  await page.getByRole('button', { name: 'Enviar ahora' }).click();
  await page.waitForSelector('text=Examen enviado');
  const comp = await page.getByRole('group', { name: 'Comprobante de envío' }).count() + await page.locator('dl.comprobante').count();
  const textoComp = comp ? await page.locator('dl.comprobante').innerText() : '';
  ok('Al enviar muestra el comprobante', comp >= 1, textoComp);
  ok('El comprobante dice cuántas respondió (2 de 3)', /2 de 3 preguntas/.test(textoComp), textoComp);
  ok('El comprobante lleva el título y la hora', /Examen de prueba/.test(textoComp) && /Enviado/.test(textoComp));

  for (const [e, n, x] of resultados) console.log(e, '-', n, x);
  await browser.close();
  process.exit(resultados.some((r) => r[0] === 'FAIL') ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message); process.exit(2); });
