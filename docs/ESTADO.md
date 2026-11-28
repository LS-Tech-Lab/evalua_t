# Estado de los hitos (27/11/2026, noche)

| Hito | Contenido | Estado |
|---|---|---|
| 1–4 | Base, exámenes, talleres y notas, plantillas con números propios | Hecho, en producción |
| 5 | Experiencia del estudiante: secciones, calculadora, justificación en vivo, resultado, código de verificación, clave de 4 dígitos, modo «mínimo» | Hecho; migraciones 0001–0009 y funciones desplegadas. La pantalla nueva falta probarla en un navegador real |
| 6 | Salidas de la página (1 justificada, la 2ª bloquea), desbloqueo por el docente, registro de eventos, panel en vivo, abrir/cerrar a mano, reinicio (anular) de intentos | Hecho y desplegado (migración 0010, `estudiante-examen` v7, `admin-evaluaciones` v2). Falta probar el panel del docente en un navegador real |
| 7 | Excel con formato y sello de verificación, página pública de verificación | Pendiente |
| 8 | Importar los 11 estudiantes y 10 intentos reales de eval3, migrar el sello `e326fb9e…`, guardar eventos | Pendiente |

## Decisiones abiertas
- Bloqueo del ingreso tras 5 códigos errados: hoy bloquea al estudiante aunque quien falló sea otra persona. Propuesta: contar los fallos por estudiante **y** dirección de red, o dejar entrar con el código correcto aunque esté bloqueado. Falta decidir (afecta la seguridad con la clave de 4 dígitos).
- Al desbloquear un intento, el estudiante recupera su salida justificada (el contador vuelve a 0). Confirmar si prefiere que no.
- Dirección pública de la página de verificación (Hito 7).
- Confirmar supuestos de `plantillas/eval3.json`: nota al entregar sí, respuestas correctas al cerrar.

## Riesgos conocidos
- La clave de entrada de 4 dígitos (últimos de la cédula) es temporal y débil. Cambiar a códigos normales antes de uso real.
- Un estudiante sin conexión que sale de la página queda registrado recién al volver a tener señal. Pasada la hora de cierre el servidor envía el examen igual.
- Diferencia a propósito con eval3: si un estudiante deja en blanco el nivel elegido, eval3 calificaba las 3 siguientes contra el nivel correcto; la plataforma las deja incorrectas.
