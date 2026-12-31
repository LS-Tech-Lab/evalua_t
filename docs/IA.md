# Preguntas con IA desde un PDF (migración 0026)

Solo el docente (con 2FA). Los estudiantes no usan esto.

## Cómo funciona
1. El docente elige curso, PDF (máx. 10 MB), tipo, cantidad (1–20) y tema opcional en **Banco → Generar desde PDF**.
2. La función `ia-preguntas` da un enlace de subida firmado; el navegador sube el PDF al bucket privado `fuentes_ia`.
3. `generar` lee el PDF, lo manda directo al proveedor (Gemini u OpenAI; el PDF lo lee el proveedor, no se extrae texto aquí), normaliza la respuesta y guarda **borradores** en `pregunta_ia`. El PDF se **borra siempre** al terminar.
4. El docente revisa: **Aceptar** (pasa al banco con «práctica» apagado), **Editar** o **Descartar**. La IA nunca escribe en `pregunta` por sí sola. Lo descartado queda archivado.

## Seguridad y límites
- El PDF se trata como dato, no como instrucciones (el prompt lo dice; además la base revalida todo con `validar_contenido_pregunta`).
- Un trabajo a la vez por docente (uno colgado más de 10 min se cierra solo), tope diario (`IA_MAX_POR_DIA`, 10) y tope mensual de gasto por docente (`IA_TOPE_MENSUAL_USD`, 5). Los topes se comprueban antes de llamar al proveedor; el costo real se registra después en `ia_trabajo`.
- La clave del proveedor vive solo en los secretos de Supabase; va en un encabezado, nunca en la URL ni en el navegador.
- Cada generación y cada revisión quedan en la auditoría (solo inserción). No se guardan PDF ni datos de estudiantes.
- Aviso en pantalla: el PDF sale hacia el proveedor; no subir datos personales.

## Secretos (Supabase)
```
supabase secrets set IA_PROVEEDOR=gemini            # gemini (por defecto) | openai | simulado
supabase secrets set GEMINI_API_KEY=...             # o OPENAI_API_KEY si IA_PROVEEDOR=openai
supabase secrets set IA_MODELO=gemini-2.5-flash     # opcional con Gemini; OBLIGATORIO con OpenAI
supabase secrets set IA_TOPE_MENSUAL_USD=5 IA_MAX_POR_DIA=10     # opcionales
supabase secrets set IA_PRECIO_ENTRADA=0.30 IA_PRECIO_SALIDA=2.50 # opcionales (USD por millón de tokens)
```
`IA_PROVEEDOR=simulado` no llama a nadie ni cuesta: sirve para probar la tubería completa.
Si el modelo no está en la tabla de precios de `_shared/ia.ts` y no se dan `IA_PRECIO_*`, el costo se calcula con una tarifa alta (prudente).

## Despliegue
1. Aplicar la migración 0026 (después de la 0025).
2. `supabase functions deploy ia-preguntas` (**con** verificación de JWT, a diferencia de las del estudiante). Subir también `_shared/ia.ts` y `_shared/comun.ts`.
3. Poner los secretos. Desplegar la web.

## Pruebas
- SQL: `supabase/tests/ia_preguntas.sql` (límites, aislamiento entre universidades, 2FA, permisos).
- TypeScript: `npm run test:ia` (con llamadas simuladas a Gemini/OpenAI: forma de la petición, errores 429/500, bloqueos, tokens y costo).
- **No probado con proveedores reales** (hacen falta claves). Antes de usarlo en serio: poner la clave, generar con un PDF corto y revisar el costo registrado.

## Mantenimiento
- Si una subida queda huérfana (el docente cierra la página entre subir y generar), el PDF queda en `fuentes_ia`; se puede vaciar el bucket desde el panel de Supabase cuando se quiera.
- Cambiar de proveedor o modelo = cambiar secretos, sin redesplegar.

# Sugerencia de nota en preguntas de desarrollo (migración 0045)

## Cómo se usa
1. En **Calificar → Revisar**, en la pregunta de desarrollo, escribe los **criterios de corrección** (puntos de cada uno y qué se espera). En preguntas de un grupo se pueden copiar a todas. También se pueden traer en la plantilla `.json` con el campo `"criterios"` de cada pregunta.
2. **Sugerir nota con IA**: propone puntos por criterio y un comentario.
3. **Usar esta nota** rellena los campos. Nada se guarda hasta que pulses **Calificar**.

## Límites y cuidados
- Se envían pregunta, criterios, puntaje máximo y respuesta. No se envían nombre ni cédula (salvo que el estudiante los escriba en su respuesta).
- Con Gemini usa la **versión de pago**: en la gratuita Google puede usar el contenido para mejorar sus productos.
- Avisa a los estudiantes de que la IA propone la nota y el docente la decide.
- `IA_MAX_SUGERENCIAS_DIA` (100). El tope `IA_TOPE_MENSUAL_USD` es compartido con la generación de preguntas.
- El total lo suma el servidor y nunca pasa del máximo. La IA puede equivocarse: revisa siempre.

## Despliegue
1. Migración 0045. 2. `supabase functions deploy ia-calificar` (`ia-preguntas` no cambió). 3. Secretos de IA (los mismos). 4. Desplegar la web.

## Pruebas
`supabase/tests/ia_correccion.sql` y `npm run test:ia`. **No probado con un proveedor real.**
