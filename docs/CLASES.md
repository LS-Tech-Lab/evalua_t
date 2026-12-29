# Clases interactivas dentro de cada curso

Cada curso puede tener clases interactivas (archivos HTML de una sola pieza, como las diapositivas de Seguridad Informática o de Modelado de Bases de Datos).
Cada clase **conserva su propio diseño**; la plataforma le pone un marco (volver al curso, título, avance y pantalla completa).

- **Estudiante:** entra a «Mis cursos» → toca el curso → ve las clases publicadas. Retoma donde se quedó y se marca «Completada» al llegar a la última diapositiva.
- **Docente:** en el curso, sección «Clases»: las ve todas (publicadas u ocultas), las abre, las publica u oculta y ve cuántos estudiantes la empezaron y la completaron.
- Solo ven una clase los estudiantes con **matrícula activa en ese curso** y solo si está **publicada**.

## Cómo funciona (por dentro)

1. El archivo de la clase vive en `clases/<nombre>.html` del repositorio. **No** está en `public/`, así que nadie lo descarga directo.
2. Al abrir una clase, el estudiante pide un **pase** a `estudiante-examen` (`/clase-pase`); la base comprueba matrícula y publicación. El docente lo pide a `admin-evaluaciones` (`clase_pase`).
3. El pase es un texto firmado (HMAC con `CLASES_SECRETO`) que vale 4 horas y nombra una sola clase.
4. La función de Vercel `api/clase.ts` verifica la firma y entrega ese HTML con **reglas de seguridad propias**: recuadro aislado (`sandbox`), sin conexiones a ningún servidor, sin acceso a la cookie ni al almacenamiento de la plataforma. Le inyecta (a) un almacenamiento en memoria, porque el recuadro aislado no tiene `localStorage`, y (b) un «puente» que avisa la diapositiva actual.
5. La plataforma guarda el avance con `/clase-avance` (cada ~2,5 s de calma y al salir). El docente no guarda avance.

## Activarlo (una sola vez)

1. Aplicar la migración `0018_clases_interactivas.sql` (pasar antes `supabase/tests/clases.sql`).
2. Crear el secreto **`CLASES_SECRETO`** con el **mismo valor** en dos lugares: secretos de las funciones de Supabase y variables de entorno de Vercel (Production). Debe tener 32 caracteres o más; por ejemplo: `openssl rand -base64 48`.
3. Redesplegar `estudiante-examen` y `admin-evaluaciones` (subir también `_shared/`, que ahora incluye `pase.ts`).
4. Subir los archivos a `main` (Vercel despliega `api/clase.ts`, `clases/` y las fuentes de `public/clases-fuentes/`).
5. Registrar las clases en la base (más abajo) y publicarlas desde el curso.

Si falta `CLASES_SECRETO` en cualquiera de los dos lados, la clase no abre y el mensaje lo dice.

## Agregar una clase nueva (desde el panel, sin tocar el repositorio)

1. En el curso, sección «Clases», pulsa **«+ Agregar clase»** y elige el archivo `.html` (máximo 5 MB).
2. La página lo prepara sola (quita fuentes de Google, agrega `viewport`, etc.), detecta el título, el **número de diapositivas** y el **resumen** y avisa si algo no cumple (por ejemplo, recursos externos). Puedes corregir los tres. Cómo los detecta: el número, de `<meta name="total-diapositivas" content="N">` (la propia clase lo declara; es lo que deben usar las que arman sus diapositivas por JavaScript), si no de las `<section class="s">` del formato unificado y si no de las marcas `class="slide"`; el resumen, de `<meta name="description">`.
3. «Guardar clase»: el archivo se sube al almacenamiento privado (bucket `clases`, ruta `<universidad>/<archivo>.html`) y la clase nace **oculta**. Ábrela con «Ver» para revisarla y publícala.

Por dentro: `admin-evaluaciones` (`clase_subida` → URL de subida firmada; `clase_registrar` → comprueba el archivo y llama a `registrar_clase`, migración 0031) y, al abrir, `api/clase.ts` busca primero `clases/<archivo>.html` del repositorio y, si no existe, lo pide a la función `clase-archivo` (valida el pase con `CLASES_SECRETO`). Las clases ya subidas al repositorio siguen funcionando igual.

**Borrar:** cada clase tiene su botón «Borrar» (con confirmación). Borra la clase, el avance de los estudiantes en ella y, si estaba en el almacén, su archivo; queda anotado en la auditoría (migración 0032, acción `clase_borrar` de `admin-evaluaciones`). Una clase que viene del repositorio se borra de la lista, pero su archivo en `clases/` se queda (se quita por Git). Para que los estudiantes solo dejen de verla, mejor «Ocultar».

**Reemplazar:** cada clase tiene su botón «Reemplazar» para corregirla sin borrarla. Eliges el HTML nuevo, la página lo prepara igual que al agregar (y sugiere el número de diapositivas) y la clase conserva su id, su lugar en la lista, si está publicada u oculta y el avance de los estudiantes. Si cambia el número de diapositivas, el avance se ajusta: nunca queda por encima del nuevo total y quien ya había llegado al nuevo final figura como que la completó (quien la completó antes no la pierde). El archivo anterior se quita del almacén y queda anotado en la auditoría (migración 0039, función `reemplazar_clase`, acción `clase_reemplazar` de `admin-evaluaciones`). Los estudiantes que ya la tenían abierta ven el archivo nuevo al volver a abrirla; si la clase está publicada, avísales. Prueba: `supabase/tests/clases_reemplazar.sql`.

Límites: si una clase no declara su total ni trae marcas, el número se escribe a mano. Despliegue: migración 0031 → `clase-archivo` (`--no-verify-jwt`, con `_shared/`) → migración 0039 → `admin-evaluaciones` (con JWT, con `_shared/`) → fusionar el PR web. Pruebas: `supabase/tests/clases_subida.sql`, `npm run test:pase`, `npm run test:preparar`.

## Agregar una clase por el repositorio (método anterior)

1. Preparar el archivo (quita las fuentes de Google, agrega `viewport` y, si hace falta, el guardado de la diapositiva en la dirección):
   `node scripts/preparar-clase.mjs "Mi clase.html" nombre-de-la-clase`
   El nombre solo lleva minúsculas, números y guiones. Genera `clases/nombre-de-la-clase.html`. **Lee el aviso que imprime**: si dice «ATENCIÓN», esa clase no guarda su diapositiva en la dirección y su avance no funcionará.
2. Contar sus diapositivas (se escribe en `total_diapositivas`).
3. Subir `clases/nombre-de-la-clase.html` a `main` y registrar la clase (SQL más abajo). Nace **oculta**; se publica desde el curso.

### Lo que debe cumplir una clase

- Un solo archivo HTML (estilos y scripts adentro; las imágenes como `data:`).
- Guardar la diapositiva actual en la dirección como `#N` (por ejemplo `history.replaceState(null,'','#'+n)`) y leerla al abrir.
- No conectarse a nada (no `fetch`, ni CDN, ni fuentes externas): el recuadro lo bloquea. Las fuentes deben ir dentro del archivo o ser de `public/clases-fuentes/` (Bricolage Grotesque, DM Sans, Instrument Sans, Figtree y JetBrains Mono).
- Funcionar con las flechas del teclado y verse bien en pantallas de 360 px.
- Los enlaces externos llevan `target="_blank"` y se abren aparte.

### Cada clase, un diseño distinto

> La guía completa (contenido, componentes y colores por universidad) está en `docs/clases/guia-diseno.md`.

Dos clases seguidas **no deben verse iguales**: el mismo molde clase tras clase aburre al estudiante. Al crear una clase nueva se elige una identidad visual propia y se cambia de verdad, no solo el color:

- **Paleta** (clara y oscura): fondos, color de acento y color de cada elemento.
- **Tipografía**: familia de los títulos y de las etiquetas (entre las permitidas arriba y las del sistema, como Georgia o Courier New).
- **Forma y fondo**: esquinas, bordes, sombras y el fondo de la página (cuadrícula, papel rayado, rayas, etc.).
- **Portada y títulos**: cómo se ve la primera diapositiva y el encabezado de cada una.

Lo que **no** cambia: el contenido pedagógico, los ejercicios, el avance con `#N` y las reglas de la lista anterior (una clase vistosa pero que se rompe en el celular no sirve). Antes de entregarla, comprobar los dos temas (claro y oscuro) y la pantalla de 360 px.

### Mínimos de calidad de cualquier diseño

Un diseño moderno no debe costar accesibilidad. Toda clase cumple, en claro y en oscuro:

- **Contraste** de al menos 4,5:1 entre el texto y su fondo (incluidos los colores de acento usados como texto).
- **Foco visible** con el teclado (`:focus-visible`) y botones con `aria-label` si solo llevan un ícono.
- **Táctil**: objetivos de al menos 44 px en el celular, incluidos los desplegables, y texto de 16 px o más en el cuerpo.
- **Movimiento suave**: transiciones de 150 a 400 ms con `transform` y `opacity`, y todo apagado con `prefers-reduced-motion`.
- **Tipografía legible**: interlineado cercano a 1,5, `text-wrap: balance` en los títulos y cifras tabulares en el reloj y los contadores.
- **Teclado común**: ← → y Espacio, además de Inicio, Fin, AvPág y RePág; el cambio de diapositiva se anuncia con `aria-live`.
- **Metadatos**: `lang="es"` y las metas `description`, `author`, `date` y `unidad-curricular`.

Con el formato unificado (`clases-src/`): el tema de la unidad es la base, y cada clase cambia `tema.ajustes` y `tema.ajustesOscuro` (o crea un tema propio) hasta que no se parezca a las demás de su unidad. El **comportamiento** sí es igual en todas.

Antes de elegir, mirar las clases ya existentes en `clases/` y evitar repetir su look. Ejemplos de identidades ya usadas en Gerencia de Cómputo: tablero de riesgo neobrutalista (amarillo y negro, cinta de precaución), cuaderno de bitácora (papel rayado, serif, nota adhesiva) y plano técnico (cuadrícula azul, líneas finas).

## Registrar las clases (SQL)

Ejecutar con el editor SQL de Supabase. Las filas nacen ocultas (`publicada = false`).

```sql
-- Gerencia de Cómputo (PSM) · Estándar TIA-942
insert into public.clase (universidad_id, curso_id, titulo, resumen, archivo, total_diapositivas, color, orden)
select c.universidad_id, c.id, 'Estándar TIA-942 y centro de cómputo', 'Niveles de disponibilidad, cableado, energía y enfriamiento.',
       'tia-942-centro-de-computo', 30, '#c6f135', 1
from public.curso c join public.universidad u on u.id = c.universidad_id
where u.sigla = 'PSM' and c.codigo = 'GEC-2026-2';

-- Modelado de Base de Datos (UNERMB) · Clases 5 y 6
insert into public.clase (universidad_id, curso_id, titulo, resumen, archivo, total_diapositivas, color, orden)
select c.universidad_id, c.id, 'Clases 5 y 6: modelado de bases de datos', 'Del modelo entidad-relación a tablas, claves y normalización.',
       'modelado-bd-clases-5-y-6', 23, '#c8f31d', 1
from public.curso c join public.universidad u on u.id = c.universidad_id
where u.sigla = 'UNERMB' and c.codigo = 'Mod2026-3';

-- Modelado de Base de Datos (UNERMB) · Clase de cierre: DB Browser con la Papelería
insert into public.clase (universidad_id, curso_id, titulo, resumen, archivo, total_diapositivas, color, orden)
select c.universidad_id, c.id, 'Clase de cierre: DB Browser con la Papelería', 'Guía paso a paso para hacer el taller solo: tablas con claves, datos, consultas, ejercicios con respuesta y revisión final.',
       'modelado-bd-clase-db-browser', 34, '#c8f31d', 2
from public.curso c join public.universidad u on u.id = c.universidad_id
where u.sigla = 'UNERMB' and c.codigo = 'Mod2026-3';

-- Cuando existan los cursos de Seguridad Informática y de Sistemas I, ajustar sigla y código y ejecutar:
-- insert into public.clase (universidad_id, curso_id, titulo, resumen, archivo, total_diapositivas, color, orden)
-- select c.universidad_id, c.id, 'Ingeniería social', 'Fraude electrónico, ingeniería social y análisis de vulnerabilidades.',
--        'ingenieria-social', 41, '#c4ee2e', 1
-- from public.curso c join public.universidad u on u.id = c.universidad_id where u.sigla = '<SIGLA>' and c.codigo = '<CODIGO-DEL-CURSO>';
--
-- insert into public.clase (universidad_id, curso_id, titulo, resumen, archivo, total_diapositivas, color, orden)
-- select c.universidad_id, c.id, 'Modelos de proceso y requerimientos', 'Modelos de proceso de software y cómo levantar requerimientos.',
--        'modelos-de-proceso-y-requerimientos', 23, '#d4ff2a', 1
-- from public.curso c join public.universidad u on u.id = c.universidad_id where u.sigla = '<SIGLA>' and c.codigo = '<CODIGO-DEL-CURSO>';
```

El color de cada clase es su acento (se ve en la tarjeta y en la línea de avance del marco).

## El visor en el teléfono
- En pantallas de hasta 640 px la barra de la plataforma es más compacta (sin contador, el título en dos líneas) y se **esconde sola** cuando el estudiante pasa de diapositiva; queda una tira fina arriba para volver a mostrarla. El botón con flecha hacia arriba de la barra también la esconde.
- El tema claro/oscuro de la plataforma se envía a la clase (`postMessage` `{plataforma:'tema', valor:'dark'|'light'}`); el puente de `api/clase.ts` lo aplica como `data-theme` en `<html>`. Las clases que usen otro mecanismo no cambian, y no pasa nada.
- La primera vez, en vertical, se avisa que algunas diapositivas se ven mejor en horizontal (se guarda en `localStorage` si se cierra el aviso).

## Pruebas

```
npm run test:pase                                  # pase firmado, función de Vercel y que sus copias coincidan
psql -v ON_ERROR_STOP=1 -f supabase/tests/clases.sql   # SQL: quién ve qué, aislamiento, avance, permisos (39 comprobaciones)
```

## Límites de esta primera versión

- Las clases se agregan subiendo archivos al repositorio y registrándolas con SQL; todavía no hay botón para subirlas desde el panel.
- El avance se mide por la diapositiva más lejana que vio el estudiante, no por tiempo de lectura.
- Un pase compartido sirve hasta 4 horas para esa clase.
- En pantalla completa de iPhone (Safari) el botón no aparece: ese navegador no la permite para este tipo de recuadro.
