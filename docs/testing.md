# Pruebas: cómo correrlas

Hay tres tipos de pruebas. Las tres corren en CI (`.github/workflows/verificar.yml`) y ninguna usa secretos ni toca producción.

| Tipo | Dónde están | Comando |
|---|---|---|
| Tipos y compilación | `src/`, `tsconfig.json` | `npm run typecheck && npm run build` |
| Pruebas de TypeScript (Node) | `tests/*.test.ts` | `npm run test:csv`, `test:calc`, `test:sello`, … (una por área; ver `package.json`) |
| Pruebas SQL (base de datos) | `supabase/tests/*.sql` | `npm run test:sql:ci` (todo) o `npm run test:sql` (solo las pruebas) |

## Pruebas de TypeScript

`npm run build` necesita dos variables; sirven valores falsos:

```bash
VITE_SUPABASE_URL=https://ejemplo.supabase.co VITE_SUPABASE_ANON_KEY=clave-falsa npm run build
```

Las pruebas `test:*` no necesitan nada más (Node 22).

## Pruebas SQL

### Qué necesitan

- Un **Postgres 16 propio y vacío** (local o en un contenedor) y el cliente `psql`. **No** Supabase, ni local ni en la nube: el archivo `supabase/tests/00_stub_supabase.sql` imita lo mínimo de Supabase (esquema `auth`, roles `authenticated`, `anon` y `service_role`, `auth.uid()`).
- Sin extensiones especiales ni datos semilla: cada prueba crea sus propios datos.
- Ningún secreto. Las pruebas leen `plantillas/eval3.json` con rutas relativas, por eso se corren **desde la raíz del repo**.

### Opción A: Postgres instalado

```bash
createdb pruebas
export PGHOST=localhost PGPORT=5432 PGUSER=postgres PGPASSWORD=… PGDATABASE=pruebas
npm run test:sql:ci
```

### Opción B: contenedor de Docker (igual que el CI)

```bash
docker run -d --name pg-evaluat -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=pruebas -p 5432:5432 postgres:16
export PGHOST=localhost PGPORT=5432 PGUSER=postgres PGPASSWORD=postgres PGDATABASE=pruebas
npm run test:sql:ci
docker rm -f pg-evaluat      # al terminar
```

### Qué hace `npm run test:sql:ci`

1. `scripts/preparar-bd-sql.sh`: comprueba que la base esté **vacía** y que no parezca de Supabase (si no, se detiene con código 2), aplica el stub y todas las migraciones `supabase/migrations/*.sql` en orden. Se detiene en la primera que falle.
2. `scripts/probar-sql.sh`: corre cada `supabase/tests/*.sql` (menos el stub). Una prueba falla si `psql` da error o si imprime `FALLO:`. Termina con código distinto de 0 si alguna falla.

Para repetir las pruebas sobre una base ya preparada: `npm run test:sql`. Para empezar de cero: `dropdb pruebas && createdb pruebas`.

### Cómo añadir una prueba

Crea `supabase/tests/<nombre>.sql` (se detecta sola). La convención del repo: empieza con `begin;`, usa `raise exception 'FALLO: …'` cuando algo no sea lo esperado y termina con `rollback;` para dejar la base como estaba (mira `retirar_de_curso.sql` como modelo). Una migración nueva se aplica sola en el CI.

## Qué no cubren

- Las **Edge Functions** (Deno) no tienen pruebas automáticas: solo se revisan de tipos al desplegar. Los límites de intentos que viven en ellas (ver `docs/seguridad/rate-limiting.md`) no están probados de forma automática.
- La interfaz del **docente** en un navegador real (necesita sesión con 2FA). La del estudiante (examen, copiar/pegar) y el registro de errores sí corren en un Chromium real en el job `e2e` del CI: `npm run build && npm run test:e2e` (necesita `npm i --no-save playwright` y `npx playwright install chromium`).
- Supabase real (Auth con 2FA, Storage, `pg_cron`): el stub no los reproduce.

## Validación de CI

El workflow tiene dos trabajos: `verificar` (tipos, build y pruebas de TypeScript) y `pruebas-sql` (Postgres efímero en un servicio del job). Para revisar el archivo sin subirlo: `python3 -c "import yaml; yaml.safe_load(open('.github/workflows/verificar.yml'))"`.
