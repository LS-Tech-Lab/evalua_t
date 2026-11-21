# Plataforma de evaluaciones y talleres — Hito 1

Base del MVP: dos universidades aisladas en una misma instalación, acceso del docente (correo + clave + 2FA), acceso del estudiante (cédula + código), cursos, estudiantes (manual y CSV) y manejo de códigos. Los exámenes y talleres llegan en los hitos 2 y 3.

## Qué incluye

| Parte | Dónde |
|---|---|
| Tablas, claves compuestas por universidad, RLS, auditoría de solo inserción | `supabase/migrations/0001_hito1_base.sql` |
| Funciones atómicas del servidor (sesiones, bloqueo, códigos, listados) | `supabase/migrations/0002_funciones_servidor.sql` |
| Ingreso del estudiante (`/login`, `/me`, `/logout`) | `supabase/functions/estudiante-auth` |
| Administración de estudiantes y códigos | `supabase/functions/admin-estudiantes` |
| Cifrado de cédula, Argon2id, códigos, tokens | `supabase/functions/_shared/seguridad.ts` |
| App del docente y del estudiante | `src/` |
| Pruebas | `supabase/tests/*.sql`, `tests/csv.test.ts` |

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
6. **Funciones:** `supabase functions deploy estudiante-auth --no-verify-jwt` y `supabase functions deploy admin-estudiantes`.
7. **App.** Copia `.env.example` a `.env.local`, completa los dos valores y ejecuta `npm install && npm run dev`. Para publicar, cambia la URL en `vercel.json` por la de tu proyecto y despliega en Vercel con las dos variables `VITE_*`.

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
npm run typecheck && npm run build     # compila la app

# Aislamiento y funciones (necesitan un Postgres vacío; el stub imita lo mínimo de Supabase)
psql -f supabase/tests/00_stub_supabase.sql
psql -f supabase/migrations/0001_hito1_base.sql
psql -f supabase/migrations/0002_funciones_servidor.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/aislamiento.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/funciones.sql
```

## Qué está probado y qué no

Probado aquí: las migraciones y el aislamiento entre universidades (30 comprobaciones sobre un Postgres 16), las funciones de seguridad (cédula, Argon2id, AES-GCM, HMAC), el lector de CSV, y que la app compila.

**No probado todavía:** las dos funciones del servidor corriendo en Supabase (Deno), el flujo de 2FA con Supabase Auth real y las pantallas en un navegador. Hay que hacer esa prueba con tu proyecto antes del piloto: ingreso del docente con 2FA, alta de un estudiante, ingreso del estudiante, regeneración y revocación, y misma cédula en las dos universidades.

## Decisiones a tener en cuenta

- **Un código por universidad, no por curso.** Un estudiante con varios cursos en la misma universidad usa el mismo código. Lo pidió el diseño (código único por membresía).
- **Una cédula, un solo código activo por universidad, y distinto entre universidades.** Así, cédula + código siempre apunta a una única membresía.
- **El estudiante no entra a tablas.** Todo pasa por funciones del servidor con la universidad tomada de su sesión.
- **La cookie del estudiante necesita el mismo sitio que la app.** Por eso `vercel.json` (y el proxy de Vite en desarrollo) reenvían `/api/estudiante/*` a la función.
