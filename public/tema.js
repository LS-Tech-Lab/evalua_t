// Aplica el tema guardado (o el del sistema) antes de pintar, para evitar el parpadeo.
(function () {
  var t = null;
  try { t = localStorage.getItem('tema'); } catch (e) { /* sin almacenamiento */ }
  if (t !== 'claro' && t !== 'oscuro') {
    t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro';
  }
  document.documentElement.setAttribute('data-tema', t);
})();
