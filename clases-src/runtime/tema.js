/* Tema claro/oscuro: respeta la preferencia del sistema y recuerda la elección. */
var CLAVE_TEMA = 'clase-tema';
var CLAVES_ANTERIORES = ['tema', 'bd56-theme']; // nombres que usaban las clases antiguas

function leerTemaGuardado() {
  try {
    var claves = [CLAVE_TEMA].concat(CLAVES_ANTERIORES);
    for (var k = 0; k < claves.length; k++) {
      var v = localStorage.getItem(claves[k]);
      if (v === 'dark' || v === 'light') return v;
    }
  } catch (e) {}
  return null;
}

function temaActual() {
  var a = document.documentElement.getAttribute('data-theme');
  if (a === 'dark' || a === 'light') return a;
  return matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light';
}

function aplicarTema(v, guardar) {
  document.documentElement.setAttribute('data-theme', v);
  $('tema').setAttribute('aria-pressed', String(v === 'dark'));
  if (guardar) { try { localStorage.setItem(CLAVE_TEMA, v); } catch (e) {} }
}

function iniciarTema() {
  var g = leerTemaGuardado();
  aplicarTema(g || temaActual(), false);
  $('tema').onclick = function () { aplicarTema(temaActual() === 'dark' ? 'light' : 'dark', true); };
}
