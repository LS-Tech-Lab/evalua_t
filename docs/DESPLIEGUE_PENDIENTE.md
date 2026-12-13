# Despliegue de lo pendiente (migraciones 0022–0027) — **YA APLICADO**

> **Estado (13 dic 2026): completado.** Comprobado contra producción:
> - Migraciones 0022 a 0029 aplicadas en Supabase (`0022_feedback_por_opcion` … `0029_borrado_forzado`).
> - Funciones desplegadas: `estudiante-examen`, `ia-preguntas` (con verificación de JWT), `admin-estudiantes`, `admin-evaluaciones`.
> - Web en Vercel desde `main`; IA configurada (`IA_PROVEEDOR`, `GEMINI_API_KEY`, `IA_MODELO`).
> - Lo que sigue abierto no está en este documento: protección contra contraseñas filtradas (Supabase Auth, plan Pro), comparar `CLASES_SECRETO` entre Supabase y Vercel, y `IA_PRECIO_ENTRADA` / `IA_PRECIO_SALIDA`. Ver `docs/ESTADO.md`.
>
> El resto del documento se conserva como **registro histórico** y como guía de marcha atrás.

---

Base: `main` en el commit `19322f6` («Elegir qué estudiantes presentan…»). Todo lo pendiente es **un solo paquete** (el zip acumulado `evalua-t-pendiente.zip`, o el merge de las ramas en este orden): `feedback-por-opcion` → `modo-practica` → `rubricas` → `analitica` → `accesibilidad` → `ia-preguntas` → `texto-contraste` → `clases-en-vivo`. Las ramas están encadenadas y comparten archivos (`api.ts`, `tipos.ts`, `styles.css`, `App.tsx`, README, CLAUDE.md), por eso **no conviene aplicarlas por separado**.

## 0. Antes de empezar
1. El taller ya terminó y nadie está entregando ni presentando. Mejor fuera de horario.
2. Respaldo de la base de producción (Supabase → Database → Backups, o `pg_dump`). Sin respaldo no se aplica nada.
3. Guardar las definiciones actuales de las 5 funciones que las migraciones redefinen (`detalle_resultado`, `resultado_intento`, `validar_contenido_pregunta`, `calificar_entrega`, `anular_calificacion`) con `pg_get_functiondef`: sirven para volver atrás.
4. Correr en local las pruebas SQL de `supabase/tests/` y `npm run typecheck && npm run build && npm run test:csv && npm run test:barajar && npm run test:calc && npm run test:pase && npm run test:sello && npm run test:ia`.

## 1. Archivos
Descomprimir el zip sobre el repo (rutas relativas, solo archivos nuevos o modificados) **o** hacer merge de las ramas en el orden de arriba. Revisar con `git status`, hacer commit en una rama y abrir PR a `main` (no subir a `main` directo).

## 2. Migraciones (en este orden, de una en una; después de cada una se comprueba antes de seguir)
| # | Qué hace | ¿Toca algo que ya existe? |
|---|---|---|
| 0022 | Explicación por opción de respuesta | **Sí:** redefine `detalle_resultado`, `resultado_intento` y `validar_contenido_pregunta` |
| 0023 | Modo práctica | Agrega 2 columnas con valor por defecto: `pregunta.para_practica` y `curso.practica_abierta` (bloqueo muy breve) |
| 0024 | Rúbricas | **Sí:** redefine `calificar_entrega` y `anular_calificacion` (las del taller) |
| 0025 | Analítica del curso | No (solo funciones de lectura nuevas) |
| 0026 | Preguntas con IA | No (tablas, funciones y bucket `fuentes_ia` nuevos) |
| 0027 | Clases en vivo | No (tabla y funciones nuevas) |

Comprobaciones: tras 0022 abrir un resultado de práctica/examen; tras 0024 calificar una entrega de prueba (sin rúbrica, como se hacía) y anularla; tras 0023, 0025–0027 que la app carga.

## 3. Funciones (después de las migraciones, antes de la web)
1. `supabase functions deploy estudiante-examen --no-verify-jwt` (incluye `_shared/`). Cambió: rutas `practica-*`, `rubrica`, `clases-vivo`.
2. `supabase functions deploy ia-preguntas` — **con** verificación de JWT (sin `--no-verify-jwt`); subir también `_shared/ia.ts` y `_shared/comun.ts`.
3. Las demás funciones no cambiaron.

## 4. Secretos de la IA (Supabase)
`GEMINI_API_KEY` (y opcionales `IA_PROVEEDOR`, `IA_MODELO`, `IA_TOPE_MENSUAL_USD`, `IA_MAX_POR_DIA`). Primera prueba con `IA_PROVEEDOR=simulado` (no cuesta); luego Gemini con un PDF corto y revisar el costo registrado. Ver `docs/IA.md`.

## 5. Web
Merge a `main` y despliegue en Vercel. Quien tenga la página abierta debe recargarla.

## 6. Verificación final (5 minutos)
- Estudiante: entrar, ver "Clases en vivo" y "Practicar" en el curso; hacer una práctica; abrir un resultado.
- Docente: programar una clase en vivo; generar preguntas desde un PDF corto; calificar un taller con y sin rúbrica; abrir la Analítica.
- Botón «Aa» (texto y contraste) en las pantallas con modo oscuro.

## 7. Marcha atrás
- **Web:** rollback del despliegue en Vercel.
- **Funciones:** volver a desplegar la versión anterior (`main`).
- **Migraciones:** las tablas y funciones nuevas no estorban y pueden quedarse. Solo las 5 funciones redefinidas (0022 y 0024) se restauran con las definiciones guardadas en el paso 0.3. Si algo grave pasa con los datos, restaurar el respaldo.

## 8. Después (no bloquea)
Pendientes de clases en vivo (video embebido, video propio, asistencia, avisos, clases repetidas): `docs/CLASES_EN_VIVO.md`.
