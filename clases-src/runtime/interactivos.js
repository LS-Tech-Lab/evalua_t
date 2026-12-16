/* Demostraciones: pestañas, error a propósito y consultas de ejemplo. */
function iniciarPestanas() {
  [].forEach.call(document.querySelectorAll('[role=tablist]'), function (lista) {
    var tabs = [].slice.call(lista.querySelectorAll('[role=tab]'));
    function elegir(k, foco) {
      tabs.forEach(function (t, j) {
        var sel = j === k;
        t.setAttribute('aria-selected', String(sel));
        t.setAttribute('tabindex', sel ? '0' : '-1');
        $(t.getAttribute('aria-controls')).hidden = !sel;
      });
      if (foco) tabs[k].focus();
    }
    tabs.forEach(function (t, k) {
      t.onclick = function () { elegir(k, false); };
      t.onkeydown = function (e) {
        var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (d) { e.preventDefault(); elegir((k + d + tabs.length) % tabs.length, true); }
        else if (e.key === 'Home') { e.preventDefault(); elegir(0, true); }
        else if (e.key === 'End') { e.preventDefault(); elegir(tabs.length - 1, true); }
      };
    });
  });
}

function iniciarErrorDemo() {
  [].forEach.call(document.querySelectorAll('[data-error-demo]'), function (btn) {
    var salida = $(btn.dataset.errorDemo);
    btn.onclick = function () {
      salida.textContent = '';
      var e = document.createElement('div'); e.className = 'err'; e.textContent = salida.dataset.mensaje;
      var p = document.createElement('p'); p.className = 'mu'; p.textContent = salida.dataset.explicacion;
      salida.appendChild(e); salida.appendChild(p);
    };
  });
}

function iniciarConsultasDemo() {
  [].forEach.call(document.querySelectorAll('[data-consultas]'), function (g) {
    var sql = g.nextElementSibling, caja = sql.nextElementSibling;
    var botones = [].slice.call(g.querySelectorAll('button'));
    botones.forEach(function (b, k) {
      b.onclick = function () {
        botones.forEach(function (x) { x.classList.toggle('go', x === b); x.setAttribute('aria-pressed', String(x === b)); });
        sql.textContent = b.dataset.sql;
        caja.hidden = false;
        [].forEach.call(caja.querySelectorAll('table'), function (t) { t.hidden = t.dataset.q !== String(k); });
      };
    });
  });
}

function iniciarInteractivos() {
  iniciarPestanas();
  iniciarErrorDemo();
  iniciarConsultasDemo();
}
