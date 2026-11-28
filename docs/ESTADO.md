# Estado de los hitos (28/11/2026)

| Hito | Contenido | Estado |
|---|---|---|
| 1–4 | Base, exámenes, talleres y notas, plantillas con números propios | Hecho, en producción |
| 5 | Experiencia del estudiante: secciones, calculadora, justificación en vivo, resultado, código de verificación, clave de 4 dígitos, modo «mínimo» | Hecho; migraciones 0001–0009 y funciones desplegadas. La pantalla nueva falta probarla en un navegador real |
| 6 | Salidas de la página (1 justificada, la 2ª bloquea), desbloqueo por el docente, registro de eventos, panel en vivo, abrir/cerrar a mano, reinicio (anular) de intentos | Hecho y desplegado (migración 0010, `estudiante-examen` v7, `admin-evaluaciones` v2). Falta probar el panel del docente en un navegador real |
| 7 | Excel con formato y sello de verificación, página pública `/verificar` | Hecho en el repo; falta aplicar 0012 y desplegar (ver README) |
| 8 | Importar los 11 estudiantes y 10 intentos reales de eval3, migrar el sello `e326fb9e…`, guardar eventos | Pendiente |

## Decisiones abiertas
- Dirección definitiva de la página pública (hoy temporal: https://plataforma-educativa-ruddy.vercel.app; el Excel toma la dirección desde donde se descarga).
- Confirmar supuestos de `plantillas/eval3.json`: nota al entregar sí, respuestas correctas al cerrar.

## Decisiones tomadas
- Al desbloquear un intento, el contador de salidas **no** vuelve a cero (0011): una salida nueva bloquea de inmediato.
- Bloqueo de ingreso por estudiante **y** red (0011): 5 fallos por red = 15 min en esa red; tope general de 25 fallos en 15 min en cualquier red.

## Riesgos conocidos
- Verificar tras un ingreso fallido que `intento_ingreso.ip` guarde la IP del estudiante y no una de AWS (salida de Vercel). Si guarda una de AWS, el bloqueo por red se reduce a bloqueo por estudiante.
- Quien llame directo a la función `estudiante-auth` puede inventar `x-forwarded-for`; lo frena el tope general por estudiante.
- La clave de entrada de 4 dígitos (últimos de la cédula) es temporal y débil. Cambiar a códigos normales antes de uso real.
- Un estudiante sin conexión que sale de la página queda registrado recién al volver a tener señal. Pasada la hora de cierre el servidor envía el examen igual.
- Diferencia a propósito con eval3: si un estudiante deja en blanco el nivel elegido, eval3 calificaba las 3 siguientes contra el nivel correcto; la plataforma las deja incorrectas.
