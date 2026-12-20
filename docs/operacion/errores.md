# Registro de errores del navegador (O01)

Propio, sin servicios externos: no sale ningún dato a terceros y no cambia la CSP.

## Cómo funciona
- `src/lib/errores.ts` escucha los errores que nadie atrapó (`error`, `unhandledrejection`) y los de pantalla (`ErrorPantalla`).
- Manda un POST a `/api/error-cliente` con: tipo, mensaje, primeras 5 líneas de la pila, ruta **sin identificadores ni parámetros** y versión (7 primeros del commit).
- Antes de enviar se quitan correos, números de 6 o más cifras (cédulas), UUID, textos largos tipo clave y parámetros de direcciones. `api/error-cliente.ts` vuelve a limpiar y descarta cualquier campo de más.
- Límites: 5 reportes por sesión, sin repetir el mismo error, ruido de extensiones ignorado; en el servidor, 10 por IP y 200 globales por minuto.
- Resultado: una línea JSON en los registros de Vercel con `"tipo":"error-cliente"`. No se guarda IP ni cookies.

## Cómo mirarlo
Vercel → proyecto → Logs → buscar `error-cliente` (nivel Error). Si un mismo mensaje aparece de muchas versiones/rutas, es un fallo real; si es una sola vez, suele ser una extensión o un celular raro.

## Límites
No agrupa ni avisa por correo (Vercel Logs conserva poco tiempo en el plan gratuito). Si hace falta alertas, el siguiente paso sería un monitor externo sobre `/api/health` (ver `health-check.md`) o un servicio de errores, evaluando antes la privacidad de los estudiantes.

## Pruebas
`npm run test:errores` (limpieza, límites, servidor) y `tests/manual/errores-navegador.cjs` (navegador real, corre en CI).
