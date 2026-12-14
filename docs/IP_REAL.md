# IP real del visitante (límite de ingreso que no se puede falsear)

## Qué problema resuelve
El ingreso limita intentos por IP. La IP salía de `x-forwarded-for`, y quien llamaba directo a la dirección de la función en Supabase podía inventarla para saltarse el límite.

## Cómo queda
- `api/proxy.ts` (Vercel) recibe `/api/estudiante/*`, `/api/examen/*` y `/api/verificar/*`, toma la IP real que pone Vercel, la **firma** con el secreto `IP_SECRETO` y reenvía a la función de Supabase.
- `supabase/functions/_shared/ip.ts` comprueba la firma. Con `IP_SECRETO` puesto en Supabase, **solo vale la IP firmada**; una llamada directa cae en un único cubo («directa») que no se puede falsear.
- Sin `IP_SECRETO` en Supabase todo funciona como antes (modo sin firma). Por eso el orden de activación importa.
- El bloque «ip» de `api/proxy.ts` es copia exacta del de `_shared/ip.ts` (como `pase`): `npm run test:ip` lo comprueba, y también la firma, los rechazos y el proxy.

## Orden de despliegue (importante)
1. Crear un secreto de al menos 32 caracteres al azar (no pegarlo en el chat ni en el repositorio).
2. **Vercel**: agregar la variable `IP_SECRETO` (Production) y publicar el PR de esta rama. Desde aquí el proxy firma, pero Supabase todavía no exige la firma.
3. **Supabase**: volver a desplegar `estudiante-auth` y `verificar-publico` (con `--no-verify-jwt` y subiendo `_shared/`, incluido `ip.ts`). `estudiante-examen` no usa la IP, no hace falta.
4. Probar que el ingreso de un estudiante funciona. Solo entonces: **Supabase → Edge Functions → Secrets → `IP_SECRETO`** con el mismo valor.
5. Comprobar: el ingreso sigue funcionando; una llamada directa a la función ya no puede cambiar su IP.

Si se activa el secreto en Supabase **antes** de que el proxy firme, todos los ingresos compartirían el cubo «directa» y se bloquearían entre sí. Si pasa: borrar `IP_SECRETO` en Supabase y todo vuelve a la normalidad.

## Reversa
Borrar `IP_SECRETO` en Supabase (vuelve el modo anterior). Si hiciera falta quitar el proxy, volver a los destinos directos en `vercel.json`.

## Notas
- Las cookies (`est_sess`) siguen siendo del mismo sitio: el proxy las pasa en ambos sentidos.
- El proxy solo reenvía a `estudiante-auth`, `estudiante-examen` y `verificar-publico`, rutas de hasta 4 tramos, métodos GET/POST y cuerpos de hasta 400 KB.
- Una firma vale 2 minutos y solo sirve para la IP con que se firmó.
