# Plataforma de evaluaciones — guía para quien continúe el trabajo

Responder siempre en español, con lenguaje simple y directo. Al entregar cambios en zip: solo archivos nuevos o modificados (con rutas relativas), más un título de commit sugerido y una descripción corta.

## Qué es
MVP para un docente-administrador en dos universidades (UNERMB y PSM) con aislamiento estricto de datos. Estudiantes y docente usan la misma app.
Stack: React 18 + Vite + TypeScript + react-router-dom · Supabase (Postgres con RLS, Auth con TOTP aal2 para el docente, Edge Functions en Deno, Storage `entregas`) · Vercel.

## Reglas que no se rompen
- Toda tabla lleva `universidad_id`; claves foráneas compuestas; las funciones auxiliares están revocadas a `public/anon/authenticated` y concedidas solo a `service_role`.
- El estudiante nunca habla con la base: solo con Edge Functions (`estudiante-auth`, `estudiante-examen`) y la identidad sale de la cookie HttpOnly `est_sess`, nunca de lo que mande el navegador.
- Las respuestas correctas nunca llegan al estudiante, salvo por `resultado_intento` / `detalle_resultado` y solo si `mostrar_correctas` lo permite (`nunca | al_entregar | al_cerrar`).
- CSP `script-src 'self'`: no hay scripts en línea. Única excepción: `/api/clase` (clases interactivas), que entrega HTML ajeno dentro de un recuadro aislado (`sandbox`, sin conexiones) y solo con un pase firmado (ver `docs/CLASES.md`). Las clases viven en `clases/` o en el bucket privado `clases` (subidas desde el panel, 0031; borrado, 0032), nunca en `public/`. **Cada clase lleva un diseño propio** (paleta, tipografía, forma y portada distintas de las demás; ver «Cada clase, un diseño distinto» en `docs/CLASES.md`).
- La auditoría es de solo inserción. Por defecto nada se borra: lo que se anula se archiva. Única excepción (0028): el docente puede «Borrar definitivamente» una unidad curricular o un estudiante, con confirmación escrita, con casilla extra si hay notas publicadas (0029), y nunca si tienen reportes sellados. `registro_auditoria` y `sello_reporte` siguen siendo intocables; `evento_intento` solo se borra dentro de esas dos funciones.
- Las notas son siempre enteras (0034): se redondean hacia arriba desde ,5 (11,5 → 12). Lo hacen `recalcular_intento`, `calificar_entrega`, `calificar_entrega_rubrica` y, como red de seguridad, el trigger `nota_entera` en `intento_examen` y `entrega`. Las notas anteriores a 0034 no se tocaron.
- Nunca subir al repositorio cédulas, nombres reales, respaldos ni `.env`.

## Estructura
- `supabase/migrations/` 0001–0045, en orden. No renombrar ni reordenar; una migración nueva = el siguiente número.
- `supabase/functions/` (`_shared/` + 8 funciones; `ia-preguntas` e `ia-calificar` se despliegan CON verificación de JWT). `estudiante-auth`, `estudiante-examen`, `verificar-publico` y `clase-archivo` se despliegan con `--no-verify-jwt`.
- `supabase/tests/` pruebas SQL (necesitan Postgres vacío + `00_stub_supabase.sql`; ver README).
- `plantillas/eval3.json` Evaluación 3 real (reglas del examen aplicado).
- `src/pages/docente`, `src/pages/estudiante`, `src/components`, `src/lib`.
- `api/clase.ts` (función de Vercel que entrega las clases), `clases/` (HTML de las clases), `scripts/preparar-clase.mjs`, `public/clases-fuentes/`.
- `clases-src/` (fuente del formato unificado de clases) y `scripts/construir-clase.mjs`: las clases que tienen `clases-src/clases/<nombre>.data.js` se generan; su `.html` no se edita a mano (`npm run test:clases`). Ver `docs/clases/guia-autoria.md`.
- **Antes de crear o cambiar una clase, leer `docs/clases/guia-diseno.md`** (orden de la clase, redacción, tablas, iconos e identidad de cada universidad) y ajustar el contenido a esa guía.
- `docs/` plan de migración de eval3 y estado de los hitos; `docs/arquitectura.md` (mapa del código), `docs/testing.md`, `docs/auditoria.md` y `docs/seguridad/` (autenticación de funciones, secretos, límites de intentos, rotación de `CEDULA_KEY`). Una función de Edge nueva se añade a `supabase/config.toml` y a `docs/seguridad/edge-functions-auth.md`.

## Comandos
```
npm run typecheck && npm run build   # build necesita VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (valores falsos sirven)
npm run test:csv && npm run test:barajar && npm run test:calc && npm run test:pase && npm run test:preparar && npm run test:ia && npm run test:cedula
# SQL: npm run test:sql:ci con un Postgres LOCAL vacío (ver docs/testing.md); todas deben pasar antes de aplicar una migración a producción
```

## Trampas conocidas
- `NULL` en cadenas booleanas de plpgsql; `psql :'var'` no se interpola dentro de `$q$`; un `jsonb ->` necesita entero; `CREATE OR REPLACE` conserva permisos, `CREATE FUNCTION` nuevo no (hay que conceder a `service_role`).
- Deno: una respuesta 204 debe llevar cuerpo `null`.
- Las funciones `es_correcta_calculada`, `esperado_calculada`, `respuesta_correcta_texto` y `validar_pregunta` se redefinen en migraciones posteriores: la versión vigente es la de la migración más reciente que las toca (hoy 0010 para iniciar/guardar/enviar, 0009 para las numéricas, 0011 para desbloqueos y bloqueo de ingreso y 0017 para `esperado_calculada`).
- Al desplegar una función hay que subir también sus archivos de `_shared/`.
- `CLASES_SECRETO` debe ser el mismo valor en los secretos de Supabase y en las variables de Vercel. El bloque «pase» de `supabase/functions/_shared/pase.ts` está copiado tal cual en `api/clase.ts` (Vercel no importa archivos entre funciones de forma fiable): cambiar uno exige cambiar el otro (`npm run test:pase` lo comprueba).
- `IP_SECRETO` (Vercel y Supabase, mismo valor): `api/proxy.ts` firma la IP real y `_shared/ip.ts` la verifica; el bloque «ip» está copiado en ambos (`npm run test:ip`). Orden de activación en `docs/IP_REAL.md`: primero Vercel, luego redesplegar funciones, al final el secreto en Supabase.
- Cifrado de cédulas: vive en `supabase/functions/_shared/cedula.ts` (`seguridad.ts` lo reexporta). `CEDULA_KEY_ANTERIOR` existe **solo durante una rotación** (acción `recifrar_cedulas`, `scripts/recifrar-cedulas.mjs`); `PEPPER` no se puede rotar. Guía: `docs/seguridad/rotacion-cedula-key.md`. Al desplegar funciones, sube también `_shared/cedula.ts`.
- `src/lib/sello.ts` y `supabase/functions/_shared/sello.ts` son el mismo archivo (el servidor sella, el navegador recalcula): cambiar uno exige cambiar el otro (`npm run test:sello`).

- `supabase/functions/_shared/ia.ts` (adaptador Gemini/OpenAI/simulado) y `docs/IA.md`: la IA solo crea borradores (`pregunta_ia`); nunca escribe en `pregunta`.
- Sugerencia de nota con IA (0045, función `ia-calificar`): criterios privados en `criterio_correccion`; la IA nunca escribe en `respuesta`. Prueba: `supabase/tests/ia_correccion.sql`.
- Clases en vivo (0027): solo enlace de videollamada validado en la base; el enlace llega al estudiante únicamente en la ventana de entrada. Ver `docs/CLASES_EN_VIVO.md` (incluye pendientes).

- Examen del estudiante (`RendirExamen.tsx`): la copia local usa `ev:resp:`, `ev:pos:`, `ev:marc:`, `ev:envio:` y `ev:salida:` por intento; la espera de reintento y los textos del indicador viven en `src/lib/reintento.ts` (`npm run test:reintento`). Ver `docs/estudiante/`.
- Integridad y salud: reporte en `src/lib/integridad.ts` + `src/pages/docente/IntegridadEvaluacion.tsx` (`npm run test:integridad`); `api/health.ts` y `api/csp-report.ts` (`npm run test:csp`); `scripts/salud.sql` (revisión de la base, solo lectura). La CSP de `vercel.json` lleva `report-uri /api/csp-report`: si se cambia la CSP, conservarlo.
- Bloqueo opcional de copiar/pegar por examen (0040): columna `evaluacion.bloquear_copia_pega` (congelada fuera de borrador), rutas `integridad` y `evento` de `estudiante-examen`; falla abierta. Prueba: `supabase/tests/copia_pega.sql`.
- Sorteo sin repetir (0044): `"unico": true` en un grupo de `plantilla.grupos` reparte primero las preguntas menos usadas. Prueba: `supabase/tests/sorteo_unico.sql`.
- Clonar examen (0041): función `clonar_evaluacion` (solo `service_role`), acción `clonar_evaluacion` de `admin-evaluaciones`; la copia nace en borrador, sin fechas ni notas. Vista previa del examen: `VistaPreviaExamen.tsx` (solo lectura). Prueba: `supabase/tests/clonar_evaluacion.sql`.
- Auditoría (lote 4): `src/pages/docente/Auditoria.tsx` + `src/lib/auditoria.ts` (`npm run test:auditoria`), solo lee `auditoria_docente_v`; nunca mostrar `clave/calculo/opciones/respuestas_aceptadas/enunciado`. Roles/flags: solo diseño en `docs/admin/`.
- Operación (lote 5): errores del navegador en `src/lib/errores.ts` + `api/error-cliente.ts` (`npm run test:errores`; el bloque de limpieza está copiado en ambos); job `e2e` de CI con `npm run test:e2e` (`tests/manual/*.cjs`); respaldos manuales en `docs/operacion/backups.md` (plan Supabase gratuito).
- Diseños sin implementar (API, webhooks, LTI, pool de preguntas, etc.): `docs/diseno/`.
- Estadísticas con discriminación (0042, `src/lib/discriminacion.ts`, `npm run test:discriminacion`) y exportar ficha de estudiante (0043, acción `exportar_ficha` de `admin-estudiantes`: nunca incluir cédula completa, códigos, IP ni respuestas). Pruebas SQL: `discriminacion.sql`, `exportar_ficha.sql`.
- Revisión UX y mejoras de interfaz: `docs/ux/revision-ux.md` (comprobante del examen, `AyudaBreve`, Auditoría como botón de cabecera).
- Plan de mejoras y su estado: `docs/roadmap-diagnostico.md`; pruebas pendientes en navegador real: `docs/verificacion-manual.md`.

## Estado
Ver `docs/ESTADO.md`. Plan de traer los datos y funciones de eval3: `docs/PLAN_MIGRACION_EVAL3.md`.
