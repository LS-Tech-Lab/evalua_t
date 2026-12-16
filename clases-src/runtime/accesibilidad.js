/* Accesibilidad: anuncia el cambio de diapositiva y mueve el foco cuando se pide. */
var primeraVez = true;

function anunciar(texto) {
  var a = $('anuncio');
  a.textContent = '';
  setTimeout(function () { a.textContent = texto; }, 50);
}

function avisarCambio(opc) {
  var h = S[actual].querySelector('h1,h2');
  var titulo = h ? h.textContent : '';
  if (!primeraVez) anunciar('Diapositiva ' + (actual + 1) + ' de ' + S.length + ': ' + titulo);
  primeraVez = false;
  if (opc.foco && h) { h.setAttribute('tabindex', '-1'); h.focus(); }
}
