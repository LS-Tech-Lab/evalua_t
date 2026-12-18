# Rotación de `CEDULA_KEY` (y de `PEPPER`)

> **Estado:** `CEDULA_KEY` **ya se puede rotar** con el procedimiento de abajo (doble clave + recifrado por tandas, con prueba automática). **`PEPPER` todavía no se puede rotar.** Nunca cambies `CEDULA_KEY` «de golpe» (sin poner la anterior en `CEDULA_KEY_ANTERIOR`): dejarías ilegibles todas las cédulas guardadas.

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
| Una `CEDULA_KEY`, validada a 32 bytes, con mensaje claro si está mal | **Implementado** |
| Cifrado autenticado (AES-GCM) con IV aleatorio | **Implementado** |
| Doble clave: si una cédula no abre con `CEDULA_KEY`, se prueba con `CEDULA_KEY_ANTERIOR` (`supabase/functions/_shared/cedula.ts`) | **Implementado** |
| Recifrado por tandas: acción `recifrar_cedulas` de `admin-estudiantes` y `scripts/recifrar-cedulas.mjs` | **Implementado** |
| Auditoría de cada tanda (`recifrar_cedulas`, solo conteos) | **Implementado** |
| Prueba automática (`npm run test:cedula`, corre en el CI) | **Implementado** (cubre la lógica de cifrado; la acción de la función no tiene prueba automática, igual que el resto de las funciones de Deno) |
| Rotar `PEPPER` | **Pendiente** (ver abajo) |

## Cómo funciona lo implementado

- **Lectura:** `descifrar()` prueba primero `CEDULA_KEY`; si falla (AES-GCM nunca devuelve basura con una clave equivocada) y existe `CEDULA_KEY_ANTERIOR`, prueba con esa. Todas las funciones que leen cédulas (`estudiante-auth`, `admin-estudiantes`, `admin-evaluaciones`) lo usan sin cambios.
- **Escritura:** `cifrar()` usa **siempre** la clave nueva. Un alta o importación hecha durante la rotación ya queda con ella.
- **Recifrado (`recifrar_cedulas`):** recorre la tabla `estudiante` ordenada por `id`, por tandas de 50 (máximo 200). Por cada fila: si abre con la clave nueva, no hace nada; si solo abre con la anterior, la cifra de nuevo, **comprueba que el valor nuevo se abre con la clave nueva** y recién entonces lo guarda (solo si la fila no cambió mientras tanto). Si ninguna clave la abre, **no la toca** y la reporta. Repetirlo no daña nada.
- **Qué devuelve:** solo conteos y los `id` de filas ilegibles; nunca cédulas. Con `simular: true` (o `--simular` en el script) cuenta sin escribir nada.
- **Diferencias de `PEPPER`:** además compara la huella de búsqueda guardada con la que daría el `PEPPER` actual. Si hay diferencias, nadie de esas filas podría entrar: se informa, no se corrige.
- **Alcance:** `estudiante` es una tabla global (sin `universidad_id`), así que la acción revisa a **todos** los estudiantes, no solo a los de la universidad desde la que se llama. La auditoría queda con la universidad del docente que la ejecuta.

## `PEPPER`: no rotar salvo sospecha de filtración

`cedula_busqueda` es única y se calcula con el `PEPPER`; no se pueden tener dos a la vez sin una columna nueva. Si hiciera falta rotarlo: solo en ventana de mantenimiento, recalculando `cedula_busqueda` de **todas** las filas (se puede, porque `CEDULA_KEY` permite leer las cédulas) en una sola transacción y cambiando el secreto justo después. **No está implementado**; requiere decisión del propietario y pruebas propias.

## Procedimiento de rotación de `CEDULA_KEY`

1. **Decidir si hace falta.** Motivos válidos: sospecha de filtración, salida de alguien con acceso a los secretos, política institucional. Si no hay motivo, no se rota: cada rotación es un riesgo.
2. **Respaldo y copia de claves.** Respaldo completo de la base (Supabase → Database → Backups) y copia de `CEDULA_KEY` y `PEPPER` actuales en el gestor de contraseñas, con la fecha. **Comprueba que el respaldo se puede abrir.**
3. **Ventana de mantenimiento.** Sin exámenes en curso ni abiertos en las próximas horas (revisa el panel en vivo). Avisa al docente.
4. **Clave nueva.** `openssl rand -base64 32`. Guárdala en el gestor **antes** de usarla.
5. **Doble clave.** `supabase secrets set CEDULA_KEY_ANTERIOR=<la vieja> CEDULA_KEY=<la nueva>` y volver a desplegar `estudiante-auth`, `admin-estudiantes` y `admin-evaluaciones` (las tres importan `seguridad.ts`, que ahora usa `cedula.ts`: sube **toda** la carpeta `_shared/`). Hazlo con la versión del código que ya trae `cedula.ts`; sin ella, `CEDULA_KEY_ANTERIOR` no se usa.
6. **Comprobar que todo sigue legible** antes de recifrar: abrir la lista de estudiantes y descargar un reporte de prueba. Luego una **simulación**, que no cambia nada: `node scripts/recifrar-cedulas.mjs --simular` (variables en el encabezado del script). Debe dar 0 ilegibles y 0 diferencias de búsqueda.
7. **Recifrar:** el mismo comando sin `--simular`. Si termina con código 0, todo quedó en la clave nueva. Si dice «conflictos», repítelo.
8. **Verificar** (abajo). Vuelve a correr la simulación: debe decir `Faltan por recifrar: 0`.
9. **Retirar la clave anterior** del secreto `CEDULA_KEY_ANTERIOR` **solo después** de una semana sin problemas. Conserva la copia cifrada en el gestor mientras existan respaldos que la necesiten.

## Cómo validar que los datos siguen legibles

- Total de estudiantes: `select count(*) from public.estudiante;` debe coincidir con las filas que reporta el recifrado.
- Entrar como un estudiante de prueba (cédula + código): debe funcionar.
- Como docente: lista de estudiantes (cédulas enmascaradas visibles), descarga del Excel de un reporte (cédula completa) y «Regenerar código» de un estudiante de prueba.
- Quita `CEDULA_KEY_ANTERIOR` solo en un entorno de pruebas o tras la semana de espera: todas esas acciones deben seguir funcionando. Esa es la señal de que el recifrado terminó.
- La auditoría registra cada tanda con la acción `recifrar_cedulas` (solo conteos; ver `docs/auditoria.md`).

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
