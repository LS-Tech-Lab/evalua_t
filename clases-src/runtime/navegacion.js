/* Navegación: diapositivas, barra, teclado, gesto de deslizar, índice y dirección (#N). */
var S = [].slice.call(document.querySelectorAll('main > .s'));
var actual = -1;
function $(id) { return document.getElementById(id); }

function irA(n, opc) {
  var nuevo = Math.max(0, Math.min(S.length - 1, n));
  actual = nuevo;
  S.forEach(function (s, k) { s.classList.toggle('on', k === actual); });
  // La plataforma lee este #N para retomar la clase y medir el avance.
  try { history.replaceState(null, '', '#' + (actual + 1)); } catch (e) {}
  var barra = $('barra');
  $('avance').style.width = ((actual + 1) / S.length * 100) + '%';
  barra.setAttribute('aria-valuenow', String(actual + 1));
  $('contador').textContent = (actual + 1) + ' / ' + S.length;
  $('anterior').setAttribute('aria-disabled', String(actual === 0));
  $('siguiente').setAttribute('aria-disabled', String(actual === S.length - 1));
  S[actual].scrollTop = 0;
  avisarCambio(opc || {});
}

function numeroEnDireccion() {
  var m = /^#s?(\d+)$/.exec(location.hash || '');
  return m ? parseInt(m[1], 10) - 1 : null;
}

function iniciarNavegacion() {
  $('barra').setAttribute('aria-valuemax', String(S.length));
  $('siguiente').onclick = function () { irA(actual + 1); };
  $('anterior').onclick = function () { irA(actual - 1); };

  document.addEventListener('keydown', function (e) {
    var t = e.target, tag = t.tagName;
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if ($('indice').open) return;
    if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (tag === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
    if (t.closest && t.closest('[role=tablist]') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End')) return;
    if (tag === 'A' && e.key === 'Enter') return;
    if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); irA(actual + 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); irA(actual - 1); }
    else if (e.key === 'Home') { e.preventDefault(); irA(0); }
    else if (e.key === 'End') { e.preventDefault(); irA(S.length - 1); }
  });

  var tx = 0, ty = 0;
  document.addEventListener('touchstart', function (e) { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  document.addEventListener('touchend', function (e) {
    var dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
    var w = e.target.closest && e.target.closest('.tw');
    if (w && w.scrollWidth > w.clientWidth) return;
    if (Math.abs(dx) > 70 && Math.abs(dy) < Math.abs(dx) * 0.6) irA(actual + (dx < 0 ? 1 : -1));
  }, { passive: true });

  window.addEventListener('hashchange', function () {
    var n = numeroEnDireccion();
    if (n !== null && n !== actual) irA(n);
  });

  // Índice: enlaces reales (#N) dentro de un diálogo.
  var dlg = $('indice');
  function cerrarIndice() { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); }
  $('abrir-indice').onclick = function () {
    [].forEach.call(dlg.querySelectorAll('a'), function (a, k) {
      if (k === actual) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current');
    });
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    var ac = dlg.querySelector('a[aria-current]'); if (ac) ac.focus();
  };
  $('cerrar-indice').onclick = cerrarIndice;
  dlg.addEventListener('click', function (e) {
    if (e.target === dlg) { cerrarIndice(); return; }
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (a) { e.preventDefault(); cerrarIndice(); irA(parseInt(a.getAttribute('href').slice(1), 10) - 1, { foco: true }); }
  });
}
