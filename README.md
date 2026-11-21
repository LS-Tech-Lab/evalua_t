# Plataforma de evaluaciones y talleres — Hitos 1 y 2

Base del MVP: dos universidades aisladas en una misma instalación, acceso del docente (correo + clave + 2FA), acceso del estudiante (cédula + código), cursos, estudiantes (manual y CSV) y manejo de códigos. El hito 2 agrega banco de preguntas y exámenes en línea (ver abajo). Los talleres llegan en el hito 3.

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
| Pruebas | `supabase/tests/*.sql`, `tests/*.test.ts` |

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
6. **Funciones:** `supabase functions deploy estudiante-auth --no-verify-jwt`, `supabase functions deploy estudiante-examen --no-verify-jwt` y `supabase functions deploy admin-estudiantes`.
6b. **Hito 2.** Ejecuta también `0003_hito2_examenes.sql`. Los intentos vencidos se cierran solos al abrirlos o enviarlos; si tu proyecto tiene `pg_cron`, la migración programa además un cierre cada minuto (si no lo tiene, ese paso se omite sin error).
7. **App.** Copia `.env.example` a `.env.local`, completa los dos valores y ejecuta `npm install && npm run dev`. Para publicar, cambia la URL en `vercel.json` por la de tu proyecto y despliega en Vercel con las dos variables `VITE_*`.

## Hito 2: cómo se usa

**Docente:** *Banco de preguntas* (opción múltiple, verdadero/falso, respuesta corta, ensayo) → *Evaluaciones* → crea una en borrador, agrega preguntas del banco (se **copian**: editar el banco después no cambia el examen), define ventana de apertura/cierre, tiempo límite e intentos → publícala. Una evaluación publicada ya no se edita; para cambiarla hay que despublicarla. Los ensayos se califican en *Calificar*; la nota queda vacía mientras haya ensayos pendientes.

**Estudiante:** *Mis evaluaciones* → Comenzar. Una pregunta por pantalla, autoguardado cada 3 s tras cambiar, temporizador que sigue el reloj del servidor, y envío automático al llegar a 0. Si cierra el navegador, el tiempo sigue corriendo y puede continuar con el mismo intento.

## Primer uso

Entra en `/docente/ingresar`, escanea el QR con una aplicación autenticadora y escribe el código. Después: elige universidad → crea un curso → ábrelo → agrega estudiantes (manual o CSV) → descarga la lista de códigos (se muestra **una sola vez**). El estudiante entra desde la página principal con su cédula y su código.

CSV de ejemplo:

```csv
nombre,cedula,codigo
Ana Pérez,V-12345678,
Luis Gómez,V-87654321,
```

## Pruebas

```bash
npm run test:csv                       # lectura de CSV y protección de fórmulas
npm run test:barajar                   # orden aleatorio estable por intento
npm run typecheck && npm run build     # compila la app

# Aislamiento y funciones (necesitan un Postgres vacío; el stub imita lo mínimo de Supabase)
psql -f supabase/tests/00_stub_supabase.sql
psql -f supabase/migrations/0001_hito1_base.sql
psql -f supabase/migrations/0002_funciones_servidor.sql
psql -f supabase/migrations/0003_hito2_examenes.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/aislamiento.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/funciones.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/examenes.sql
```

## Qué está probado y qué no

Probado aquí:
- Migraciones y aislamiento entre universidades (30 comprobaciones), funciones de seguridad, CSV y compilación de la app.
- Hito 2 en SQL (97 comprobaciones): reglas de ventana, tiempo e intentos, autocorrección de los 4 tipos, ensayos pendientes, copia de preguntas, edición bloqueada tras publicar, aislamiento entre universidades y que el estudiante nunca recibe las respuestas correctas.
- Las tres funciones del servidor pasan la revisión de tipos de Deno.
- La pantalla del estudiante en un navegador real (celular 390×844) con la API simulada: iniciar, responder, autoguardado, volver atrás, confirmar con preguntas sin responder, envío y envío automático al agotarse el tiempo.

**No probado todavía:** las funciones corriendo en Supabase real, el flujo de 2FA con Supabase Auth, y las pantallas del docente (banco, evaluaciones, calificar) en un navegador. Antes del piloto haz una evaluación de punta a punta con tu proyecto: crear preguntas, armar y publicar, rendirla como estudiante de cada universidad, calificar un ensayo.

**Fuera del hito 2 (hito 3):** vista previa del examen como estudiante, publicar notas y avisos dentro de la plataforma, talleres con archivos, reportes y exportación.

## Decisiones a tener en cuenta

- **Un código por universidad, no por curso.** Un estudiante con varios cursos en la misma universidad usa el mismo código. Lo pidió el diseño (código único por membresía).
- **Una cédula, un solo código activo por universidad, y distinto entre universidades.** Así, cédula + código siempre apunta a una única membresía.
- **El estudiante no entra a tablas.** Todo pasa por funciones del servidor con la universidad tomada de su sesión.
- **La cookie del estudiante necesita el mismo sitio que la app.** Por eso `vercel.json` (y el proxy de Vite en desarrollo) reenvían `/api/estudiante/*` a la función.
