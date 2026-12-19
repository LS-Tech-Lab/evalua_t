# Reconexión y guardado del examen

## Qué hace
- Cada respuesta se escribe al instante en el teléfono (`ev:resp:<intento>`) y se envía al servidor 3 s después de dejar de escribir, cada 30 s y al ocultar la pantalla.
- Si el envío falla (sin señal o error del servidor), reintenta con espera creciente: **1, 2, 4, 8, 16 s y luego 30 s** (`esperaReintento` en `src/lib/reintento.ts`).
- Al volver la red (`online`) o al recuperar el foco, reintenta de inmediato y reinicia la espera.
- Solo hay un guardado en vuelo a la vez; si el estudiante escribió mientras se guardaba, se guarda de nuevo 1 s después.
- Recargar la página retoma: la pregunta en la que iba (`ev:pos:<intento>`), las marcas de revisión (`ev:marc:<intento>`), las respuestas (lo local gana sobre lo del servidor) y el tiempo (lo manda el servidor).
- Al enviar con éxito se borra todo lo local del intento.

## Indicador (arriba, junto al título)
| Texto | Cuándo |
|---|---|
| Guardando… | hay un envío en curso |
| Guardado | todo llegó al servidor |
| Sin conexión — reintentando | el navegador no tiene red (en rojo) |
| Error al guardar — reintentando | hay red pero el servidor respondió con error (en rojo) |

## Sin duplicados
`guardar_respuestas` hace upsert por (intento, pregunta): reenviar lo mismo no crea filas nuevas.

## Cómo se probó
- `npm run test:reintento` (espera y textos).
- `tests/manual/examen-navegador.cjs`: navegador real con servidor simulado, corta la red, responde, vuelve la red, recarga. Nivel local.
- **Pendiente en producción:** cortar el wifi 30 s en un celular real durante un examen de prueba.
