import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { prepararClase, revisarArchivoClase, MAX_BYTES_CLASE } from '../src/lib/prepararClase.ts';

// 1. Las clases que ya están en el repositorio (preparadas por el script) no cambian al pasar por aquí: misma preparación.
const dir = new URL('../clases/', import.meta.url);
const archivos = readdirSync(dir).filter((f) => f.endsWith('.html'));
assert.ok(archivos.length >= 5);
for (const f of archivos) {
  const html = readFileSync(new URL(f, dir), 'utf8');
  const r = prepararClase(html);
  assert.equal(r.html, html, `${f}: prepararla de nuevo no debe cambiar nada`);
  assert.equal(r.guardaDiapositiva, true, `${f}: guarda la diapositiva en la dirección`);
  assert.deepEqual(r.problemas, [], `${f}: sin problemas`);
  assert.ok(r.titulo && r.titulo.length > 2, `${f}: tiene título`);
}

// 2. Detección de diapositivas en una clase con marcas, y ninguna cuando las arma con código.
assert.equal(prepararClase(readFileSync(new URL('ingenieria-social.html', dir), 'utf8')).total, 41);
assert.equal(prepararClase(readFileSync(new URL('modelos-de-proceso-y-requerimientos.html', dir), 'utf8')).total, null);

// 3. Un original «crudo» (como sale de un generador): fuentes de Google, sin meta, con enlace externo.
const crudo = `<!doctype html><html><head><title>  Mi   clase  </title>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans" rel="stylesheet">
<link rel="preconnect" href="https://fonts.gstatic.com"></head>
<body><div class="slide">1</div><div class="slide active">2</div><section class="slide-x">no</section>
<a href="https://ejemplo.com" target="_blank">enlace</a><script>function go(n){history.replaceState(null,'','#'+n)}</script></body></html>`;
const r = prepararClase(crudo);
assert.ok(!/fonts\.(googleapis|gstatic)/.test(r.html), 'sin fuentes de Google');
assert.ok(r.html.includes('<link rel="stylesheet" href="/clases-fuentes/fuentes.css">'));
assert.ok(/<meta charset="utf-8">/.test(r.html) && /name="viewport"/.test(r.html));
assert.ok(r.html.includes('<a href="https://ejemplo.com" target="_blank" rel="noopener noreferrer">'));
assert.equal(r.titulo, 'Mi clase');
assert.equal(r.total, 2, 'cuenta class="slide" y class="slide active", no «slide-x»');
assert.equal(r.guardaDiapositiva, true);
assert.deepEqual(r.problemas, []);
assert.equal(prepararClase(r.html).html, r.html, 'idempotente');

// 4. Problemas que se avisan: no guarda la diapositiva; recursos externos.
const malo = prepararClase('<html><head></head><body><script src="https://cdn.ejemplo.com/x.js"></script><img src="//x.com/a.png"></body></html>');
assert.equal(malo.guardaDiapositiva, false);
assert.equal(malo.problemas.length, 2);
assert.match(malo.problemas.join(' '), /no guarda la diapositiva/);
assert.match(malo.problemas.join(' '), /recursos de internet/);
// Los enlaces <a href> externos NO son un problema (abren aparte).
assert.equal(prepararClase('<html><head></head><body><a href="https://x.com">x</a><script>history.replaceState(0,0,"#1")</script></body></html>').problemas.length, 0);

// 5. «#sN» también se lee.
const viejo = '<html><head></head><body><script>const m=/^#s(\\d+)$/.exec(location.hash);history.replaceState(null,"","#s1")</script></body></html>';
assert.ok(prepararClase(viejo).html.includes('/^#s?(\\d+)$/.exec(location.hash)'));

// 6. Revisión del archivo.
assert.equal(revisarArchivoClase('clase.html', 5000, '<html><body>x</body></html>'), null);
assert.equal(revisarArchivoClase('clase.HTM', 5000, '<div>x</div>'), null);
assert.match(revisarArchivoClase('clase.pdf', 5000, '<html>') ?? '', /\.html/);
assert.match(revisarArchivoClase('clase.html', 50, '<html>') ?? '', /vacío/);
assert.match(revisarArchivoClase('clase.html', MAX_BYTES_CLASE + 1, '<html>') ?? '', /5 MB/);
assert.match(revisarArchivoClase('clase.html', 5000, 'hola mundo, esto es texto plano') ?? '', /No parece/);

// 6. Detección del número de diapositivas y del resumen (clases que arman sus diapositivas con código, formato unificado y marcas).
const base = (cabeza: string, cuerpo = '') => `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Clase</title>${cabeza}</head><body>${cuerpo}<script>history.replaceState(null,'','#1')</script></body></html>`;
{
  // 6a. La propia clase declara el total (no tiene marcas porque las arma con JavaScript).
  const d = prepararClase(base('<meta name="total-diapositivas" content="28">', '<div id="st"></div>'));
  assert.equal(d.total, 28);
  assert.equal(d.origenTotal, 'meta');
  // El atributo content puede ir antes que name, y las comillas pueden ser simples.
  assert.equal(prepararClase(base("<meta content='17' name='total-diapositivas'>")).total, 17);
  // Un total declarado fuera de rango o inválido se ignora y se cuenta por marcas; sin marcas, null.
  assert.equal(prepararClase(base('<meta name="total-diapositivas" content="1">')).total, null);
  assert.equal(prepararClase(base('<meta name="total-diapositivas" content="999">')).total, null);
  assert.equal(prepararClase(base('<meta name="total-diapositivas" content="muchas">')).total, null);
  assert.equal(prepararClase(base('<meta name="total-diapositivas" content="6">', '<div class="slide">1</div><div class="slide">2</div><div class="slide">3</div>')).total, 6, 'lo declarado manda sobre las marcas');
  // 6b. Formato unificado: secciones class="s"; no cuenta class="slide-x" ni class="sl".
  const u = prepararClase(base('', '<section class="s on" id="d1"></section><section class="s" id="d2"></section><section class="s">3</section><section class="slide-x"></section><section class="sl"></section>'));
  assert.equal(u.total, 3);
  assert.equal(u.origenTotal, 'secciones');
  // 6c. Marcas de las clases escritas a mano.
  const m = prepararClase(base('', '<div class="slide">1</div><div class="slide active">2</div>'));
  assert.equal(m.total, 2);
  assert.equal(m.origenTotal, 'marcas');
  assert.equal(prepararClase(base('')).origenTotal, null);
  // 6d. El resumen sale de la descripción: sin entidades, en una línea y hasta 400 caracteres.
  assert.equal(prepararClase(base('<meta name="description" content="Gu&iacute;a &amp; práctica: &quot;claves&quot;\n  y   roles">')).resumen, 'Gu&iacute;a & práctica: "claves" y roles');
  assert.equal(prepararClase(base('<meta content="Primero" name="Description">')).resumen, 'Primero');
  assert.equal(prepararClase(base('<meta name="description" content="   ">')).resumen, null);
  assert.equal(prepararClase(base('')).resumen, null);
  assert.equal(prepararClase(base(`<meta name="description" content="${'a'.repeat(900)}">`)).resumen?.length, 400);
  // 6e. Las clases del repositorio con formato unificado traen resumen y se cuentan por sus secciones.
  const piloto = prepararClase(readFileSync(new URL('modelado-bd-clase-db-browser.html', dir), 'utf8'));
  assert.equal(piloto.total, 34);
  assert.equal(piloto.origenTotal, 'secciones');
  assert.ok(piloto.resumen && piloto.resumen.length > 20, 'el piloto trae descripción');
}

console.log('prepararClase: OK');
