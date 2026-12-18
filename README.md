# Evalúa-T — evaluación inteligente (exámenes y talleres) — Hitos 1 a 6

Base del MVP: dos universidades aisladas en una misma instalación, acceso del docente (correo + clave + 2FA), acceso del estudiante (cédula + código), cursos, estudiantes (manual y CSV) y manejo de códigos. El hito 2 agrega banco de preguntas y exámenes en línea (ver abajo). Los talleres llegan en el hito 3.

## Documentación

| Tema | Archivo |
|---|---|
| Mapa del código y arquitectura | [`docs/arquitectura.md`](docs/arquitectura.md) |
| Cómo correr las pruebas (TypeScript y SQL) | [`docs/testing.md`](docs/testing.md) |
| Edge Functions: quién las llama y cómo se autentican (`--no-verify-jwt`) | [`docs/seguridad/edge-functions-auth.md`](docs/seguridad/edge-functions-auth.md) |
| Secretos: dónde viven, qué no se sube, rotación y checklist | [`docs/seguridad/secretos.md`](docs/seguridad/secretos.md) |
| Límites de intentos y bloqueos | [`docs/seguridad/rate-limiting.md`](docs/seguridad/rate-limiting.md) |
| Rotación de `CEDULA_KEY` (con doble clave; `PEPPER` aún no) | [`docs/seguridad/rotacion-cedula-key.md`](docs/seguridad/rotacion-cedula-key.md) |
| Auditoría: consulta y exportación | [`docs/auditoria.md`](docs/auditoria.md) |
| Reglas para quien continúe el trabajo | [`CLAUDE.md`](CLAUDE.md) |
| Estado de los hitos | [`docs/ESTADO.md`](docs/ESTADO.md) |

## Qué incluye

| Parte | Dónde |
|---|---|
| Tablas, claves compuestas por universidad, RLS, auditoría de solo inserción | `supabase/migrations/0001_hito1_base.sql` |
| Funciones atómicas del servidor (sesiones, bloqueo, códigos, listados) | `supabase/migrations/0002_funciones_servidor.sql` |
| Ingreso del estudiante (`/login`, `/me`, `/logout`) | `supabase/functions/estudiante-auth` |
| Administración de estudiantes y códigos | `supabase/functions/admin-estudiantes` |
| Cifrado de cédula, Argon2id, códigos, tokens | `supabase/functions/_shared/seguridad.ts` |
| App del docente y del estudiante | `src/` |
| Banco de preguntas, evaluaciones, intentos, autocorrección (hito 2) | `supabase/migrations/0003_hito2_examenes.sql` |
| Examen del estudiante (`/listar`, `/iniciar`, `/intento`, `/guardar`, `/enviar`) | `supabase/functions/estudiante-examen` |
| Pruebas | `supabase/tests/*.sql` (todas juntas: `npm run test:sql`, ver `scripts/probar-sql.sh`), `tests/*.test.ts` |

## Puesta en marcha (una sola vez)

1. **Proyecto Supabase.** Créalo en la región más cercana (por ejemplo São Paulo).
2. **Base de datos.** En el SQL Editor ejecuta, en orden: `0001_hito1_base.sql`, `0002_funciones_servidor.sql` y `seed.sql` (cambia los nombres de las universidades si quieres).
3. **Docente.** En *Authentication → Users* crea tu usuario con correo y clave. Luego en el SQL Editor: `select public.bootstrap_docente('<tu-id>', 'Tu nombre', 'tu@correo.com');`
4. **Auth.** En *Authentication → Providers* desactiva el registro público (*Allow new users to sign up*) y confirma que MFA/TOTP está activado.
5. **Secretos de las funciones:**
   ```bash
   supabase secrets set CEDULA_KEY="$(openssl rand -base64 32)"
   supabase secrets set PEPPER="$(openssl rand -base64 48)"
   supabase secrets set ORIGENES_PERMITIDOS="https://tu-app.vercel.app,http://localhost:5173"
   ```
   **Guarda `CEDULA_KEY` y `PEPPER` en un lugar seguro, fuera del proyecto.** Sin ellos no se pueden leer las cédulas guardadas ni buscar estudiantes.
   **No cambies esos dos valores «de golpe» en producción:** dejarías ilegibles las cédulas o sin ingreso a los estudiantes. `CEDULA_KEY` se rota con el procedimiento de doble clave de la guía; `PEPPER` todavía no se puede rotar. Guía completa: [`docs/seguridad/secretos.md`](docs/seguridad/secretos.md) y [`docs/seguridad/rotacion-cedula-key.md`](docs/seguridad/rotacion-cedula-key.md).
> ⚠️ **`--no-verify-jwt`:** `estudiante-auth`, `estudiante-examen`, `verificar-publico` y `clase-archivo` se despliegan **sin** la verificación de JWT de Supabase porque el estudiante no tiene cuenta; su autenticación (cookie de sesión o pase firmado) se valida **dentro** de la función. Las del docente (`admin-estudiantes`, `admin-evaluaciones`, `ia-preguntas`) **sí** llevan JWT. No quites ni añadas la bandera sin leer [`docs/seguridad/edge-functions-auth.md`](docs/seguridad/edge-functions-auth.md); `supabase/config.toml` ya declara el valor de cada una.

6. **Funciones:** `supabase functions deploy estudiante-auth --no-verify-jwt`, `supabase functions deploy estudiante-examen --no-verify-jwt` y `supabase functions deploy admin-estudiantes`.
6b. **Hito 2.** Ejecuta también `0003_hito2_examenes.sql`. Los intentos vencidos se cierran solos al abrirlos o enviarlos; si tu proyecto tiene `pg_cron`, la migración programa además un cierre cada minuto (si no lo tiene, ese paso se omite sin error).
6c. **Hito 3.** Ejecuta `0004_fijar_search_path.sql` y `0005_hito3_talleres_notas.sql` (crea también el almacenamiento privado `entregas`). Despliega `supabase functions deploy admin-evaluaciones` y vuelve a desplegar `estudiante-examen --no-verify-jwt` y `estudiante-auth --no-verify-jwt`.
7. **App.** Copia `.env.example` a `.env.local`, completa los dos valores y ejecuta `npm install && npm run dev`. Para publicar, cambia la URL en `vercel.json` por la de tu proyecto y despliega en Vercel con las dos variables `VITE_*`.

## Hito 2: cómo se usa

**Docente:** *Banco de preguntas* (opción múltiple, verdadero/falso, respuesta corta, ensayo) → *Evaluaciones* → crea una en borrador, agrega preguntas del banco (se **copian**: editar el banco después no cambia el examen), define ventana de apertura/cierre, tiempo límite e intentos → publícala. Una evaluación publicada ya no se edita; para cambiarla hay que despublicarla. Los ensayos se califican en *Calificar*; la nota queda vacía mientras haya ensayos pendientes.

**Estudiante:** *Mis evaluaciones* → Comenzar. Una pregunta por pantalla, autoguardado cada 3 s tras cambiar, temporizador que sigue el reloj del servidor, y envío automático al llegar a 0. Si cierra el navegador, el tiempo sigue corriendo y puede continuar con el mismo intento.

## Hito 3: cómo se usa

**Taller (entrega de archivos):** en *Evaluaciones* elige tipo *Taller*. Define cuántos archivos (1 a 5) y el tamaño máximo por archivo (1 a 25 MB), las fechas y la nota máxima, y publícalo. Al publicar, cada estudiante del curso recibe un **aviso dentro de la plataforma**. Tipos permitidos: PDF, Word, Excel, PowerPoint, OpenDocument, TXT, CSV, PNG, JPG y ZIP. El estudiante sube y puede quitar archivos mientras el taller esté abierto y no esté calificado. En *Entregas* descargas cada archivo (enlace que dura 60 segundos) y pones nota y comentario.

**Publicar notas:** en el examen o taller publicado aparece el panel *Notas*. El examen solo permite publicar después de su cierre y sin ensayos pendientes; el taller, sin entregas sin calificar. Los estudiantes reciben un aviso y ven la nota en *Mis notas*. Puedes marcar que vean también sus respuestas y el puntaje por pregunta (nunca la respuesta correcta). *Ocultar notas* las retira.

**Reportes:** *Reporte* muestra estado y nota de cada estudiante (no presentó, por calificar, calificado), el promedio y, en exámenes, el porcentaje de aciertos por pregunta. *Exportar a CSV* abre en Excel con tildes correctas e incluye la cédula completa (la descarga queda en la auditoría).

## Hito 4: plantillas con números propios por estudiante

Una plantilla es un examen con variables que se sortean por estudiante (por ejemplo, cuántos servidores tiene su caso), un grupo de preguntas del que se toman solo algunas, y preguntas cuya respuesta correcta se calcula con una fórmula. Todo se guarda como datos en un archivo `.json`; no hace falta programar.

1. En **Evaluaciones → Importar plantilla** elige el curso y carga `plantillas/eval3.json` (es la Evaluación 3 de Seguridad/Redes).
2. Queda como **borrador**. Revisa las instrucciones, la ventana y el tiempo, y publícala como cualquier examen.
3. Cada estudiante recibe sus números, 3 de verdadero/falso y 5 de selección. Se califica solo, en el servidor.
4. Después, publicar notas y el reporte funcionan igual que siempre.

Fórmulas (en el `.json`): `["+", ["*", 2, "n_srv"], "n_sw", 3]`. Operaciones: `+ * min max - /`, `["umbral", x, [[tope, salida], ...]]`, `["indice", n, [lista]]` y `["resp", "clave"]` (lo que el estudiante eligió en otra pregunta; así se califica "el nivel que tú elijas").

Para otra evaluación del mismo tipo: copia `plantillas/eval3.json`, cambia el texto, las variables y las fórmulas, e impórtala.

## Hito 5: experiencia del estudiante

- **Clave de entrada temporal:** al agregar estudiantes marca «Usar los últimos 4 dígitos de la cédula como clave». Es una clave débil; sirve solo mientras se prueba. Si la misma cédula está en las dos universidades con la misma clave, la segunda se rechaza (el ingreso sería ambiguo); usa un código normal para esa.
- **Examen por secciones** con barra de avance, instrucciones y ejemplo por sección, etiqueta de dificultad y revisión final por sección.
- **Calculadora** dentro del examen (botón «Usar en el campo»). Se activa con `"calculadora": true` en la plantilla.
- **Justificación en vivo** armada con las respuestas del estudiante (`justificacion` en la plantilla, con marcadores `{clave}`).
- **Guardado seguro sin internet:** las respuestas se guardan en el dispositivo y el envío se reintenta solo al volver la conexión.
- **Resultado:** al enviar, el estudiante ve su nota (si `nota_al_entregar`), las partes por sección y, según `mostrar_correctas` (`nunca`, `al_entregar`, `al_cerrar`), las respuestas correctas. Cada intento enviado tiene un **código de verificación** (XXXXX-XXXXX).
- `/probar`: página para que el estudiante pruebe su teléfono antes del examen.

Claves nuevas de la plantilla: `secciones` (`id`, `titulo`, `instrucciones`, `ejemplo`), `calculadora`, `justificacion` (`titulo`, `texto`, `requiere`). Claves nuevas por pregunta: `seccion`, `dificultad` (`facil|media|dificil`), `pide_justificacion`.

Despliegue: ejecuta `0007_experiencia_estudiante.sql`, `0008_justificacion_en_vivo.sql` y `0009_modo_minimo_numerica.sql`; vuelve a desplegar `estudiante-examen`, `estudiante-auth` y `admin-estudiantes` (con `--no-verify-jwt` las dos primeras).

**Evaluación 3 real (integración desde el repositorio `eval3`).** `plantillas/eval3.json` ya tiene las reglas del examen aplicado: 6 V/F de 0,5 puntos, 5 de selección, servidores de 6 a 12, seis disponibilidades (99,5 a 99,99), pesos del nivel 2/1/1/1 y paneles de parcheo con modo `min` («1 o más», `"calculo": {"expr": 1, "modo": "min"}`). Con esas reglas la plataforma calificó las 10 pruebas reales con notas idénticas.

## Hito 6: control durante el examen

- **Salidas de la página:** el estudiante puede salir **1 vez** si escribe una justificación al volver (mínimo 10 caracteres). La **segunda** salida bloquea el examen hasta que el docente lo desbloquee. Al desbloquear, **el contador no vuelve a cero**: no hay otra salida justificada y cualquier salida nueva lo bloquea de inmediato. El conteo y el bloqueo viven en el servidor: recargar la página no los salta. Si no hay señal al salir, el aviso se guarda y se envía al volver. El tiempo del examen no se detiene durante el bloqueo.
- **Registro de eventos:** cada salida, justificación, bloqueo, desbloqueo y anulación queda guardado y no se puede editar ni borrar.
- **Panel en vivo** (Evaluación → «Panel en vivo»): estado de cada estudiante (sin iniciar, en curso, justificando, bloqueado, envió), avance, salidas y última actividad; se actualiza cada 5 s. Desde ahí: **Desbloquear**, ver **Eventos**, **Reiniciar**, **Abrir ahora** y **Cerrar ahora**.
- **Reiniciar:** el intento no se borra; queda anulado con su motivo y el estudiante empieza uno nuevo. No cuenta como intento usado ni sale en el reporte. Si el intento ya fue enviado y las notas están publicadas, primero hay que ocultar las notas.
- **Cerrar ahora:** envía los intentos en curso con lo que tengan guardado.
- Despliegue: migración `0010_hito6_salidas_bloqueo_panel.sql` y volver a desplegar `estudiante-examen` y `admin-evaluaciones`.
- Pruebas: `psql -v ON_ERROR_STOP=1 -f supabase/tests/hito6.sql` (después de aplicar también la 0011).
- **Ingreso por estudiante y red (migración 0011):** 5 códigos errados desde la misma red bloquean a ese estudiante solo desde esa red por 15 minutos; desde otra red puede entrar, y otro estudiante en la misma red no se afecta. Un ingreso correcto limpia esa red. Tope general: 25 fallos en 15 minutos desde cualquier red bloquean al estudiante en todas. El docente desbloquea en todas las redes. Se usa la IP que Vercel pone en `x-forwarded-for`; el límite general por IP es de 60 intentos cada 10 minutos.
- Despliegue de la 0011: aplicar la migración y volver a desplegar `estudiante-auth` (con `--no-verify-jwt`). Pruebas: `supabase/tests/ingreso_red.sql`.
- **Ajuste de la 0030:** el bloqueo general (25 fallos) ya no impide entrar desde una red donde el estudiante ya ingresó bien en los últimos 30 días; el bloqueo por red (5 fallos) sigue igual. Además, `estudiante-auth` limita a 120 por minuto los intentos con cédulas que no existen (protege el gasto de Argon2 sin afectar a estudiantes reales). Prueba: `supabase/tests/ingreso_general.sql`.

### Hito 7 · Excel con sello y verificación pública
- En el reporte de cada evaluación, **«Descargar Excel con sello»**: el servidor lee el reporte, calcula una huella SHA-256 de su contenido (nombres, cédulas, estados y notas) y guarda el sello `R-XXXX-XXXX-XXXX` (tabla `sello_reporte`, solo inserción). El archivo trae hojas «Reporte» (con formato, promedio y pie), «Por pregunta» (si es examen) y «Verificación».
- Antes de entregar el archivo, el navegador lo vuelve a leer y comprueba que coincide con el sello; si no, no lo descarga.
- **Página pública `/verificar`** (sin ingresar): acepta el código de un examen (`XXXXX-XXXXX`: muestra nombre abreviado, evaluación, fecha y la nota solo si las notas están publicadas) o el sello de un reporte (muestra evaluación, fecha, total y promedio; nunca nombres ni cédulas). Si se elige el Excel, se lee en el navegador (no se sube) y se confirma si es idéntico al original o fue modificado.
- Límite: 30 consultas por IP cada 10 minutos. La dirección del enlace del Excel sale de la dirección desde donde se descargó (hoy `https://plataforma-educativa-ruddy.vercel.app`; si cambia el dominio, no hay que tocar nada).
- Despliegue: migración 0012; función nueva `verificar-publico` (`--no-verify-jwt`); volver a desplegar `admin-evaluaciones` (ahora usa `_shared/sello.ts`); `vercel.json` con la ruta `/api/verificar/*` y `font-src` en la CSP. Pruebas: `supabase/tests/hito7.sql`, `npm run test:sello`.
- `src/lib/sello.ts` y `supabase/functions/_shared/sello.ts` deben ser idénticos (la prueba lo comprueba).

### Borrar evaluaciones (migración 0014)
Botón «Borrar» en la lista de evaluaciones. Si nadie la ha usado (sin intentos ni entregas), se elimina con sus preguntas. Si ya tiene intentos o entregas, **se archiva**: queda cerrada y oculta (esos registros no se destruyen). Si tiene reporte sellado o notas publicadas, no se toca. Todo queda en la auditoría. Despliegue: migración 0014 y volver a desplegar `admin-evaluaciones`. Prueba: `supabase/tests/hito9_borrar.sql`.

### Borrado total (migración 0028)
Solo el docente. «Borrar definitivamente» en la unidad curricular (zona de peligro) y «Borrar» en cada estudiante. Primero cuenta lo que se perdería, luego pide escribir el código de la unidad o el nombre del estudiante. Borra de verdad evaluaciones, intentos, eventos, entregas (y sus archivos de Storage), matrículas, clases y banco de preguntas. Con notas publicadas pide además marcar una casilla («borrar igualmente», migración 0029). **No se deja nunca** si hay reportes sellados (se archiva). La auditoría guarda solo conteos, sin nombres. Despliegue: migración 0028 y volver a desplegar `admin-evaluaciones` y `admin-estudiantes`. Pruebas: `supabase/tests/borrado_total.sql` y `borrado_forzado.sql`. Despliegue: migraciones 0028 y 0029.

### Hito 8 · Resultados reales de eval3 dentro de la plataforma
- Migración 0013: eventos `inicio`, `entrega` y `reanudar`; `registrar_sello_historico` (sello de eval3, origen `eval3`); `/verificar` entiende el sello de 64 caracteres y los códigos de entrega de 8 caracteres de eval3; `nombre_abreviado` ignora marcas como «(GOB)».
- Los 10 intentos reales (con sus respuestas, variantes, horas, códigos originales y 25 eventos) se importaron a una evaluación **nueva y cerrada** hecha con `plantillas/eval3.json` (reglas reales del examen). La plataforma recalculó cada nota y las 10 salieron iguales a las de eval3. Los datos con cédulas y el respaldo **no** están en el repositorio.
- `/verificar` también lee el Excel viejo de eval3 (hojas «Notas» y «Verificación») en el navegador, con la misma fórmula del verificador original (`src/lib/sello_legado.ts`).
- Pruebas: `supabase/tests/hito8.sql`, `npm run test:sello` (incluye `tests/sello_legado.test.ts`).
- Despliegue: migración 0013 y volver a desplegar `verificar-publico` (acepta códigos de hasta 80 caracteres).

### Cambio obligatorio de la clave temporal (migración 0015)
- Quien entra con la clave temporal (los 4 últimos dígitos de la cédula) recibe una **sesión restringida**: solo puede crear su clave nueva o salir. Mientras no la cambie, el servidor responde 403 `cambiar_clave` a todo lo demás (la pantalla lo manda a `/cambiar-clave`). La clave nueva: mínimo 8 caracteres, solo letras y números, no puede ser la cédula ni una clave común ni la que ya use en otra universidad. Al guardarla, la clave temporal queda reemplazada y se cierran las otras sesiones.
- Se reconoce la clave temporal por su largo (las normales tienen 8 o más). Si el docente usa «Regenerar», el estudiante recibe un código normal y no tiene que cambiarlo.
- Límite conocido: hasta el primer ingreso de cada estudiante, la clave de 4 dígitos sigue siendo adivinable. Conviene que entren pronto o usar «Regenerar» para quienes aún no han entrado.
- Despliegue: aplicar la migración 0015 y volver a desplegar `estudiante-auth` y `estudiante-examen` (con `--no-verify-jwt` y su carpeta `_shared/`; ambas usan `_shared/sesion.ts` y `_shared/comun.ts`). Prueba: `supabase/tests/cambio_clave.sql` (después de la 0015).

### Editar cursos y estudiantes (migración 0016)
- El docente puede cambiar el **nombre, código y período** de un curso (botón «Editar curso») y el **nombre** de cada estudiante (botón «Editar nombre» en la lista). La cédula no se edita.
- El **código del curso se sugiere solo** al crear (`src/lib/codigoCurso.ts`): siglas del nombre + período, por ejemplo «Gerencia de Cómputo» + `2026-2` → `GEC-2026-2`. Si ya existe, agrega `-2`, `-3`. Se puede escribir a mano; al editar un curso el código nunca cambia solo.
- Cambiar un nombre no invalida los Excel ya descargados: el sello guarda el hash del archivo emitido. La verificación pública muestra el nombre abreviado actual.
- Cada cambio queda en la auditoría (`antes` y `despues`; acción `renombrar_estudiante` para estudiantes). La universidad de un curso no se puede cambiar.
- Despliegue, en este orden: migración 0016 → `admin-estudiantes` (con su carpeta `_shared/`) → web. Pruebas: `supabase/tests/edicion.sql` (después de la 0016) y `npm run test:codigo`.

### Fórmulas que usan la respuesta de otra pregunta numérica (migración 0017)
- `["resp","u2"]` ahora lee también lo que el estudiante escribió en una pregunta **numérica** (antes solo leía preguntas de opción calculada). Se usa en el recuperativo de eval3: «U libres» = 42 − lo que el estudiante calculó como «U ocupadas», así un error en la primera no se cobra dos veces.
- Si la otra respuesta está en blanco o no es un número, la pregunta que depende de ella queda incorrecta. Se acepta coma o punto decimal.
- Despliegue: solo la migración (cambia una función de la base; no hay que redesplegar funciones ni la web). Prueba: sección 8 de `supabase/tests/hito5.sql`.

### Anular la calificación de un taller (migración 0020)

En **Entregas** del taller, junto a la nota de cada estudiante calificado aparece **Anular calificación**. Quita la nota y el comentario (lo anterior queda en la auditoría con el motivo) y **no borra los archivos**. Opcionalmente se marca **Dar otra oportunidad de enviar** con una fecha límite propia de ese estudiante, que vale aunque el taller ya haya cerrado y no cambia el cierre para los demás. Si las notas estaban publicadas o se reabre la entrega, el estudiante recibe un aviso; al recalificar se le avisa de nuevo.

- Despliegue: solo la migración 0020 (cambia funciones de la base y añade `entrega.reabierta_hasta`); luego subir la web. No hay que redesplegar funciones de Supabase.
- Prueba: `supabase/tests/anular_calificacion.sql` (después de la 0020).

### Explicación por opción de respuesta (migración 0022)

Al crear o editar una pregunta de **opción múltiple** o **verdadero/falso**, cada opción tiene una casilla opcional «¿Por qué?» (hasta 500 caracteres) para explicar por qué es correcta o incorrecta. El texto vive dentro de `opciones`, así que se copia solo al agregar la pregunta del banco a un examen. **Mientras el estudiante rinde no lo recibe**: solo sale por «Tus errores» y «Ver mis respuestas», y únicamente cuando el docente permite ver las correctas (`mostrar_correctas`). Las preguntas que ya existen no cambian y los exámenes ya armados no reciben explicaciones nuevas (hay que editarlas dentro del examen).

- Despliegue: la migración 0022 (redefine `validar_contenido_pregunta`, `resultado_intento` y `detalle_resultado`; no hay tablas nuevas ni cambios de permisos); luego subir la web. No hay que redesplegar funciones de Supabase.
- Prueba: `supabase/tests/feedback_opcion.sql` (después de la 0022).

### Modo Práctica (migración 0023)
- El estudiante practica con preguntas del banco que el docente haya marcado «Disponible para practicar» (`pregunta.para_practica`, por defecto apagado). Sin tiempo y sin nota; al responder ve la respuesta correcta y las explicaciones.
- Interruptor por curso: `curso.practica_abierta` (en el detalle del curso). Si está cerrado, el estudiante no ve la sección «Practicar».
- Tablas nuevas `practica_sesion` y `practica_respuesta` (separadas de intentos y notas; no tocan calificaciones). Máximo 30 preguntas por sesión; el ensayo no entra.
- Despliegue: migración 0023; redesplegar `estudiante-examen` (`--no-verify-jwt`, con `_shared/`); luego subir la web.
- Prueba: `supabase/tests/practica.sql` (después de la 0023).

### Rúbricas para talleres (migración 0024)
- Cada taller puede tener una rúbrica: hasta 12 criterios con puntos máximos y hasta 6 niveles por criterio (nombre, descripción, puntos). Se edita en la pantalla de entregas del taller.
- Calificar con rúbrica: el docente da puntos por criterio y la nota se calcula sola (suma / total de la rúbrica × nota máxima del taller). La nota sigue en `entrega.nota`, así que reportes y avisos no cambian.
- Una vez calificado con la rúbrica, su estructura queda bloqueada. Cambiar la nota directo o anular la calificación borra el desglose; lo anterior queda en la auditoría.
- El estudiante ve la rúbrica antes de entregar; sus puntajes y comentarios por criterio solo con las notas publicadas.
- Tablas nuevas: `rubrica_criterio`, `rubrica_nivel`, `entrega_criterio`. Se redefinen `calificar_entrega` y `anular_calificacion`.
- Despliegue: migración 0024; redesplegar `estudiante-examen` (`--no-verify-jwt`, con `_shared/`); luego subir la web.
- Prueba: `supabase/tests/rubricas.sql` (después de la 0024).

### Analítica del curso (migración 0025)
- Pantalla del docente `Cursos > (curso) > Analítica`. Solo lectura: no tiene tablas nuevas ni toca notas.
- Aciertos por tema (`analitica_temas`): exámenes (mejor intento de cada estudiante activo, sin ensayos; lo no respondido cuenta como fallo) y práctica. El tema sale de la pregunta del banco; sin tema o con la pregunta borrada: «Sin tema». No existe un campo «competencia» aparte: se usa el tema.
- Estudiantes en riesgo (`analitica_riesgo`): promedio bajo el umbral (50% por defecto), evaluaciones cerradas sin presentar, caída de 20 puntos o más entre las dos últimas notas. Alto con 2 señales o más (o 2 sin presentar), medio con 1. Se puede exportar a CSV.
- Despliegue: solo la migración 0025 y la web (no hay cambios en Edge Functions).
- Prueba: `supabase/tests/analitica.sql` (después de la 0025).

### Accesibilidad (sin migración)
- Auditoría con axe-core (WCAG 2.0/2.1/2.2 AA) sobre las pantallas del estudiante y del docente, en claro y oscuro, en PC y a 375 px: sin problemas pendientes.
- Cambios: título de pestaña para las pantallas nuevas (práctica y analítica); anuncio del cambio de pantalla a lectores de pantalla; enlace «Saltar al contenido» también para estudiante y pantallas públicas; contraste de las etiquetas de alerta; sin desborde horizontal en el examen en pantallas de 380 px o menos.
- Despliegue: solo la web.

## Primer uso

Entra en `/docente/ingresar`, escanea el QR con una aplicación autenticadora y escribe el código. Después: elige universidad → crea un curso → ábrelo → agrega estudiantes (manual o CSV) → descarga la lista de códigos (se muestra **una sola vez**). El estudiante entra desde la página principal con su cédula y su código.

CSV de ejemplo:

```csv
nombre,cedula,codigo
Ana Pérez,V-12345678,
Luis Gómez,V-87654321,
```

## Pruebas

Resumen: `npm run typecheck && npm run build`, las pruebas `npm run test:*` y, para la base de datos, **`npm run test:sql:ci`** (levanta una base vacía con todas las migraciones y corre todas las pruebas de `supabase/tests/`). Requisitos y pasos completos en [`docs/testing.md`](docs/testing.md); el CI corre todo en cada PR. La lista de abajo es la secuencia manual de los primeros hitos y quedó atrás de las migraciones actuales; úsala solo como referencia.

```bash
npm run test:csv                       # lectura de CSV y protección de fórmulas
npm run test:barajar                   # orden aleatorio estable por intento
npm run typecheck && npm run build     # compila la app

# Aislamiento y funciones (necesitan un Postgres vacío; el stub imita lo mínimo de Supabase)
psql -f supabase/tests/00_stub_supabase.sql
psql -f supabase/migrations/0001_hito1_base.sql
psql -f supabase/migrations/0002_funciones_servidor.sql
psql -f supabase/migrations/0003_hito2_examenes.sql
psql -f supabase/migrations/0004_fijar_search_path.sql
psql -f supabase/migrations/0005_hito3_talleres_notas.sql
psql -f supabase/migrations/0006_plantillas_calculadas.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/aislamiento.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/funciones.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/examenes.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/hito3.sql
psql -f supabase/migrations/0007_experiencia_estudiante.sql
psql -f supabase/migrations/0008_justificacion_en_vivo.sql
psql -f supabase/migrations/0009_modo_minimo_numerica.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/hito4.sql   # ejecutar desde la raíz del proyecto
psql -v ON_ERROR_STOP=1 -f supabase/tests/hito5.sql   # ejecutar desde la raíz del proyecto
psql -f supabase/migrations/0010_hito6_salidas_bloqueo_panel.sql
psql -f supabase/migrations/0011_salidas_sin_reinicio_y_bloqueo_por_red.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/hito6.sql   # después de la 0011
psql -v ON_ERROR_STOP=1 -f supabase/tests/ingreso_red.sql
psql -f supabase/migrations/0012_hito7_sello_y_verificacion.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/hito7.sql
psql -f supabase/migrations/0013_hito8_historico_eval3.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/hito8.sql
psql -f supabase/migrations/0014_borrar_evaluacion.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/hito9_borrar.sql
psql -f supabase/migrations/0015_cambio_clave_primer_ingreso.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/cambio_clave.sql
psql -f supabase/migrations/0016_editar_cursos_y_estudiantes.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/edicion.sql
npm run test:codigo                                   # código de curso sugerido
psql -f supabase/migrations/0017_resp_numericas.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/hito5.sql   # repetir: ahora incluye la sección 8 (resp numéricas)
npm run test:calc                                     # calculadora
```

## Qué está probado y qué no

Probado aquí:
- Migraciones y aislamiento entre universidades (30 comprobaciones), funciones de seguridad, CSV y compilación de la app.
- Hito 2 en SQL (97 comprobaciones): reglas de ventana, tiempo e intentos, autocorrección de los 4 tipos, ensayos pendientes, copia de preguntas, edición bloqueada tras publicar, aislamiento entre universidades y que el estudiante nunca recibe las respuestas correctas.
- Hitos 4 y 5 en SQL (39 y 49 comprobaciones): plantillas, secciones, resultado por partes, correctas según permiso y código de verificación; más la calculadora (`test:calc`).
- Hito 3 en SQL (108 comprobaciones): avisos sin duplicados, reglas para publicar notas, entregas (ventana, cantidad, tamaño, tipo, calificada), notas y detalle sin filtrar respuestas correctas, reportes, estadísticas y aislamiento entre universidades.
- Las cuatro funciones del servidor pasan la revisión de tipos de Deno.
- Pantallas del estudiante del hito 3 en navegador real con la API simulada: avisos, subida de archivos (rechazo por tamaño y tipo), quitar, notas y detalle.
- La pantalla del estudiante en un navegador real (celular 390×844) con la API simulada: iniciar, responder, autoguardado, volver atrás, confirmar con preguntas sin responder, envío y envío automático al agotarse el tiempo.

**No probado todavía:** la pantalla nueva del estudiante (secciones, calculadora, justificación, resultado) en un navegador real; la subida real de archivos al almacenamiento de Supabase, la descarga del docente, el flujo de 2FA con Supabase Auth, y las pantallas del docente (banco, evaluaciones, calificar, entregas, reporte) en un navegador. Antes del piloto haz una evaluación de punta a punta con tu proyecto: crear preguntas, armar y publicar, rendirla como estudiante de cada universidad, calificar un ensayo.

**Pendiente:** vista previa del examen como estudiante y avisos por correo (los avisos son solo dentro de la plataforma).

## Decisiones a tener en cuenta

- **Un código por universidad, no por curso.** Un estudiante con varios cursos en la misma universidad usa el mismo código. Lo pidió el diseño (código único por membresía).
- **Una cédula, un solo código activo por universidad, y distinto entre universidades.** Así, cédula + código siempre apunta a una única membresía.
- **El estudiante no entra a tablas.** Todo pasa por funciones del servidor con la universidad tomada de su sesión.
- **La cookie del estudiante necesita el mismo sitio que la app.** Por eso `vercel.json` (y el proxy de Vite en desarrollo) reenvían `/api/estudiante/*` a la función.

### Preguntas con IA desde un PDF (migración 0026)
En **Banco → Generar desde PDF** el docente sube un PDF y la IA propone borradores que él acepta, edita o descarta; nada entra al banco sin su aprobación. Límites de uso y gasto, secretos, despliegue y pruebas: `docs/IA.md`. Pruebas: `supabase/tests/ia_preguntas.sql`, `npm run test:ia`. Despliegue: migración 0026, función nueva `ia-preguntas` (con JWT) y secretos `GEMINI_API_KEY` / `IA_PROVEEDOR`.

### Ajustes de lectura: tamaño del texto y alto contraste
Botón «Aa» junto al de modo claro/oscuro (en todas las pantallas que lo tienen). Tamaño Normal / Grande / Muy grande (sube todo lo escrito en `rem`) y Alto contraste (claro y oscuro). Se guarda en el navegador; si nunca se eligió, el alto contraste sigue la preferencia del sistema (`prefers-contrast`). `public/tema.js` los aplica antes de pintar (atributos `data-texto` y `data-contraste` en `<html>`). Sin migración ni cambios de servidor.

### Clases en vivo (migración 0027)
El docente programa en el curso una clase con el enlace de Google Meet (también Zoom, Jitsi o Teams); el estudiante ve el enlace desde 15 minutos antes. No hay video propio. Detalles, despliegue y pendientes: `docs/CLASES_EN_VIVO.md`. Pruebas: `supabase/tests/clases_en_vivo.sql`.

## Licencia

Este proyecto se distribuye bajo la licencia MIT: ver [`LICENSE`](LICENSE). El titular indicado es `LS-Tech-Lab`, el nombre de la organización del repositorio; el propietario puede cambiar el titular o la licencia.
