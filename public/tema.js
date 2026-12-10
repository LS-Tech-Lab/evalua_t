// Aplica el tema y los ajustes de lectura guardados (o los del sistema) antes de pintar, para evitar el parpadeo.
(function () {
  var h = document.documentElement;
  function leer(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  var t = leer('tema');
  if (t !== 'claro' && t !== 'oscuro') {
    t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro';
  }
  h.setAttribute('data-tema', t);
  var x = leer('texto');
  h.setAttribute('data-texto', x === 'grande' || x === 'enorme' ? x : 'normal');
  var c = leer('contraste');
  var sistema = window.matchMedia && window.matchMedia('(prefers-contrast: more)').matches;
  if (c === 'alto' || (c !== 'normal' && sistema)) h.setAttribute('data-contraste', 'alto');
})();
