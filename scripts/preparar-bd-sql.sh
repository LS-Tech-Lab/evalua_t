#!/usr/bin/env bash
# Prepara una base de datos VACÍA para las pruebas SQL: aplica el stub de Supabase y TODAS las migraciones, en orden.
# Uso, desde la raíz del repo (las variables PG* apuntan a un Postgres LOCAL o de CI, nunca a producción):
#   PGHOST=... PGPORT=... PGUSER=... PGDATABASE=... bash scripts/preparar-bd-sql.sh
# Después, correr las pruebas con:  bash scripts/probar-sql.sh   (o todo junto: npm run test:sql:ci)
# Falla (código distinto de 0) si una migración da error, si la base no está vacía o si parece una base de Supabase.
set -euo pipefail
cd "$(dirname "$0")/.."

host="${PGHOST:-}"
if [[ "$host" == *supabase.co* || "$host" == *supabase.com* || "$host" == *pooler* ]]; then
  echo "ABORTADO: PGHOST ($host) parece una base de Supabase. Estas pruebas crean y borran datos: úsalas solo en un Postgres local." >&2
  exit 2
fi

existe=$(psql -Atq -c "select to_regclass('public.universidad') is not null")
if [ "$existe" = "t" ]; then
  echo "ABORTADO: la base ya tiene tablas de Evalúa-T. Usa una base vacía (por ejemplo: createdb pruebas)." >&2
  exit 2
fi

echo "Aplicando stub de Supabase…"
psql -v ON_ERROR_STOP=1 -q -f supabase/tests/00_stub_supabase.sql >/dev/null

n=0
for m in $(ls supabase/migrations/*.sql | sort); do
  echo "Migración $(basename "$m")"
  psql -v ON_ERROR_STOP=1 -q -f "$m" >/dev/null
  n=$((n+1))
done
echo "Listo: $n migraciones aplicadas."
