# Chequeo de salud

## Público: `GET /api/health`
Responde `200` y `{ ok, sitio, funciones, version, entorno, hora }`, o `503` si las funciones de Supabase no responden.
- `funciones`: se pregunta a `verificar-publico` con un GET; si contesta 405 (rechaza el método antes de tocar la base) está viva. Nada más cuenta como «ok».
- `version`: los primeros 7 caracteres del commit publicado.
- A propósito no consulta la base ni muestra estado interno: es público y puede ser llamado por cualquiera.
- Útil para un monitor externo gratuito (UptimeRobot, Better Stack) cada 5 minutos con alerta al correo.

## Privado: `scripts/salud.sql`
Para el dueño, en el editor SQL de Supabase (solo lectura). Cada fila es una prueba con `ok` true/false:
tablas sin RLS, permisos de `anon`, buckets públicos, última migración, tareas programadas activas y con fallos en las últimas 48 h, último evento de auditoría.
Resultado del 19/12/2026 en producción: las 8 pruebas en `true`.

## Pruebas
`npm run test:csp` cubre `evaluarEdge`. El resultado real de `/api/health` en el sitio publicado se comprueba abriendo la dirección tras el despliegue.
