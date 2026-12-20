#!/usr/bin/env bash
# Pruebas de navegador real con la API simulada (no tocan Supabase ni usan secretos).
# Necesita: Playwright instalado (npm i --no-save playwright && npx playwright install chromium) y la app compilada (npm run build).
# Uso: bash scripts/e2e.sh
set -u
cd "$(dirname "$0")/.."
npx vite preview --port 4173 --strictPort >/tmp/e2e-preview.log 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null' EXIT
for i in $(seq 1 30); do curl -fs http://localhost:4173/ >/dev/null && break; sleep 1; done
curl -fs http://localhost:4173/ >/dev/null || { echo "La app no arrancó"; cat /tmp/e2e-preview.log; exit 2; }
fallo=0
for f in tests/manual/*.cjs; do
  echo "== $f"
  node "$f" || fallo=1
done
exit $fallo
