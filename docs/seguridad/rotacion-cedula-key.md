# Rotación de `CEDULA_KEY` (y de `PEPPER`)

> **Estado: la rotación NO está soportada por el código.** Este documento explica el riesgo, qué hay hoy y el procedimiento recomendado para cuando se implemente. **No cambies `CEDULA_KEY` ni `PEPPER` en producción con el código actual:** dejarías ilegibles todas las cédulas guardadas y/o nadie podría iniciar sesión.

## Dónde se usa

Todo está en `supabase/functions/_shared/seguridad.ts`.

| Secreto | Función | Qué protege | Se guarda en |
|---|---|---|---|
| `CEDULA_KEY` | `cifrar()` / `descifrar()` — AES-256-GCM, IV aleatorio de 12 bytes; formato guardado `iv.texto` en base64 | La cédula completa | `estudiante.cedula_cifrada` |
| `PEPPER` | `busquedaCedula()` — HMAC-SHA256 de la cédula normalizada | Permite **buscar** al estudiante sin guardar la cédula en claro | `estudiante.cedula_busqueda` (única) |

Quién los usa:

- `estudiante-auth`: `busquedaCedula` (buscar al entrar) y `descifrar` (validar la clave nueva contra la cédula).
- `admin-estudiantes`: `cifrar` + `busquedaCedula` (alta e importación), `descifrar` (listas enmascaradas, regenerar código).
- `admin-evaluaciones`: `descifrar` (reportes y Excel, que llevan la cédula completa; cada descarga queda en la auditoría).

La base de datos **no puede** descifrar: la clave solo existe en las funciones. Por eso un recifrado no se puede hacer con SQL puro.

## Riesgos de rotar

| Riesgo | Consecuencia |
|---|---|
| Cambiar `CEDULA_KEY` sin recifrar | `descifrar` falla (AES-GCM detecta la clave equivocada): se rompen listas, reportes, Excel y regenerar códigos |
| Cambiar `PEPPER` sin recalcular `cedula_busqueda` | `busquedaCedula` da otro valor: **ningún estudiante puede entrar** y un alta duplicaría estudiantes |
| Perder la clave anterior antes de terminar | Datos irrecuperables |
| Recifrar a medias y que falle | Filas con dos claves distintas; sin doble clave, la mitad no se lee |
| Respaldos viejos | Un respaldo anterior a la rotación solo se lee con la clave anterior |
| Hacerlo con un examen en curso | Los estudiantes no entrarían o no se verían en el panel |

## Qué existe hoy y qué falta

| Pieza | Estado |
|---|---|
| Una sola `CEDULA_KEY`, validada a 32 bytes | **Implementado** |
| Cifrado autenticado (AES-GCM) con IV aleatorio | **Implementado** |
| Doble clave (leer con la anterior si falla la nueva) | **Pendiente** |
| Script o función de recifrado por lotes | **Pendiente** |
| Recalculo de `cedula_busqueda` con otro `PEPPER` | **Pendiente** |
| Prueba automática de rotación | **Pendiente** |
| Auditoría de la rotación (`rotar_cedula_key`) | **Pendiente** |

## Cambio mínimo futuro (a decidir por el propietario)

Pensado para tocar lo menos posible:

1. **Doble clave en `descifrar()`**: si existe el secreto `CEDULA_KEY_ANTERIOR`, intentar con `CEDULA_KEY` y, si falla, con la anterior. `cifrar()` usa siempre la nueva. Como AES-GCM autentica, un fallo es fiable y no hace falta cambiar el formato guardado.
2. **Función de recifrado** `admin-estudiantes` → acción `recifrar_cedulas` (docente con 2FA, por lotes de unas 50 filas): para cada fila de `estudiante`, `descifrar` → `cifrar` → actualizar. Es **idempotente**: repetirla no daña nada. Devuelve cuántas filas quedaron con la clave nueva, y deja un registro en `registro_auditoria` con **solo conteos**.
3. **Prueba:** una prueba de Deno (`cifrar` con A, `descifrar` con B+anterior A) y una verificación en SQL del total de filas.
4. **`PEPPER`: no rotar salvo sospecha de filtración.** Si hiciera falta, solo en ventana de mantenimiento: el mismo recifrado recalcula `cedula_busqueda` de **todas** las filas con el pepper nuevo en una sola transacción, y el secreto se cambia justo después. (`cedula_busqueda` es única: no se pueden tener dos peppers a la vez sin una columna nueva.)

No se implementó ahora porque el pedido es no hacer rotaciones complejas sin pruebas ni decisión del propietario.

## Procedimiento recomendado (cuando exista el soporte)

1. **Decidir si hace falta.** Motivos válidos: sospecha de filtración, salida de alguien con acceso a los secretos, política institucional. Si no hay motivo, no se rota: cada rotación es un riesgo.
2. **Respaldo y copia de claves.** Respaldo completo de la base (Supabase → Database → Backups) y copia de `CEDULA_KEY` y `PEPPER` actuales en el gestor de contraseñas, con la fecha. **Comprueba que el respaldo se puede abrir.**
3. **Ventana de mantenimiento.** Sin exámenes en curso ni abiertos en las próximas horas (revisa el panel en vivo). Avisa al docente.
4. **Clave nueva.** `openssl rand -base64 32`. Guárdala en el gestor **antes** de usarla.
5. **Doble clave.** `supabase secrets set CEDULA_KEY_ANTERIOR=<la vieja> CEDULA_KEY=<la nueva>` y volver a desplegar `estudiante-auth`, `admin-estudiantes` y `admin-evaluaciones` (las tres importan `seguridad.ts`; subir `_shared/`).
6. **Comprobar que todo sigue legible** antes de recifrar: abrir la lista de estudiantes y descargar un reporte de prueba.
7. **Recifrar** con la acción de recifrado hasta que el pendiente sea 0.
8. **Verificar** (abajo).
9. **Retirar la clave anterior** del secreto `CEDULA_KEY_ANTERIOR` **solo después** de una semana sin problemas. Conserva la copia cifrada en el gestor mientras existan respaldos que la necesiten.

## Cómo validar que los datos siguen legibles

- Total de estudiantes: `select count(*) from public.estudiante;` debe coincidir con las filas que reporta el recifrado.
- Entrar como un estudiante de prueba (cédula + código): debe funcionar.
- Como docente: lista de estudiantes (cédulas enmascaradas visibles), descarga del Excel de un reporte (cédula completa) y «Regenerar código» de un estudiante de prueba.
- Sin `CEDULA_KEY_ANTERIOR` (en un entorno de pruebas), todas esas acciones deben seguir funcionando. Esa es la señal de que el recifrado terminó.
- La auditoría registra la operación (cuando exista la acción).

## Checklist de rollback

- [ ] No borraste `CEDULA_KEY_ANTERIOR` ni el respaldo.
- [ ] Si falla antes de recifrar: volver `CEDULA_KEY` al valor anterior y redesplegar (los datos no cambiaron).
- [ ] Si falla a mitad del recifrado: dejar **ambas** claves puestas; con doble clave todo se lee. Corregir y repetir el recifrado (es idempotente).
- [ ] Si el recifrado terminó mal: restaurar el respaldo en un proyecto de pruebas, comprobar que se lee con la clave anterior y decidir con el propietario.
- [ ] Anota lo ocurrido en `docs/ESTADO.md`.

## Otras notas

- Los sellos y códigos de verificación (`sello_reporte`, `codigo_verificacion`) **no** dependen de `CEDULA_KEY` ni de `PEPPER`: no cambian al rotar.
- Los códigos de acceso de los estudiantes se guardan con Argon2id y **no** dependen de estas claves.
- **No** se debe rotar para «probar»: úsalo solo en un proyecto de pruebas con datos falsos.
