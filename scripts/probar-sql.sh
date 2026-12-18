#!/usr/bin/env bash
# Corre TODAS las pruebas SQL de supabase/tests/ contra un Postgres que ya tiene TODAS las migraciones (y el stub de Supabase).
# Para dejar una base vacía lista: scripts/preparar-bd-sql.sh  (todo junto: npm run test:sql:ci).
# Uso, desde la raíz del repo:   PGHOST=... PGPORT=... PGUSER=... PGDATABASE=... scripts/probar-sql.sh
# (las pruebas leen plantillas/eval3.json con rutas relativas, por eso se corre desde la raíz)
set -u
cd "$(dirname "$0")/.."
fallas=0
for t in supabase/tests/*.sql; do
  [ "$(basename "$t")" = "00_stub_supabase.sql" ] && continue
  salida=$(psql -v ON_ERROR_STOP=1 -q -f "$t" 2>&1)
  if [ $? -ne 0 ] || echo "$salida" | grep -q "FALLO:"; then
    echo "FALLA  $t"; echo "$salida" | grep -E "FALLO:|ERROR:" | head -3 | sed 's/^/         /'; fallas=$((fallas+1))
  else
    echo "ok     $t"
  fi
done
[ "$fallas" -eq 0 ] && echo "Todas las pruebas SQL pasaron." || { echo "$fallas prueba(s) con fallos."; exit 1; }
