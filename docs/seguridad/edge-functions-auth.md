# Edge Functions: quién puede llamarlas y cómo se comprueba

Revisión hecha sobre el código de `supabase/functions/` y `supabase/config.toml` (dic 2026). Si cambias una función, actualiza este archivo.

## Por qué algunas van con `--no-verify-jwt`

Supabase, por defecto, rechaza cualquier llamada sin un JWT de Supabase Auth. Eso solo sirve para el **docente**, que tiene cuenta. Los **estudiantes no tienen cuenta**: entran con cédula + código y su identidad es una cookie propia (`est_sess`). Por eso las funciones del estudiante se despliegan con `--no-verify-jwt` y **la validación vive dentro de la función**. Quitar la verificación de Supabase no deja la función abierta, pero sí significa que, si se borra la validación del código, nada la reemplaza. Por eso cada una tiene un comentario al inicio que dice dónde está su validación.

`supabase/config.toml` declara `verify_jwt` de las 7 funciones, para que `supabase functions deploy` use el valor correcto aunque se olvide la bandera.

## Inventario

| Función | Archivo | `--no-verify-jwt` | Quién la llama | Cómo se autentica |
|---|---|---|---|---|
| `estudiante-auth` | `supabase/functions/estudiante-auth/index.ts` | Sí | Estudiante (vía `/api/estudiante/*` de Vercel) | `/login`: cédula + código (Argon2id). `/me`, `/logout`, `/cambiar-clave`: cookie `est_sess` |
| `estudiante-examen` | `supabase/functions/estudiante-examen/index.ts` | Sí | Estudiante (vía `/api/examen/*`) | Cookie `est_sess`, validada contra la base en **toda** ruta |
| `verificar-publico` | `supabase/functions/verificar-publico/index.ts` | Sí | Cualquiera (página `/verificar`) | Ninguna, **pública a propósito**; límite por IP y respuesta mínima |
| `clase-archivo` | `supabase/functions/clase-archivo/index.ts` | Sí | Solo `api/clase.ts` (Vercel), servidor a servidor | Pase firmado con HMAC (`CLASES_SECRETO`) |
| `admin-estudiantes` | `supabase/functions/admin-estudiantes/index.ts` | No (JWT) | Docente | JWT de Supabase + `exigirDocente()` |
| `admin-evaluaciones` | `supabase/functions/admin-evaluaciones/index.ts` | No (JWT) | Docente | JWT de Supabase + `exigirDocente()` |
| `ia-preguntas` | `supabase/functions/ia-preguntas/index.ts` | No (JWT) | Docente | JWT de Supabase + `exigirDocente()` |
| `ia-calificar` | `supabase/functions/ia-calificar/index.ts` | No (JWT) | Docente | JWT de Supabase + `exigirDocente()` |

## Detalle de las funciones sin verificación de JWT

### `estudiante-auth` — credencial: cédula + código

- **Antes de cualquier operación:** exige la cabecera `x-requested-with: plataforma` (defensa extra contra otros sitios; CORS solo permite `ORIGENES_PERMITIDOS`).
- **Qué valida:** `/login` normaliza la cédula, busca al estudiante por `HMAC(cédula, PEPPER)` y verifica el código con Argon2id contra todos sus códigos activos (uno por universidad). Se verifica siempre al menos un hash (falso si no hay) para que el tiempo no delate si la cédula existe. El mensaje de error es siempre el mismo.
- **Qué no se toma del cuerpo:** la universidad y la membresía salen del código que acertó, no de lo que envía el navegador.
- **Sesión:** token aleatorio de 32 bytes; en la base solo se guarda su SHA-256. Cookie `HttpOnly; Secure; SameSite=Lax`. Dura 8 h y se cierra tras 30 min sin actividad (`validar_sesion_estudiante`).
- **Control de fuerza bruta:** tope por IP, bloqueo por estudiante + red y tope general. Ver `rate-limiting.md`.
- **Riesgo conocido:** la clave temporal (últimos 4 dígitos de la cédula) es débil hasta el primer ingreso. Decisión pendiente del propietario (ver «Decisiones pendientes» abajo).

### `estudiante-examen` — credencial: cookie de sesión

- **Antes de cualquier operación:** misma cabecera `x-requested-with` y luego `exigirEstudiante()` (`_shared/sesion.ts`), que valida el hash del token en la base. Sin cookie o con una vencida responde 401 y borra la cookie.
- **Sesión restringida:** si el estudiante entró con la clave temporal, `exigirEstudiante()` responde 403 `cambiar_clave` a todo.
- **Qué no se toma del cuerpo:** `membresiaId` y `universidadId` salen de la sesión. Lo que manda el navegador (ids de intento, de archivo, etc.) se pasa a funciones SQL que **vuelven a comprobar** que pertenezcan a esa membresía y universidad.
- **Cuerpo:** máximo 300 000 bytes, contados de verdad (`_shared/comun.ts`).
- **Respuestas correctas:** nunca se devuelven en las rutas de rendir el examen (ver `CLAUDE.md`).

### `verificar-publico` — pública

- **No hay credencial.** Lo justifica su función: que un tercero compruebe que un código o sello es auténtico.
- **Controles:** 30 consultas por IP cada 10 min; el código se corta a 80 caracteres; la huella debe ser hexadecimal; solo la ruta `/consultar`.
- **Qué devuelve:** lo mínimo (`verificar_codigo_publico`, migraciones 0012 y 0013): nombre abreviado, evaluación, fecha, y la nota solo si las notas están publicadas. Un sello de reporte muestra totales, nunca nombres ni cédulas.

### `clase-archivo` — credencial: pase firmado

- **Antes de cualquier operación:** exige `CLASES_SECRETO` de al menos 32 caracteres (si no, 503) y verifica el pase (`_shared/pase.ts`): firma HMAC-SHA256 (comparación en tiempo constante), vigencia de 4 h, forma de cada campo.
- **Qué no se toma del cuerpo:** nada, solo el pase. La universidad, la clase y el archivo salen **del pase firmado**, y la función comprueba que esa clase exista en esa universidad.
- **Quién emite pases:** `estudiante-examen` (ruta `clase-pase`, tras comprobar matrícula) y `admin-evaluaciones` (docente). Las funciones de Vercel (`api/clase.ts`) los verifican de nuevo.
- **Riesgo:** no tiene tope de intentos propio. Adivinar una firma HMAC-SHA256 no es viable; quedaría solo el costo de las peticiones. Seguimiento propuesto en `rate-limiting.md`.

## Detalle de las funciones con verificación de JWT (docente)

Las tres comparten `exigirDocente()` en `_shared/comun.ts`. Lo hace **antes** de leer cualquier acción:

1. El cuerpo debe traer `universidad_id` (UUID).
2. Debe haber `Authorization: Bearer <jwt>`; `admin.auth.getUser(jwt)` valida firma y vigencia.
3. El JWT debe tener `aal2` (segundo factor). El `aal` se lee del payload **después** de que `getUser` confirmó que el token es auténtico.
4. Debe existir una fila en `docente_universidad` para ese docente y esa universidad. **El `universidad_id` del cuerpo no se acepta por sí solo**: se acepta solo si el docente está vinculado a él.

Después, cada acción filtra por esa `universidadId` ya validada. Las llamadas a la base usan la clave de servicio (RLS no aplica), por eso el filtro por universidad lo hace el código y las funciones SQL reciben `p_universidad`.

- **Exportar ficha:** `admin-estudiantes` incluye `exportar_ficha` (A05): pasa por `exigirDocente()`, la función SQL es solo `service_role`, la cédula sale enmascarada y queda en la auditoría.
- **Acciones de mantenimiento:** `admin-estudiantes` incluye `recifrar_cedulas` (rotación de `CEDULA_KEY`). Pasa por el mismo `exigirDocente()`, no devuelve cédulas y queda en la auditoría. Como `estudiante` es una tabla global, revisa a todos los estudiantes, no solo a los de la universidad del docente.
- **Control de intentos:** no hay límite propio, porque exigen JWT + 2FA. `ia-preguntas` tiene límites de uso y gasto en la base (`IA_MAX_POR_DIA`, `IA_TOPE_MENSUAL_USD`; ver `docs/IA.md`).
- **Registro:** las acciones delicadas se anotan en `registro_auditoria` (ver `docs/auditoria.md`).

## Resultado de la revisión

| Comprobación pedida | Resultado |
|---|---|
| Validan credencial antes de operar | Cumplen las 7. |
| No confían en el cuerpo para usuario, rol o universidad | Cumplen. El único dato de identidad del cuerpo es `universidad_id` del docente, que se contrasta con `docente_universidad`. |
| Aplican RLS o validación equivalente | Las funciones usan la clave de servicio; la equivalencia es el filtro por universidad en cada acción y en cada función SQL (tablas con `universidad_id` y claves foráneas compuestas). |
| Límite de intentos donde corresponde | `estudiante-auth` y `verificar-publico`: sí. `clase-archivo`: no (ver seguimiento). `estudiante-examen`: sin límite propio, protegida por sesión. |
| Documentado en el código | Añadido un comentario en `estudiante-auth` y `estudiante-examen`; las otras dos ya lo tenían. |
| `config.toml` completo | Faltaban `ia-preguntas`, `verificar-publico` y `clase-archivo`: añadidas. |

No se encontró ninguna función sensible sin validación; **no hubo que cambiar lógica**, solo comentarios y `config.toml`.

## Decisiones pendientes del propietario

- **Clave temporal por cédula** (punto 1 de la auditoría de dic 2026): sigue como está por decisión del propietario. Quien conozca la cédula de un estudiante que aún no ha entrado puede entrar con los 4 últimos dígitos. Mitigaciones actuales: cambio obligatorio en el primer ingreso (0015), bloqueos por intentos y la opción «Regenerar».

## Cómo comprobar (sin leer todo el código)

- Debe responder **401/403** una llamada directa sin credencial a `estudiante-examen`, `admin-estudiantes`, `admin-evaluaciones` e `ia-preguntas`, y **403** a `clase-archivo` con un pase inventado. Hazlo con `curl` contra tu proyecto de pruebas, nunca con datos reales.
- `grep -n "exigirDocente\|exigirEstudiante\|verificarPase" supabase/functions/*/index.ts`: cada función debe llamar a su validación antes del `switch` de acciones.
