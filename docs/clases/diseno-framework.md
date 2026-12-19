# Diseño del framework de clases interactivas

Documento para revisar **antes** de implementar.

## 1. Restricciones reales (por qué el diseño es así)

Según `api/clase.ts` y `docs/CLASES.md`:

- La plataforma entrega **un solo HTML por clase**, en un recuadro aislado (`sandbox`) con CSP `default-src 'none'`.
- No puede cargar otros archivos ni conectarse a nada. Las fuentes solo pueden ser `data:` o de `/clases-fuentes/`.
- La posición se guarda como `#N` en la dirección (`history.replaceState`); la plataforma la lee para retomar y medir el avance.
- El panel acepta un `.html` de hasta 5 MB; las URLs `clases/<archivo>.html` no deben cambiar.

Por eso el framework **no se carga en la clase**: se **une al construirla**.

## 2. Principios

1. Mismo comportamiento en todas las clases; aspecto propio en cada una: el tema de la unidad es la base y cada clase se distingue de las demás con `tema.ajustes` o un tema propio (decisión del propietario: dos clases seguidas no deben verse iguales).
2. El contenido se escribe como datos, sin tocar el runtime.
3. El resultado sigue siendo un solo HTML autocontenido.
4. Sin dependencias externas; JavaScript y CSS nativos.
5. Accesible por teclado y lector de pantalla.
6. Migración una clase a la vez; las demás no se tocan.

## 3. Arquitectura

```text
Fuente (se edita)                         Resultado (lo que sirve la plataforma)
clases-src/                               clases/<archivo>.html   (un solo archivo)
  runtime/   navegación, teclado,
             ejercicios, a11y
  estilos/   tokens, base, componentes
  temas/     un tema por unidad
  clases/    <archivo>.data.js
scripts/construir-clase.mjs  ──── une todo ────►
```

- **Runtime:** navegación, índice, atajos de teclado, modo oscuro, temporizador, ejercicios, anuncio de cambios y reporte del `#N`.
- **Temas:** variables CSS (design tokens) por unidad: color de acento, tipografía, decoración, radio y espaciado.
- **Datos:** cada clase declara metadatos, tema y secciones.

## 4. Modelo de datos de una clase

```js
export default {
  meta: { titulo, descripcion, autor, fecha, unidad: 'modelado-bd', idioma: 'es' },
  tema: { base: 'modelado-bd', ajustes: { '--acento': '#c8f31d' } },
  layout: 'slide',               // slide | card | scroll | split
  secciones: [
    { tipo: 'portada', ... },
    { tipo: 'objetivos', items: [...] },
    { tipo: 'mapa', ... },
    { tipo: 'ejercicio', formato: 'opcion-multiple', pregunta, opciones, correcta, explicacion },
    { tipo: 'practica', pasos: [...] },
    { tipo: 'si-algo-falla', items: [...] },
    { tipo: 'checklist', items: [...] },
    { tipo: 'cierre', ... }
  ]
};
```

Tipos de ejercicio iniciales: opción múltiple, verdadero/falso, campo de texto con respuesta, casillas (checklist) y ordenar pasos. Se amplían según lo que muestre la revisión en navegador (ver inventario).

## 5. Temas

| Tema | Unidad | Estado |
|---|---|---|
| `seguridad-informatica` | Seguridad Informática | tomar de `ingenieria-social` |
| `modelado-bd` | Modelado de BD | tomar de db-browser y clases-5-y-6 |
| `sistemas-i` | Sistemas I | tomar de modelos-de-proceso |
| `tia-942` | Gerencia de Cómputo | tomar de tia-942 |

Cada clase hereda su tema y puede cambiar tokens sueltos con `tema.ajustes`.

## 6. Layouts

`slide` (una diapositiva por pantalla, el actual), `card`, `scroll` y `split`. Se implementa primero `slide`, que es lo que usan las cinco clases.

## 7. Compatibilidad

- URLs `clases/<archivo>.html`: sin cambios.
- `scripts/preparar-clase.mjs` y la subida desde el panel: sin cambios (el resultado cumple sus reglas: `#N`, sin recursos externos).
- Clave del tema: una sola, `clase-tema`; el runtime lee también `tema` y `bd56-theme` para no perder la preferencia.
- Dentro de la plataforma el tema viene por `postMessage` y `data-theme`; el runtime lo respeta.

## 8. Migración

1. Construir el runtime y el tema de una clase piloto (**db-browser**, la más completa y estática).
2. Comparar en navegador la versión generada contra la actual.
3. Migrar las demás de una en una; cada una conserva su contenido.
4. Mientras una clase no se migre, su archivo actual sigue sirviéndose igual.

## 9. Riesgos

| Riesgo | Mitigación |
|---|---|
| La versión generada se ve distinta | Comparar con la clase actual antes de reemplazar |
| Se pierde el avance de estudiantes | No cambia la lógica del `#N` |
| Sin entorno local para construir | Se entrega el HTML ya generado dentro del zip |
| Crece el peso del archivo | El límite es 5 MB; hoy la mayor pesa 282 KB |
| Regresión de accesibilidad | Pruebas automáticas (ver abajo) |

## 10. Pruebas (decisión pendiente)

Hoy las pruebas del repo son scripts de node (`npm run test:*`), y no hay Playwright en `package.json`.

- **Opción A (propuesta):** pruebas de node que comprueban cada HTML generado (metadatos, `lang`, `#N`, sin recursos externos, roles y nombres accesibles).
- **Opción B:** agregar Playwright como dependencia de desarrollo para probar navegación y ejercicios en navegador.

## 11. Decisiones del propietario

| Decisión | Resultado |
|---|---|
| Arquitectura | Aprobada: un solo HTML generado por clase |
| Pruebas | Aprobada la opción A: scripts de node (`npm run test:clases`) |
| Carpeta fuente | Aprobada: `clases-src/` |
| Clase piloto | Aprobada: `modelado-bd-clase-db-browser` (migrada) |

## 12. Estado de la implementación

- Hecho: runtime (navegación, teclado, índice, tema, anuncios, ejercicios, pestañas, demostraciones), estilos, tema `modelado-bd`, constructor, prueba y clase piloto.
- Pendiente: migrar las otras 4 clases (cada una trae su tema), temporizador, layouts `card`/`scroll`/`split`, y las decisiones de la sección 13.

## 13. Decisiones nuevas

1. **Borde de los controles.** En el tema `modelado-bd` el borde de botones, listas y campos (`--ln`) tiene contraste 1,3 a 1,5 con el fondo; el criterio WCAG 1.4.11 pide 3:1 para identificar campos. No se cambió para no alterar el diseño. Propuesta: usar `--mu` (5,5:1) en `select`, campos de texto y casillas.
2. **Fuentes sin conexión.** La clase pide `/clases-fuentes/fuentes.css` (como `preparar-clase`). Abierta fuera de la plataforma usa las fuentes del sistema.
3. **Progreso de la lista de verificación.** No se guarda al recargar (la plataforma solo guarda la diapositiva). Se puede agregar si se desea.
