// Prepara el HTML de una clase para Evalúa‑T:
//   · quita las fuentes de Google y pone las alojadas en /clases-fuentes (sin depender de internet externo),
//   · se asegura de que tenga <meta charset> y <meta viewport> (para que se vea bien en el celular).
// No toca el diseño ni el código de la clase.
// Uso: node scripts/preparar-clase.mjs <archivo-original.html> <nombre-en-clases>   (nombre: minúsculas, números y guiones)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [origen, nombre] = process.argv.slice(2);
if (!origen || !nombre || !/^[a-z0-9][a-z0-9-]{0,60}$/.test(nombre)) {
  console.error('Uso: node scripts/preparar-clase.mjs <original.html> <nombre-en-minusculas-con-guiones>');
  process.exit(1);
}

let html = readFileSync(origen, 'utf8');
const avisos = [];

// 1. Fuentes de Google fuera; una sola hoja propia.
const antes = html.length;
html = html.replace(/<link\b[^>]*(?:fonts\.googleapis\.com|fonts\.gstatic\.com)[^>]*>\s*/gi, '');
const quitadas = antes !== html.length;
const hojaFuentes = '<link rel="stylesheet" href="/clases-fuentes/fuentes.css">';
const yaTraeFuentes = /@font-face[^}]*url\(\s*["']?data:/i.test(html);   // algunas clases ya llevan sus fuentes dentro
if (yaTraeFuentes) {
  avisos.push('ya traía sus fuentes dentro; no se agregó nada');
} else {
  if (!html.includes(hojaFuentes)) html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${hojaFuentes}\n</head>`) : hojaFuentes + html;
  avisos.push(quitadas ? 'fuentes de Google reemplazadas por las propias' : 'se agregaron las fuentes propias');
}

// 2. charset y viewport.
const metas = [];
if (!/<meta[^>]+charset=/i.test(html)) metas.push('<meta charset="utf-8">');
if (!/<meta[^>]+name=["']viewport["']/i.test(html)) { metas.push('<meta name="viewport" content="width=device-width, initial-scale=1">'); avisos.push('se agregó viewport'); }
if (metas.length) html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => `${m}\n${metas.join('\n')}`) : metas.join('\n') + html;

// 3. Posición en la dirección (#N). La plataforma retoma y mide el avance leyendo ese #N. Las clases
//    que ya lo hacen no se tocan; la de TIA‑942 no lo hacía y recibe un ajuste mínimo y exacto.
if (!/history\.replaceState/.test(html)) {
  const fin = "$('#vp').scrollTop=0;fit()}";
  const ini = ";go(0);";
  const cuenta = (t) => html.split(t).length - 1;
  if (cuenta(fin) === 1 && cuenta(ini) === 1) {
    html = html.replace(fin, "$('#vp').scrollTop=0;fit();try{history.replaceState(null,'','#'+(cur+1))}catch(e){}}");
    html = html.replace(ini, ";go((parseInt(location.hash.slice(1),10)||1)-1);");
    avisos.push('se le agregó guardar la diapositiva en la dirección (#N)');
  } else {
    avisos.push('ATENCIÓN: esta clase no guarda su diapositiva en la dirección (#N); su avance no se podrá guardar ni retomar');
  }
}

// 3b. Algunas clases guardan «#sN» en vez de «#N»: la plataforma les pasa «#N», así que también deben leerlo.
{
  const viejo = "/^#s(\\d+)$/.exec(location.hash)";
  if (html.split(viejo).length === 2) {
    html = html.replace(viejo, "/^#s?(\\d+)$/.exec(location.hash)");
    avisos.push('ahora también lee la diapositiva como #N (además de #sN)');
  }
}

// 4. Enlaces externos: que abran aparte y sin pasar datos.
html = html.replace(/<a\b([^>]*\btarget="_blank"[^>]*)>/gi, (m, a) => (/\brel=/.test(a) ? m : `<a${a} rel="noopener noreferrer">`));

const carpeta = join(dirname(fileURLToPath(import.meta.url)), '..', 'clases');
mkdirSync(carpeta, { recursive: true });
const destino = join(carpeta, `${nombre}.html`);
writeFileSync(destino, html);
console.log(`${nombre}.html · ${(html.length / 1024).toFixed(0)} KB · ${avisos.join(' · ')}`);
