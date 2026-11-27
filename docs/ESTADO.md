# Estado de los hitos (27/11/2026)

| Hito | Contenido | Estado |
|---|---|---|
| 1–4 | Base, exámenes, talleres y notas, plantillas con números propios | Hecho, en producción |
| 5 | Experiencia del estudiante: secciones, calculadora, justificación en vivo, resultado, código de verificación, clave de 4 dígitos, modo «mínimo» | Hecho; migraciones 0001–0009 y funciones desplegadas. La pantalla nueva falta probarla en un navegador real |
| 6 | Bloqueo al salir de la página y desbloqueo, registro de eventos, panel en vivo, abrir/cerrar a mano, reinicio (archivar) de un intento, bloqueo de ingreso que no deje fuera al estudiante legítimo | Pendiente |
| 7 | Excel con formato y sello de verificación, página pública de verificación | Pendiente |
| 8 | Importar los 11 estudiantes y 10 intentos reales de eval3, migrar el sello `e326fb9e…`, guardar eventos | Pendiente |

## Decisiones abiertas
- Tolerancia del bloqueo al salir de la página (Hito 6).
- Dirección pública de la página de verificación (Hito 7).
- Confirmar supuestos de `plantillas/eval3.json`: nota al entregar sí, respuestas correctas al cerrar.

## Riesgos conocidos
- La clave de entrada de 4 dígitos (últimos de la cédula) es temporal y débil. Cambiar a códigos normales antes de uso real.
- El bloqueo del lado del navegador es solo un freno; el control real va en el servidor (Hito 6).
- Diferencia a propósito con eval3: si un estudiante deja en blanco el nivel elegido, eval3 calificaba las 3 siguientes contra el nivel correcto; la plataforma las deja incorrectas.
