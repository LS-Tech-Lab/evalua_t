/* Ejercicios con retroalimentación: opción múltiple, selectores, consulta escrita y lista de verificación. */
function mezclar(contenedor) {
  var hijos = [].slice.call(contenedor.children);
  hijos.sort(function () { return Math.random() - 0.5; });
  hijos.forEach(function (x) { contenedor.appendChild(x); });
}

function iniciarOpcionMultiple() {
  [].forEach.call(document.querySelectorAll('.opts[data-acierto]'), function (g) {
    var fb = g.nextElementSibling;
    mezclar(g);
    [].forEach.call(g.querySelectorAll('button'), function (b) {
      b.onclick = function () {
        if (g.dataset.hecho) return;
        var ok = !!b.dataset.ok;
        b.classList.add(ok ? 'good' : 'bad');
        if (ok) g.dataset.hecho = '1';
        fb.textContent = ok ? g.dataset.acierto : g.dataset.error;
      };
    });
  });
}

function iniciarSelectores() {
  [].forEach.call(document.querySelectorAll('[data-comprobar-selectores]'), function (btn) {
    var tabla = $(btn.dataset.comprobarSelectores);
    var fb = btn.parentNode.querySelector('.fb');
    btn.onclick = function () {
      var ok = 0, ss = tabla.querySelectorAll('select');
      [].forEach.call(ss, function (s) {
        var bien = s.value === s.dataset.a;
        s.className = s.value ? (bien ? 'good' : 'bad') : '';
        if (bien) ok++;
      });
      fb.textContent = ok === ss.length
        ? btn.dataset.ok
        : btn.dataset.parcial.replace('{ok}', ok).replace('{n}', ss.length);
    };
  });
}

function iniciarConsulta() {
  [].forEach.call(document.querySelectorAll('[data-comprobar-consulta]'), function (btn) {
    var cfg = JSON.parse(btn.dataset.config);
    var entrada = $(btn.dataset.comprobarConsulta);
    var fb = btn.parentNode.querySelector('.fb');
    btn.onclick = function () {
      var v = entrada.value.toLowerCase().replace(/\s+/g, ' ').replace(/;\s*$/, '').trim();
      if (!v) { fb.textContent = cfg.vacio; return; }
      for (var k = 0; k < cfg.reglas.length; k++) {
        if (!new RegExp(cfg.reglas[k].debe).test(v)) { fb.textContent = cfg.reglas[k].mensaje; return; }
      }
      if (new RegExp(cfg.correcta).test(v)) { fb.textContent = cfg.ok; return; }
      for (var j = 0; j < cfg.casi.length; j++) {
        if (new RegExp(cfg.casi[j].si).test(v)) { fb.textContent = cfg.casi[j].mensaje; return; }
      }
      fb.textContent = cfg.casiDefecto;
    };
  });
}

function iniciarChecklist() {
  [].forEach.call(document.querySelectorAll('[data-checklist]'), function (g) {
    var fb = g.nextElementSibling, cb = g.querySelectorAll('input');
    [].forEach.call(cb, function (c) {
      c.onchange = function () {
        var n = 0;
        [].forEach.call(cb, function (x) { if (x.checked) n++; });
        fb.textContent = n === cb.length ? g.dataset.completo : n + ' de ' + cb.length + ' comprobados';
      };
    });
  });
}

function iniciarEjercicios() {
  iniciarOpcionMultiple();
  iniciarSelectores();
  iniciarConsulta();
  iniciarChecklist();
}
