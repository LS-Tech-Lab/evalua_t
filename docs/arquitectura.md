# Arquitectura y mapa del código

Evalúa-T es una plataforma de exámenes y talleres para un docente en dos universidades aisladas dentro de una misma instalación. Este mapa sirve para ubicar cada pieza en pocos minutos. Revisado contra el repositorio en dic 2026.

## Árbol resumido

```text
.
├── src/                      Web (React 18 + Vite + TypeScript)
│   ├── pages/docente/        Pantallas del docente
│   ├── pages/estudiante/     Pantallas del estudiante (ingreso, exámenes, talleres, práctica, clases)
│   ├── pages/Verificar.tsx   Verificación pública de códigos y sellos
│   ├── components/           Piezas de interfaz compartidas
│   ├── context/Docente.tsx   Sesión del docente (autorización y correo)
│   └── lib/                  Cliente de Supabase (supabase.ts), llamadas a funciones (api.ts), utilidades y lógica pura
├── api/                      Funciones de Vercel
│   ├── proxy.ts              Reenvía /api/estudiante|examen|verificar/* a Supabase firmando la IP real
│   └── clase.ts              Entrega las clases interactivas con pase firmado
├── supabase/
│   ├── migrations/           0001 … 0034: tablas, RLS, funciones SQL (en orden, nunca se renombran)
│   ├── functions/            Edge Functions (Deno) y _shared/
│   ├── tests/                Pruebas SQL (+ 00_stub_supabase.sql)
│   ├── config.toml           verify_jwt por función, 2FA del docente, sin registro público
│   └── seed.sql              Universidades iniciales
├── tests/                    Pruebas de TypeScript (Node)
├── scripts/                  probar-sql.sh, preparar-bd-sql.sh, preparar/construir clases
├── clases/  clases-src/      Clases interactivas (HTML) y su fuente
├── plantillas/               Evaluaciones como datos (.json): eval3 y su recuperativo
├── docs/                     Esta documentación
├── .github/workflows/        CI (verificar.yml)
├── vercel.json               Rutas, cabeceras de seguridad y CSP
└── CLAUDE.md                 Reglas que no se rompen (para quien continúe el trabajo)
```

## Responsabilidad de cada carpeta

| Carpeta | Qué hace | Qué NO debe hacer |
|---|---|---|
| `src/` | Interfaz. El docente usa `supabase` (Auth + algunas lecturas con RLS) y las funciones de admin; el estudiante solo llama a `/api/…` | Hablar con la base como estudiante; guardar secretos |
| `supabase/migrations/` | Esquema, RLS, y casi toda la lógica de negocio (funciones SQL `security definer`) | Reordenarse o renombrarse; una migración nueva = el siguiente número |
| `supabase/functions/` | Capa de autenticación y orquestación: validan quién llama y pasan a SQL | Confiar en el cuerpo para decidir identidad |
| `supabase/tests/` | Pruebas SQL con Postgres vacío | Depender de Supabase real |
| `tests/` | Pruebas de lógica pura de TypeScript (cálculo, CSV, sello, pase, IP…) | — |
| `.github/workflows/` | CI: tipos, build, pruebas de TypeScript y pruebas SQL | Usar secretos de producción |
| `api/` | Funciones de Vercel que no pueden ir en Supabase (firmar la IP; servir clases) | — |

## Flujo general

```text
DOCENTE
  Navegador ──(Supabase Auth: correo + clave + TOTP → JWT aal2)──▶ Supabase Auth
  Navegador ──(JWT)──▶ Edge Function admin-* / ia-preguntas ──(service_role)──▶ PostgreSQL (funciones SQL)
  Navegador ──(JWT, RLS)──▶ PostgREST: lecturas permitidas por políticas (cursos, evaluaciones, auditoría…)

ESTUDIANTE (no tiene cuenta de Supabase)
  Navegador ──▶ Vercel /api/estudiante|examen/* ──(proxy.ts firma la IP)──▶ Edge Function estudiante-auth | estudiante-examen
  estudiante-* ──(valida cookie est_sess)──(service_role)──▶ PostgreSQL (funciones SQL con membresía y universidad de la sesión)

PÚBLICO
  /verificar ──▶ Vercel /api/verificar/* ──▶ verificar-publico ──▶ PostgreSQL (verificar_codigo_publico)

CLASES
  Navegador ──▶ Vercel /api/clase?p=<pase> ──▶ HTML de clases/ o clase-archivo (bucket privado) en un recuadro aislado
```

Detalle de quién se autentica y cómo: `docs/seguridad/edge-functions-auth.md`.

## Dónde se implementa el aislamiento por universidad

1. **Datos:** toda tabla lleva `universidad_id` y las claves foráneas son compuestas `(id, universidad_id)`, así que no se puede enlazar una fila de una universidad con otra (`0001_hito1_base.sql`). Prueba: `supabase/tests/aislamiento.sql`.
2. **Docente:** `docente_universidad` dice a qué universidades tiene acceso; las políticas RLS usan `mis_universidades()`; `exigirDocente()` (`_shared/comun.ts`) lo comprueba en cada llamada.
3. **Estudiante:** la universidad sale de la sesión, nunca del navegador; las funciones SQL reciben `p_membresia` y `p_universidad` y filtran por ambos.
4. **Funciones SQL de servidor:** solo `service_role` puede ejecutarlas (revocadas a `public/anon/authenticated`).
5. **Auditoría:** `registro_auditoria.universidad_id` y la política `auditoria_docente` (ver `docs/auditoria.md`).

## Dónde están los helpers de seguridad

| Qué | Dónde |
|---|---|
| Verificación del docente (JWT, 2FA, universidad), CORS, errores, lectura de cuerpo con tope | `supabase/functions/_shared/comun.ts` |
| Cédula (normalizar, cifrar, buscar), códigos, Argon2id, tokens | `supabase/functions/_shared/seguridad.ts` |
| Sesión del estudiante (cookie `est_sess`) | `supabase/functions/_shared/sesion.ts` |
| IP real firmada | `supabase/functions/_shared/ip.ts` (copia en `api/proxy.ts`) |
| Pase firmado de clases | `supabase/functions/_shared/pase.ts` (copia en `api/clase.ts`) |
| Sello de reportes | `supabase/functions/_shared/sello.ts` (igual a `src/lib/sello.ts`) |
| IA (adaptador, topes) | `supabase/functions/_shared/ia.ts` |

Los bloques copiados (`ip`, `pase`, `sello`) deben mantenerse idénticos; lo comprueban `npm run test:ip`, `test:pase` y `test:sello`.

## Cómo añadir cosas

| Quiero… | Hago… |
|---|---|
| Un cambio de base de datos | Una migración nueva `supabase/migrations/00NN_nombre.sql` (siguiente número). Si creas una **función nueva**, concede `execute` solo a `service_role` (`CREATE OR REPLACE` conserva permisos; una función nueva no). Toda tabla nueva con `universidad_id` y claves compuestas |
| Una prueba SQL | `supabase/tests/<nombre>.sql` con `begin; … rollback;` (ver `docs/testing.md`) |
| Una acción de docente | Nuevo `case` en `admin-estudiantes` o `admin-evaluaciones` (ya pasan por `exigirDocente`), llamando a una función SQL que reciba `p_universidad` y `p_actor` y **audite** |
| Una ruta del estudiante | Nueva ruta en `estudiante-examen` (ya pasa por `exigirEstudiante`) |
| Una función de Edge nueva | Decidir si lleva JWT; añadirla a `supabase/config.toml`, a `docs/seguridad/edge-functions-auth.md` y al `CLAUDE.md`. Al desplegar, subir también `_shared/` |
| Una pantalla | `src/pages/…` y la ruta en `src/App.tsx`; llamadas a funciones en `src/lib/api.ts` |

Antes de subir: `npm run typecheck && npm run build && npm run test:sql:ci` y las pruebas de TypeScript que correspondan (`docs/testing.md`). Los cambios llegan a `main` por rama y PR, no directo.

## Convenciones

- Español en textos de usuario y documentación; el código usa nombres en español para el dominio (`evaluacion`, `membresia`).
- Nada se borra por defecto: lo que se anula se archiva (excepciones: borrado total y borrado de clase, ver `CLAUDE.md`).
- Notas siempre enteras (0034).
- Nunca subir cédulas, nombres reales, respaldos ni `.env` (`docs/seguridad/secretos.md`).

## Otros documentos

`CLAUDE.md` (reglas), `docs/ESTADO.md` (estado de los hitos), `docs/DESPLIEGUE_*.md` (pasos de despliegue), `docs/IP_REAL.md`, `docs/IA.md`, `docs/CLASES.md`, `docs/CLASES_EN_VIVO.md`.
