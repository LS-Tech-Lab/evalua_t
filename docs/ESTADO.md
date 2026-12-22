# Estado de los hitos (28/11/2026)

| Hito | Contenido | Estado |
|---|---|---|
| 1–4 | Base, exámenes, talleres y notas, plantillas con números propios | Hecho, en producción |
| 5 | Experiencia del estudiante: secciones, calculadora, justificación en vivo, resultado, código de verificación, clave de 4 dígitos, modo «mínimo» | Hecho; migraciones 0001–0009 y funciones desplegadas. La pantalla nueva falta probarla en un navegador real |
| 6 | Salidas de la página (1 justificada, la 2ª bloquea), desbloqueo por el docente, registro de eventos, panel en vivo, abrir/cerrar a mano, reinicio (anular) de intentos | Hecho y desplegado (migración 0010, `estudiante-examen` v7, `admin-evaluaciones` v2). Falta probar el panel del docente en un navegador real |
| 7 | Excel con formato y sello de verificación, página pública `/verificar` | Hecho y desplegado (0012, `verificar-publico`, `admin-evaluaciones` v3). Falta probar «Descargar Excel con sello» con un inicio de sesión real |
| 8 | Importar los 11 estudiantes y 10 intentos reales de eval3, migrar el sello `e326fb9e…`, guardar eventos | Hecho (0013): 10 intentos y 25 eventos importados a una evaluación nueva y cerrada, notas idénticas a eval3; sello `e326fb9e…` registrado; `verificar-publico` v2. Falta que el docente lo verifique en `/verificar` |

| — | Borrar evaluaciones de prueba o en borrador | Hecho y desplegado (0014, `admin-evaluaciones` v4). Falta probar el botón en el navegador |

| — | Cambio obligatorio de la clave temporal en el primer ingreso | Hecho. Migración 0015 **aplicada en producción** (comprobado 19/12/2026). Funciones desplegadas |
| — | Marca Evalúa-T (logo, nombre y paleta azul marino/azul/celeste/verde azulado/gris) y revisión de interfaz: enlaces como botones, menú inferior en móvil, tablas-tarjeta, acciones alineadas | Hecho en el repositorio; se publica subiendo los archivos a `main` (no hay migración ni función nueva) |
| — | Editar nombre de cursos y estudiantes; código de curso autogenerado y editable | Hecho en el repositorio (0016, `admin-estudiantes`, `Cursos`/`CursoDetalle`/`PanelEstudiantes`). Aplicado y probado en producción |
| — | Recuperativo de eval3 (`plantillas/eval3_recuperativo.json`) con «U libres» ligada a la respuesta de «U ocupadas» | Hecho en el repositorio (0017). Migración 0017 **aplicada en producción** (comprobado 19/12/2026) |

## Decisiones abiertas
- Dirección definitiva de la página pública (hoy temporal: https://plataforma-educativa-ruddy.vercel.app; el Excel toma la dirección desde donde se descarga).
- Confirmar supuestos de `plantillas/eval3.json`: nota al entregar sí, respuestas correctas al cerrar.

## Decisiones tomadas
- Al desbloquear un intento, el contador de salidas **no** vuelve a cero (0011): una salida nueva bloquea de inmediato.
- Bloqueo de ingreso por estudiante **y** red (0011): 5 fallos por red = 15 min en esa red; tope general de 25 fallos en 15 min en cualquier red.

- La evaluación vieja de prueba (publicada, con reglas anteriores y un intento de prueba anulable) se dejó intacta; la importación real está en una evaluación nueva «Evaluación 3 - 2do Corte (10%)» en estado cerrada.
| — | Clases interactivas dentro de cada curso (estudiante: lista y marco con avance; docente: ver, publicar/ocultar y ver completados) | Hecho en el repositorio (0018, `api/clase.ts`, `estudiante-examen` y `admin-evaluaciones`). Migración y funciones **aplicadas en producción (dic 2026)**. Falta comprobar que `CLASES_SECRETO` sea idéntico en Supabase y Vercel y probar en un celular real. Ver `docs/CLASES.md` |
| — | Anular la calificación de un taller y dar otra oportunidad de enviar (plazo propio por estudiante) | Hecho en el repositorio (0020 y pantalla de Entregas). Migración y web **aplicadas en producción (dic 2026)**; probado con Postgres local (`supabase/tests/anular_calificacion.sql`), no en un navegador real |

| — | Clases en vivo con enlace de Meet (docente programa; estudiante ve el enlace desde 15 min antes) | Hecho en el repositorio (0027, `estudiante-examen` ruta `clases-vivo`, panel en el curso). **Aplicado en producción (dic 2026).** Pendientes (video embebido, video propio, asistencia, avisos, clases repetidas): ver `docs/CLASES_EN_VIVO.md` |

- Las notas importadas están **sin publicar**: `/verificar` no muestra nota hasta que el docente las publique.

## Riesgos conocidos
- Verificar tras un ingreso fallido que `intento_ingreso.ip` guarde la IP del estudiante y no una de AWS (salida de Vercel). Si guarda una de AWS, el bloqueo por red se reduce a bloqueo por estudiante.
- Quien llame directo a la función `estudiante-auth` puede inventar `x-forwarded-for`; lo frena el tope general por estudiante y, desde la 0030, un tope de 120/min para cédulas inexistentes. La solución de fondo (una función de Vercel que ponga la IP real con un secreto compartido) sigue pendiente. **No** se puso un tope global de intentos: dejaría a cualquiera bloquear el ingreso de todos.
- La clave de entrada de 4 dígitos (últimos de la cédula) es temporal y débil, **y se deduce de la cédula sin adivinar nada**: quien conozca la cédula de un estudiante que aún no entró puede entrar, crear su propia clave y dejarlo fuera. **Pendiente (auditoría dic 2026, punto 1):** hacer del código aleatorio el modo por defecto y/o hacer que la clave temporal venza y avise al docente.
- Un estudiante sin conexión que sale de la página queda registrado recién al volver a tener señal. Pasada la hora de cierre el servidor envía el examen igual.
- Diferencia a propósito con eval3: si un estudiante deja en blanco el nivel elegido, eval3 calificaba las 3 siguientes contra el nivel correcto; la plataforma las deja incorrectas.

- Estudiantes: dentro de una unidad curricular solo se puede «Quitar de esta unidad curricular» (matrícula `retirada`, migración 0033, reversible, sin borrar datos). «Borrar de toda la universidad» (0028/0029) queda únicamente en la lista general de Estudiantes.

- Notas enteras (0034): toda nota calculada o escrita se redondea a entero, desde ,5 hacia arriba. Quedan 4 intentos antiguos con decimales (3 en reportes sellados, que no se tocan; 1 del recuperativo sin sello) a la espera de decisión del docente.

## Mejoras del examen del estudiante (lote 1, 19/12/2026)
- Guardado con espera creciente (1, 2, 4… 30 s), reintento al volver la red o el foco, retomar la pregunta tras recargar, «Marcar para revisar», lista de sin responder y marcadas, atajos M, S, R y ?. Sin cambios de base de datos ni de funciones. Probado: `npm run test:reintento` y `tests/manual/examen-navegador.cjs` (local). **Falta probarlo en un celular real**: ver `docs/verificacion-manual.md`.
- Diagnóstico de las 50 mejoras propuestas y orden de trabajo: `docs/roadmap-diagnostico.md`.
- Producción tiene aplicadas las 38 migraciones (0001–0038).

## Integridad y salud (lote 2, 19/12/2026)
- **Reporte de integridad** (pestaña «Integridad» del examen): severidad por estudiante, filtros, línea de tiempo y CSV. Usa solo datos que ya se registran; no cambia la base. No detecta copia ni otros dispositivos.
- **`/api/health`** (público, mínimo) y **`scripts/salud.sql`** (privado, solo lectura): las 8 pruebas dieron `true` en producción.
- **`/api/csp-report`** y `report-uri` en la cabecera CSP de `vercel.json`: los reportes quedan en los registros de Vercel.
- Probado: `npm run test:integridad`, `npm run test:csp`, pantalla del reporte en navegador real con servidor simulado (13 comprobaciones) y los manejadores de `api/` por HTTP en local. **Falta** verlo en el sitio publicado: ver `docs/verificacion-manual.md`.
- Bloqueo de copiar y pegar: ver lote 2b abajo.

## Bloqueo de copiar y pegar (lote 2b, 19/12/2026)
- Interruptor «Bloquear copiar y pegar en las respuestas» en la configuración del examen (solo en borrador; apagado por defecto). Migración **0040** y rutas nuevas `integridad` y `evento` en `estudiante-examen`. **Pendiente de «aplica»** (migración + desplegar `estudiante-examen` con `_shared/`). Aplicar después de subir el lote 2.
- El estudiante ve un aviso fijo; copiar, cortar y pegar se impiden en la pregunta y quedan como eventos `copia`/`pegado`/`corte` (tope 200 por intento) en la línea de tiempo.
- Falla abierta: si la consulta de configuración falla, el examen sigue normal.
- Probado: 29 pruebas SQL locales (incluye `copia_pega.sql`), `npm run test:integridad`, typecheck, build y 6 comprobaciones en navegador real (`tests/manual/copia-pega-navegador.cjs`).
- Límite: no frena capturas de pantalla ni teclados externos de otros dispositivos; es una barrera, no una garantía.

## Panel docente (lote 3, 20/12/2026)
- «Clonar examen» (migración **0041**, acción `clonar_evaluacion` de `admin-evaluaciones`), pestaña «Vista previa» y filtros por estado en el Reporte. **Pendiente de «aplica»**: migración 0041 y desplegar `admin-evaluaciones` (CON JWT, con su `_shared/`).
- Probado: pruebas SQL (incluye `clonar_evaluacion.sql`), typecheck, build y 9 comprobaciones en navegador real de la vista previa (arnés temporal ya retirado).
- Realtime: no se hizo a propósito (ver `docs/roadmap-diagnostico.md`, D01).

## Administración (lote 4, 20/12/2026)
- Pantalla **Auditoría** (solo lectura) sobre `auditoria_docente_v`: sin migración ni función nueva; solo se despliega la web (Vercel). Prueba: `npm run test:auditoria`. Falta probarla en navegador real (fila 15 de `docs/verificacion-manual.md`).
- Roles, flags y modo mantenimiento: solo diseño (`docs/admin/roles-y-flags-diseno.md`).

## Operación (lote 5, 20/12/2026)
- Registro de errores propio (sin terceros) y job `e2e` en CI; sin migración ni función Edge nueva: solo se publica la web (Vercel, incluye la función `api/error-cliente`).
- Respaldos: plan gratuito sin respaldos automáticos; procedimiento manual en `docs/operacion/backups.md`. Pendiente del dueño: primer respaldo y prueba de restauración (fila 16 de `docs/verificacion-manual.md`).

## Diseños (lote 6, 20/12/2026)
- Solo documentos en `docs/diseno/`: extensibilidad (X01–X03) y lista de pendientes con su razón. Sin código, migración ni despliegue.
- El roadmap de `docs/roadmap-diagnostico.md` queda cerrado: lo implementable está hecho; lo demás espera una necesidad real.

## Mejoras de uso (21/12/2026)
- Siete mejoras de interfaz tras la revisión UX (`docs/ux/revision-ux.md`): comprobante al enviar el examen, botón de nueva evaluación, menú reordenado, ayuda plegable, filtros plegables en Auditoría y enlaces del Inicio más directos. Solo web (Vercel): sin migración ni función.
