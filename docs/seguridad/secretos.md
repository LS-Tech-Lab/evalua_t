# Secretos: dónde viven, qué nunca se sube y cómo rotarlos

Regla de oro: **un secreto nunca entra al repositorio, al chat, a un PR ni a una captura.** Se escribe en el panel del servicio que lo usa (o con `supabase secrets set` desde tu terminal) y se guarda una copia en un gestor de contraseñas **fuera del proyecto**.

## Lista de secretos

Revisada contra el código (`Deno.env.get`, `process.env`, `import.meta.env`).

| Secreto | Para qué | Dónde se configura | Si se pierde |
|---|---|---|---|
| `CEDULA_KEY` | Clave AES-256 (32 bytes en base64) que cifra la cédula de cada estudiante | **Supabase** → Edge Functions → Secrets | **Las cédulas guardadas no se pueden leer.** Sin copia no hay recuperación |
| `CEDULA_KEY_ANTERIOR` | **Solo durante una rotación:** la clave vieja, para seguir leyendo las cédulas aún no recifradas. Se quita al terminar | Supabase → Secrets | Sin ella, las cédulas viejas dejan de abrirse hasta recifrar |
| `PEPPER` | Clave del HMAC con el que se busca a un estudiante por cédula (`cedula_busqueda`) | **Supabase** → Secrets | Nadie puede iniciar sesión (no se encuentra al estudiante). Con `CEDULA_KEY` se podría recalcular |
| `ORIGENES_PERMITIDOS` | Lista de sitios que pueden llamar a las funciones (CORS). No es secreto, pero es configuración sensible | Supabase → Secrets | El navegador bloquea las llamadas |
| `IP_SECRETO` | Firma la IP real del visitante (Vercel → Supabase). ≥ 32 caracteres | **Vercel** (Production) **y** Supabase, **mismo valor** | Ver `docs/IP_REAL.md` (reversa: borrarlo en Supabase) |
| `CLASES_SECRETO` | Firma los pases de las clases. ≥ 32 caracteres | **Vercel y Supabase, mismo valor** | Las clases dejan de abrir (503/403) |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` | Proveedor de IA para generar preguntas | Supabase → Secrets | La IA responde «no configurada» |
| `IA_PROVEEDOR`, `IA_MODELO`, `IA_MAX_POR_DIA`, `IA_TOPE_MENSUAL_USD`, `IA_PRECIO_ENTRADA`, `IA_PRECIO_SALIDA` | Configuración de la IA (no son claves) | Supabase → Secrets | Se usan los valores por defecto (`docs/IA.md`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Acceso total a la base desde las funciones | Lo **inyecta Supabase** en las funciones; no se configura a mano | Rotarla en el panel invalida la anterior |
| `SUPABASE_URL` | Dirección del proyecto | La inyecta Supabase | — |
| Clave `anon` / *publishable* (`VITE_SUPABASE_ANON_KEY`) | Público por diseño: va dentro de la web | Vercel (variable `VITE_*`) y `.env.local` | Se regenera en el panel |
| `VITE_SUPABASE_URL` | Dirección del proyecto para la web | Vercel y `.env.local` | — |
| Contraseña y 2FA del docente | Acceso al panel | Supabase Auth (el docente) | Recuperación por correo |
| Token personal de Vercel / GitHub / Supabase CLI | Despliegues desde tu equipo | Tu gestor de contraseñas; **no** en el repo | Revocar en el servicio y crear otro |

> La clave `anon` es pública; **la de servicio (`service_role`) no lo es nunca**. Si la ves en el código de la web, en el navegador o en un archivo del repo, trátala como filtrada y rótala.

### Cómo generarlos

```bash
supabase secrets set CEDULA_KEY="$(openssl rand -base64 32)"
supabase secrets set PEPPER="$(openssl rand -base64 48)"
openssl rand -base64 48        # para IP_SECRETO y CLASES_SECRETO (pégalos en el panel, no en el chat)
```

`CEDULA_KEY` debe decodificar a **exactamente 32 bytes** (si no, la función falla con «CEDULA_KEY debe ser de 32 bytes en base64»). `IP_SECRETO` y `CLASES_SECRETO` deben tener **al menos 32 caracteres**.

## Qué nunca debe commitearse

- Cualquiera de los secretos de arriba, aunque sea «de prueba» o «ya vencido».
- Archivos `.env`, `.env.local`, `.env.*` (el `.gitignore` ya los excluye; **`.env.example` sí se sube**, solo con nombres y valores de ejemplo).
- Respaldos de la base (`respaldo_*.json`, `*.sql.bak`): tienen cédulas, nombres y notas.
- Listas de estudiantes, cédulas, códigos de acceso o capturas donde se vean.
- Tokens de GitHub, Vercel o Supabase CLI; claves de IA.

Comprobación rápida antes de un commit:

```bash
git diff --cached | grep -niE "service_role|CEDULA_KEY|PEPPER|IP_SECRETO|CLASES_SECRETO|GEMINI_API_KEY|sk-[A-Za-z0-9]{20}|eyJ[A-Za-z0-9_-]{30,}"
```

No debe imprimir nada que sea un **valor** (mencionar el nombre de una variable en un documento es normal). Si un secreto llegó a subirse, **rótalo de inmediato**: borrar el commit no basta, el valor queda en el historial y en las copias.

## Rotación básica

| Secreto | Procedimiento | Riesgo |
|---|---|---|
| `IP_SECRETO` | Crear uno nuevo → ponerlo primero en **Vercel** y publicar → luego en **Supabase**. Si se invierte el orden, todos los ingresos caen en el cubo «directa» y se bloquean entre sí (ver `docs/IP_REAL.md`) | Bajo |
| `CLASES_SECRETO` | Cambiar en Vercel y Supabase **a la vez**. Los pases emitidos (4 h) dejan de valer; el estudiante vuelve a abrir la clase | Bajo |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` | Crear la clave nueva en el proveedor → `supabase secrets set …` → revocar la anterior | Bajo |
| `SUPABASE_SERVICE_ROLE_KEY` | Rotar en el panel de Supabase (Settings → API) y volver a desplegar lo que la use | Medio |
| `CEDULA_KEY` | **Solo con el procedimiento de doble clave** (`CEDULA_KEY_ANTERIOR` + recifrado). Cambiarla de golpe deja las cédulas ilegibles. Ver `rotacion-cedula-key.md` | **Alto** |
| `PEPPER` | **No se puede rotar todavía** (la búsqueda de estudiantes depende de él). Ver `rotacion-cedula-key.md` | **Alto** |

Después de cualquier rotación: comprobar un ingreso de estudiante, un ingreso de docente y abrir una clase.

## Checklist antes de desplegar

- [ ] `git status` y `git diff --cached` sin secretos ni respaldos (comando de arriba).
- [ ] Existen en Supabase: `CEDULA_KEY`, `PEPPER`, `ORIGENES_PERMITIDOS` (con la dirección real de la web) y, si usas las clases, `CLASES_SECRETO`.
- [ ] `IP_SECRETO` y `CLASES_SECRETO` tienen **el mismo valor** en Vercel y en Supabase.
- [ ] Hay copia de `CEDULA_KEY` y `PEPPER` en un gestor de contraseñas, **fuera del proyecto**, y se probó que se puede leer.
- [ ] En Vercel solo hay variables `VITE_*` con la clave `anon` (nunca la de servicio).
- [ ] Respaldo de la base reciente (Supabase → Database → Backups).
- [ ] Cada función se despliega con la bandera correcta (`docs/seguridad/edge-functions-auth.md`) y con su carpeta `_shared/`.
- [ ] `npm run typecheck`, `npm run build` y `npm run test:sql:ci` en verde.

## Estado de la revisión (dic 2026)

- `.gitignore` excluye `.env`, `.env.*`, `*.local`, `respaldo_*.json` y `*.sql.bak`.
- `.env.example` ya existía y **solo tiene** la URL y la clave `anon` con valores de ejemplo. Los secretos de las funciones no van ahí: se configuran en Supabase y Vercel.
- Búsqueda automática en **todos los archivos versionados** (JWT, claves `sk-`/`AIza`/`ghp_`/`sbp_`, llaves privadas, `service_role` en `src/`, asignaciones con valor de `CEDULA_KEY`, `PEPPER`, etc.): **sin coincidencias**. Solo `.env.example` está versionado entre los `.env`, y no hay respaldos. La URL del proyecto de Supabase aparece en `vercel.json` y `api/proxy.ts` (es pública).
- **Límite de esta revisión:** miró el estado actual del repositorio, **no el historial de commits** (el clon de trabajo es superficial). Si quieres descartar secretos antiguos, corre una herramienta de historial (por ejemplo `gitleaks detect`) sobre un clon completo.
