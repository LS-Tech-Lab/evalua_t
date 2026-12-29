# La guía para armar las clases

Toda clase nueva parte de esta guía. Si el contenido no cabe en las reglas, **se ajusta el contenido**, no las reglas.
Lo técnico (cómo subir o construir) está en `docs/CLASES.md` y `guia-autoria.md`.

## 1. Antes de escribir

Tener claro: universidad, materia, número y fecha de la clase, qué debe saber **hacer** el estudiante al salir, y qué se le va a evaluar.
La clase practica lo mismo que pide la evaluación, con ejemplos **distintos** a los del examen.

## 2. Orden de una clase

| # | Parte | Qué lleva |
|---|---|---|
| 1 | Portada | Universidad y logo, materia, título, docente, número y fecha, «Hoy veremos» (máximo 4 puntos numerados) |
| 2 | Arranque | Una pregunta de la vida real o un repaso de la clase anterior, para tocar y responder |
| 3 | Temas | Bloques de 2 o 3 diapositivas: explicar → ver un ejemplo → **practicar** |
| 4 | Práctica integradora | Un caso que junta todo |
| 5 | Evaluación (si toca) | Qué se evalúa, puntos, tiempo total, un ejemplo de otro tema, dónde se pierden puntos |
| 6 | Cierre | 4 o 5 ideas en una frase cada una y la fecha de lo que sigue |

- Nunca más de 3 diapositivas seguidas sin que el estudiante toque algo.
- Lo que no es obligatorio se titula «Ampliación: …».
- Tamaño recomendado: 15 a 30 diapositivas.

## 3. Cómo se escribe

- Español simple. Frases cortas. Una idea por diapositiva. El título dice la idea.
- Un término nuevo se explica la primera vez que sale.
- Explicar un concepto con: **Qué es · Ejemplo · Cuándo se usa · Ojo**.
- Si no cabe en la pantalla, se divide en dos diapositivas. No se achica la letra.
- Ejercicios **sin tiempo**. Se pueden repetir, explican por qué está bien o mal y no dan nota.
- Ejercicios numerados seguidos (1, 2, 3…). Si se inserta uno, se renumeran los demás.
- Sin botones ni notas para el docente. Sin datos de personas reales.

## 4. Elegir el componente

| Si hay que… | Usar | No usar |
|---|---|---|
| Comparar 2 o 3 cosas por varios criterios | Tabla | Párrafos |
| Presentar 3 o 4 elementos parecidos | Tarjetas | Lista larga |
| Explicar un proceso | Pasos numerados o diagrama con flechas | Tabla |
| Mostrar correcto contra incorrecto | Par «Mal escrito / Bien escrito» (✗ rojo, ✓ verde) | Solo color |
| Destacar la regla principal | Un recuadro de aviso (uno por diapositiva) | Todo en negrita |
| Practicar | Elegir opción, cazar errores, tocar para ver, completar | Escribir párrafos |

### Tablas

- Máximo 4 columnas y 6 filas. Si pasa, se divide.
- Encabezado con fondo de color; primera columna en negrita; filas alternadas suaves.
- En el teléfono cada fila se vuelve una tarjeta con el nombre de cada columna (no se desliza de lado).
- Las celdas vacías se escriben «—».

### Iconos

- Dibujos de línea (SVG) de un solo estilo. **Nunca emojis.**
- Uno por diapositiva junto al título, y solo si ayuda a entender el tema.
- Un icono nunca va solo: siempre con texto (o `aria-label` si es un botón).

## 5. Identidad por universidad

Lo de la universidad se mantiene. Lo de cada clase cambia (portada, forma de las tarjetas, color de apoyo).

### UNERMB

| Elemento | Claro | Oscuro |
|---|---|---|
| Fondo | `#f4f6fb` | `#0c1426` |
| Texto | `#102040` | `#eef2fb` |
| Marino (principal) | `#1f3b73` | `#8fb4ff` |
| Celeste (solo adorno, nunca texto) | `#43aed9` | `#43aed9` |

- Logo `public/marca/uni/unermb-claro.png` en la portada, sobre un cuadro blanco.
- Títulos en Figtree, texto en DM Sans. Formas rectas (como la cuadrícula del logo) y raya celeste bajo el título.
- Modelado de Base de Datos: el tema está en `clases-src/temas/modelado-bd.css`. **Las clases nuevas se hacen en el formato unificado** (`guia-autoria.md`).

### PSM (Santiago Mariño)

- Logo `public/marca/uni/psm-claro.png` / `psm-oscuro.png` en la portada.
- Base común: texto `#102040`, texto suave `#48566f`, tarjetas blancas, líneas `#dde3ee`, correcto `#12703a`, error `#b3261e`.

| Materia / clase | Acento claro / oscuro | Fuentes (título / texto) | Portada |
|---|---|---|---|
| Seguridad 13 | `#0b6e66` / `#4fd6c6` | Instrument Sans / Figtree | Bloque marino redondeado |
| Seguridad 14 | `#5b3fc4` / `#b3a1ff` | Bricolage Grotesque / DM Sans | Portada oscura completa |
| Gerencia 13 | `#a14a00` / `#ffb454` | DM Sans / DM Sans | Franja superior y tarjeta marino |
| Gerencia 14 | `#1b55b8` / `#7fb0ff` | Figtree / Instrument Sans | Aro decorativo |

Una clase nueva elige una combinación que **no** repita la de la clase anterior de esa materia. Para empezar, se copia el HTML de la última clase de la materia y se cambian contenido e identidad.

## 6. Medidas mínimas

- Texto del cuerpo 16 px o más en el teléfono; botones de 44 px.
- Contraste 4,5:1 en claro **y** en oscuro.
- Bien a 360 px de ancho, sin barra horizontal. En pantalla grande, sin tener que bajar.
- El color nunca es la única señal (usar también ✓, ✗ o una palabra).
- Un solo HTML de hasta 5 MB, sin conexiones; guarda la diapositiva como `#N`; `lang="es"` y metas `description`, `author`, `date`, `unidad-curricular`, `total-diapositivas`.

## 7. Revisión antes de publicar

- [ ] Sigue el orden de la sección 2 y practica lo que se evalúa
- [ ] Pasé todas las diapositivas en el teléfono y en pantalla grande
- [ ] Probé cada ejercicio respondiendo bien y mal
- [ ] Revisé el modo oscuro
- [ ] El número de diapositivas coincide con el registrado
- [ ] La abrí dentro de la plataforma con «Ver» antes de publicar
