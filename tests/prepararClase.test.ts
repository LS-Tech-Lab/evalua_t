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

console.log('prepararClase: OK');
