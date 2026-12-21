# Roadmap de mejoras: diagnóstico (19/12/2026)

Qué de las 50 mejoras propuestas ya existe en el código y qué falta. Sirve para no rehacer lo hecho.
Niveles de verificación: **código** = leído en el repositorio · **local** = probado aquí (pruebas, navegador simulado) · **producción** = comprobado en el sitio real.

## Migraciones (Fase 0)
Producción tiene aplicadas las 38 (0001–0038), comprobado el 19/12/2026 contra `supabase_migrations.schema_migrations` (nivel producción).
Diferencias de nombre que NO son faltantes: la 0021 se aplicó en tres partes (`0021a/b/c`) y la 0020 no figura en el registro pero su función `anular_calificacion` existe en la base.
Las 0015 y 0017, que `ESTADO.md` marcaba pendientes, están aplicadas.

## Estado por mejora

| ID | Estado | Evidencia / qué falta |
|---|---|---|
| E01 | **Hecho (lote 1)** | Ya había copia local y guardado cada 30 s. Se añadió espera creciente 1-2-4-8-16-30 s, retomar la pregunta tras recargar, reintento al volver la red y al recuperar el foco. El servidor ya era idempotente (`guardar_respuestas`, upsert por intento+pregunta). Nivel: local |
| E02 | Ya existía | Avisos a 10, 5 y 1 min con `aria-live`, barra de progreso, temporizador con `role="timer"`. «Pausar»: no, el tiempo corre por diseño |
| E03 | **Hecho (lote 1)** | La revisión ya existía. Se añadió «Marcar para revisar» y la lista de preguntas sin responder y marcadas con salto directo. Nivel: local |
| E04 | **Hecho (lote 1)** | Ya había ← → y A–D. Se añadió M, S, R, ? y ayuda. Falta probar con NVDA o VoiceOver (ver `docs/verificacion-manual.md`) |
| E05 | Parcial | Existen `Cargando`, `ErrorPantalla` y `Avisos`; falta revisar que todos los flujos los usen |
| D01 | Hecho salvo Realtime | Búsqueda y orden (`useTabla`), filtros por estado en Evaluaciones (ya existían) y ahora también en el Reporte; el CSV del Reporte ya existía y ahora respeta el filtro. Realtime no se hizo a propósito: el panel «En vivo» ya se actualiza solo, y Realtime exigiría abrir tablas de intentos a la lectura directa, contra la regla de que el estudiante y sus datos solo pasan por funciones |
| D02, D03 | Hecho (lote 3) | «Clonar examen» (migración 0041, acción `clonar_evaluacion`) y pestaña «Vista previa» (sin intento, sin guardar). Ver `docs/docente/clonar-y-vista-previa.md` |
| D04 | **Hecho (lote 7)** | Índice de discriminación por pregunta (`discriminacion_evaluacion`, 0042) en el reporte de cada examen y «Descargar estadísticas (CSV)». Ver `docs/docente/estadisticas-discriminacion.md` |
| D05 | Parcial | Excel con sello y CSV existen. Falta PDF (no se hace: el Excel sellado es el documento oficial) |
| D06 | Parcial | Existe la tabla `notificacion`; no hay campana en pantalla ni correo |
| D07, D08 | Falta | Sin pantalla de sesiones ni códigos de recuperación de 2FA |
| A05 | **Hecho (lote 7)** | «Exportar ficha (JSON)» en el menú de cada estudiante (`exportar_ficha_estudiante`, 0043; acción `exportar_ficha`). Cédula enmascarada, sin códigos ni respuestas; queda en la auditoría |
| A01–A03, A06, A08 | Diseño escrito | No hay `super_admin`, `feature_flags`, `rate_limits_config`, ni modo mantenimiento. A02, A03 y A06 tienen diseño en `docs/admin/roles-y-flags-diseno.md` (lote 4); no se implementan: con un solo docente no hay a quién dar roles |
| A04 | Hecho (lote 4) | Pantalla `Auditoría` (`/u/:id/auditoria`) sobre la vista `auditoria_docente_v`; filtros, CSV, oculta claves y contenido de preguntas. Ver `docs/admin/auditoria.md` |
| A07 | **Hecho (lote 5, documento)** | `docs/operacion/backups.md`: el plan es gratuito (sin respaldos automáticos), así que hay procedimiento manual y prueba de restauración. Falta que el dueño haga el primer respaldo |
| S01 | **No se hace** | `PEPPER` no se puede rotar sin rediseñar el hash (decisión previa) |
| S02 | **Hecho (lote 2)** | `/api/csp-report` + `report-uri` en la cabecera CSP (no cambia ninguna regla que bloquee). Los reportes quedan en los registros de Vercel. Ver `docs/seguridad/csp-reporting.md` |
| S03 | Parcial | Sesión de estudiante de 8 h; el docente usa TOTP. Sin aviso previo al vencer |
| S04, S05 | Falta | Hay límites por IP; las consultas de alerta están en `docs/seguridad/rate-limiting.md` |
| I01, I03 | Ya existía | Salida de la página por pérdida de foco o pestaña oculta: 1 justificada, la 2ª bloquea |
| I02 | Hecho (lote 2b) | Interruptor «Bloquear copiar y pegar» por examen (apagado por defecto), eventos `copia/pegado/corte` en el reporte. Migración 0040; diseño en `docs/integridad/copia-pega-diseno.md` |
| I04 | Ya existía | `aleatorio_preguntas` y `aleatorio_opciones` con semilla por intento |
| I05, I07 | Falta | Sin pool de preguntas ni huella de navegador |
| I06 | **Hecho (lote 2)** | Pestaña «Integridad» del examen: severidad, filtros, línea de tiempo y CSV. Sin cambios de base de datos. Nivel: local (pruebas + navegador). Ver `docs/integridad/reporte.md` |
| O01 | **Hecho (lote 5)** | Registro de errores propio: `src/lib/errores.ts` + `/api/error-cliente` (líneas `error-cliente` en Vercel Logs). Ver `docs/operacion/errores.md` |
| O03 | Falta | Sin métricas |
| O02 | **Hecho (lote 2)** | `GET /api/health` público y mínimo + `scripts/salud.sql` privado (8 pruebas, todas en true en producción el 19/12/2026). Ver `docs/operacion/health-check.md` |
| O04 | Parcial | Vercel crea vistas previas por rama; no hay staging de base de datos |
| O05 | Ya existía | Job `pruebas-sql` en CI |
| O06 | **Hecho (lote 5)** | Job `e2e` en CI: Chromium real con la API simulada (`npm run test:e2e`: examen, copiar/pegar, errores). Sin secretos |
| U01–U04 | Parcial | Tema claro/oscuro y **alto contraste** ya existen (botón «Aa»: `BotonAjustes`, `data-contraste`, `public/tema.js`); falta documento de design system e i18n |
| C01, C02 | Ya existía | `clase_avance`, puente de avance en `MarcoClase` y vista del docente con completados |
| C03 | Falta | Sin versionado de clases |
| X01–X03 | Diseño escrito (lote 6) | Tokens de API, webhooks y LTI: `docs/diseno/extensibilidad.md` (X03 no recomendado). El resto de lo que falta: `docs/diseno/pendientes-futuros.md` |

## Orden propuesto
1. **Lote 1 (hecho):** examen del estudiante (E01, E03, E04).
2. **Lote 2 (hecho):** reporte de integridad (I06), `/api/health` (O02) y reportes CSP (S02). **Lote 2b (hecho):** bloqueo de copiar y pegar por examen (I02), con migración 0040 (pendiente de «aplica»).
3. **Lote 3 (hecho):** D01 filtros del Reporte, D02 clonar examen, D03 vista previa. Migración 0041 pendiente de «aplica».
4. **Lote 4 (hecho):** administración (A04 pantalla de auditoría sobre la vista, A02 roles, A03 flags).
5. **Lote 5 (hecho):** operación (backups documentados, error tracking, E2E en CI).
6. **Lote 6 (hecho):** extensibilidad; solo diseño escrito (X01–X03) y lista de pendientes con su razón.

Cada lote que toque la base lleva migración aditiva con RLS y rollback, y se aplica solo con «aplica».
