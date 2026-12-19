# Reportes de la política de seguridad (CSP)

La cabecera de seguridad de `vercel.json` ahora termina en `report-uri /api/csp-report`. Cuando el navegador bloquea algo por la CSP, manda un reporte a esa dirección. **No se cambió ninguna regla que bloquee**: solo se agregó el aviso.

## Qué hace `api/csp-report.ts`
- Acepta solo `POST` con el formato `{"csp-report": {...}}`; otra cosa da 400 y un cuerpo de más de 10 KB da 413.
- Anota en los registros de Vercel una línea JSON con: documento, recurso bloqueado, directiva, archivo y línea. A las direcciones se les quitan los parámetros y el fragmento (podrían traer datos). **No guarda IP ni cookies.**
- Ignora el ruido de extensiones del navegador (`chrome-extension:`, `moz-extension:`…).
- Límite: 20 reportes por IP por minuto y 300 globales por minuto, en memoria. Es un freno contra el abuso casual: cada instancia de Vercel lleva su propia cuenta, así que no es exacto.

## Cómo verlos
Vercel → proyecto → **Logs** → buscar `csp-violacion`. Si aparece algo que no reconoces en `script-src`, revísalo: puede ser un intento de inyección o una extensión.

## Prueba
`npm run test:csp` (limpieza, límites, formato). Con el sitio publicado, la prueba real es abrir la consola del navegador y ver que no aparezcan errores de CSP en las pantallas normales.

## Pendiente
Guardar los reportes en una tabla (con RLS) para tener historial: hoy solo viven en los registros de Vercel, que se conservan poco tiempo.
