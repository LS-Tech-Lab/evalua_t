// Componentes de la clase: convierten datos en HTML (se ejecuta al construir, no en el navegador).
// Todo texto se escapa; solo existe esta marcación sencilla dentro de los textos:
//   **negrita**   `código`   [[clases|texto]] (por ejemplo [[ck k|clave primaria]])   salto de línea con \n si el bloque lo permite

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

/** Texto con marcación sencilla → HTML seguro. */
export function t(s, { br = false } = {}) {
  const partes = String(s).split('`');
  if (partes.length % 2 === 0) throw new Error(`Hay una comilla invertida (\`) sin cerrar en: ${s}`);
  return partes
    .map((p, i) => {
      if (i % 2) return `<code>${esc(p)}</code>`;
      let h = esc(p)
        .replace(/\[\[([a-z0-9 ]+)\|(.+?)\]\]/g, '<span class="$1">$2</span>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      if (br) h = h.replace(/\n/g, '<br>');
      return h;
    })
    .join('');
}

/** El mismo texto sin marcación (para el índice y para anunciar). */
export const plano = (s) =>
  String(s).replace(/`/g, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[\[[a-z0-9 ]+\|(.+?)\]\]/g, '$1');

const TITULO_TARJETA = { '': 'tb', d: 'dt', c: 'ck', q: 'cs', no: 'no', neutro: '' };
const requerido = (b, campos, donde) => {
  for (const c of campos) if (b[c] === undefined || b[c] === '') throw new Error(`${donde}: al bloque «${b.b}» le falta «${c}».`);
};

const BLOQUES = {
  p: (b) => `<p${b.mu ? ' class="mu"' : ''}>${t(b.t)}</p>`,

  tarjetas: (b) =>
    `<div class="row">${b.items
      .map((it) => {
        const color = it.color ?? '';
        const mod = color && color !== 'neutro' ? ' ' + color : '';
        const cab = `${it.tituloMono ? 'm ' : ''}k${TITULO_TARJETA[color] ? ' ' + TITULO_TARJETA[color] : ''}`;
        const cuerpo = it.mono
          ? `<p class="m">${t(it.mono, { br: true })}</p>`
          : it.texto
            ? `<p class="mu">${t(it.texto)}</p>`
            : '';
        const ej = it.ejemplo ? `<p class="m">${t(it.ejemplo)}</p>` : '';
        return `<div class="card${mod}"><p class="${cab}">${t(it.titulo)}</p>${cuerpo}${ej}</div>`;
      })
      .join('')}</div>`,

  pasos: (b) => `<ol class="pasos">${b.items.map((x) => `<li><span>${t(x)}</span></li>`).join('')}</ol>`,

  tabla: (b, ctx, donde) => {
    requerido(b, ['desc', 'cabecera', 'filas'], donde);
    const mono = new Set(b.mono ?? []);
    const celda = (c, j) => {
      const o = typeof c === 'object' && c !== null ? c : { t: c };
      const clases = [mono.has(j) ? 'm' : '', o.c ?? ''].filter(Boolean).join(' ');
      return `<td${clases ? ` class="${clases}"` : ''}>${t(o.t ?? '')}</td>`;
    };
    return (
      `<div class="tw" role="region" tabindex="0" aria-label="${esc(b.desc)}"><table${b.variante ? ` class="${b.variante}"` : ''}>` +
      `<caption class="sr">${esc(b.desc)}</caption>` +
      `<thead><tr>${b.cabecera.map((h) => `<th scope="col">${t(h)}</th>`).join('')}</tr></thead>` +
      `<tbody>${b.filas.map((f) => `<tr>${f.map(celda).join('')}</tr>`).join('')}</tbody></table></div>`
    );
  },

  ver: (b) =>
    `<div class="ver"><p><span class="tag v">Debes ver</span> ${t(b.t)}</p>${b.extra ? `<p class="m">${t(b.extra)}</p>` : ''}</div>`,

  nota: (b) => `<div class="nota"><p>${t(b.t)}</p></div>`,

  codigo: (b) => `<pre>${t(b.t)}</pre>`,

  pestanas: (b, ctx, donde) => {
    requerido(b, ['desc', 'tabs'], donde);
    const n = ctx.id('pest');
    const botones = b.tabs
      .map(
        (x, k) =>
          `<button type="button" role="tab" id="${n}-t${k}" aria-controls="${n}-p${k}" aria-selected="${k === 0}" tabindex="${k === 0 ? 0 : -1}">${t(x.titulo)}</button>`,
      )
      .join('');
    const paneles = b.tabs
      .map((x, k) => `<div class="cuerpo" role="tabpanel" id="${n}-p${k}" aria-labelledby="${n}-t${k}" tabindex="0"${k === 0 ? '' : ' hidden'}>${t(x.texto)}</div>`)
      .join('');
    return `<div class="mock"><div class="tabs" role="tablist" aria-label="${esc(b.desc)}">${botones}</div>${paneles}</div>`;
  },

  'opcion-multiple': (b, ctx, donde) => {
    requerido(b, ['opciones', 'acierto', 'error'], donde);
    const buenas = b.opciones.filter((o) => o.ok).length;
    if (buenas !== 1) throw new Error(`${donde}: una opción múltiple necesita exactamente 1 opción correcta (tiene ${buenas}).`);
    return (
      `<div class="opts" role="group" aria-label="Opciones de respuesta" data-acierto="${esc(b.acierto)}" data-error="${esc(b.error)}">` +
      b.opciones.map((o) => `<button type="button"${o.mono ? ' class="m"' : ''}${o.ok ? ' data-ok="1"' : ''}>${esc(o.t)}</button>`).join('') +
      `</div><p class="fb" aria-live="polite"></p>`
    );
  },

  selectores: (b, ctx, donde) => {
    requerido(b, ['desc', 'columnas', 'filas', 'opciones', 'ok', 'parcial'], donde);
    const id = ctx.id('sel');
    const filas = b.filas
      .map((f) => {
        if (!b.opciones.includes(f.correcta)) throw new Error(`${donde}: la respuesta «${f.correcta}» no está en las opciones.`);
        const opts = b.opciones.map((o) => `<option>${esc(o)}</option>`).join('');
        return `<tr><td>${t(f.etiqueta)}</td><td><select data-a="${esc(f.correcta)}" aria-label="${esc(f.aria ?? 'Respuesta para ' + plano(f.etiqueta))}"><option value="">Elige</option>${opts}</select></td></tr>`;
      })
      .join('');
    return (
      `<div class="tw" role="region" tabindex="0" aria-label="${esc(b.desc)}"><table id="${id}"><caption class="sr">${esc(b.desc)}</caption>` +
      `<thead><tr>${b.columnas.map((c) => `<th scope="col">${t(c)}</th>`).join('')}</tr></thead><tbody>${filas}</tbody></table></div>` +
      `<div class="row"><button type="button" class="go" data-comprobar-selectores="${id}" data-ok="${esc(b.ok)}" data-parcial="${esc(b.parcial)}">Comprobar</button><span class="fb" aria-live="polite"></span></div>`
    );
  },

  consulta: (b, ctx, donde) => {
    requerido(b, ['aria', 'vacio', 'reglas', 'correcta', 'ok', 'casi', 'casiDefecto'], donde);
    const id = ctx.id('consulta');
    const cfg = { vacio: b.vacio, reglas: b.reglas, correcta: b.correcta, ok: b.ok, casi: b.casi, casiDefecto: b.casiDefecto };
    for (const r of [...b.reglas.map((x) => x.debe), b.correcta, ...b.casi.map((x) => x.si)]) new RegExp(r); // falla al construir si una expresión está mal
    return (
      `<input type="text" id="${id}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${esc(b.aria)}" placeholder="${esc(b.placeholder ?? '')}">` +
      `<div class="row"><button type="button" class="go" data-comprobar-consulta="${id}" data-config="${esc(JSON.stringify(cfg))}">Comprobar</button><span class="fb" aria-live="polite"></span></div>`
    );
  },

  'demo-error': (b, ctx, donde) => {
    requerido(b, ['boton', 'mensaje', 'explicacion'], donde);
    const id = ctx.id('error');
    return (
      `<div class="row"><button type="button" class="go" data-error-demo="${id}">${t(b.boton)}</button></div>` +
      `<div id="${id}" aria-live="polite" data-mensaje="${esc(b.mensaje)}" data-explicacion="${esc(b.explicacion)}"></div>`
    );
  },

  'demo-consultas': (b, ctx, donde) => {
    requerido(b, ['desc', 'botones'], donde);
    const botones = b.botones.map((x, k) => `<button type="button" aria-pressed="false" data-sql="${esc(x.sql)}">${esc(x.etiqueta)}</button>`).join('');
    const tablas = b.botones
      .map(
        (x, k) =>
          `<table class="q" data-q="${k}" hidden><caption class="sr">${esc(x.sql)}</caption><thead><tr>${x.columnas.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>` +
          `<tbody>${x.filas.map((f) => `<tr>${f.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`,
      )
      .join('');
    return (
      `<div class="row" role="group" aria-label="${esc(b.desc)}" data-consultas>${botones}</div>` +
      `<pre aria-live="polite">${esc(b.vacio ?? 'Elige una consulta')}</pre>` +
      `<div class="tw" role="region" tabindex="0" aria-label="Resultado de la consulta" hidden>${tablas}</div>`
    );
  },

  checklist: (b, ctx, donde) => {
    requerido(b, ['items', 'completo'], donde);
    return (
      (b.intro ? `<p class="mu">${t(b.intro)}</p>` : '') +
      `<div class="opts lista" role="group" aria-label="Lista de verificación" data-checklist data-completo="${esc(b.completo)}">` +
      b.items.map((x) => `<label class="chk"><input type="checkbox"><span>${t(x)}</span></label>`).join('') +
      `</div><p class="fb" aria-live="polite">0 de ${b.items.length} comprobados</p>`
    );
  },
};

export const TIPOS_DE_BLOQUE = Object.keys(BLOQUES);

/**
 * Convierte una sección en una diapositiva.
 * tipo: portada | diapositiva | ejercicio | practica   (rol: etiqueta semántica opcional: objetivos, mapa, si-algo-falla, checklist, cierre…)
 */
export function diapositiva(s, n, ctx) {
  const donde = `Diapositiva ${n}`;
  const id = `d${n}`;
  const rol = s.rol ? ` data-rol="${esc(s.rol)}"` : '';
  const abre = `<section class="s${n === 1 ? ' on' : ''}" id="${id}" aria-labelledby="t${n}"${rol}>`;
  if (s.tipo === 'portada') {
    requerido(s, ['unidad', 'titulo'], donde);
    return `${abre}<p class="mu">${t(s.unidad)}</p><h1 id="t${n}">${t(s.titulo)}</h1>${s.autor ? `<p class="mu">${t(s.autor)}</p>` : ''}${s.texto ? `<p>${t(s.texto)}</p>` : ''}</section>`;
  }
  requerido(s, ['titulo', 'bloques'], donde);
  let etiqueta = '';
  if (s.tipo === 'ejercicio') etiqueta = `<span class="tag">Ejercicio ${ctx.ejercicio}</span>`;
  else if (s.tipo === 'practica') etiqueta = `<span class="tag p">Tu práctica ${ctx.practica} de ${ctx.practicas}</span>`;
  else if (s.tipo !== 'diapositiva') throw new Error(`${donde}: tipo «${s.tipo}» desconocido (portada, diapositiva, ejercicio o practica).`);
  const h = `<h2 id="t${n}"${s.color ? ` class="${esc(s.color)}"` : ''}>${t(s.titulo)}</h2>`;
  const cuerpo = s.bloques
    .map((b) => {
      const f = BLOQUES[b.b];
      if (!f) throw new Error(`${donde}: bloque «${b.b}» desconocido. Disponibles: ${TIPOS_DE_BLOQUE.join(', ')}.`);
      return f(b, ctx, donde);
    })
    .join('\n');
  return `${abre}${etiqueta}${h}\n${cuerpo}</section>`;
}
