# Clonar un examen y vista previa

## Clonar (D02)
En **Evaluaciones**, el menú «⋯» de un examen tiene **Clonar examen**. Crea una copia como **borrador**:
- Copia: título (con « (copia)»), instrucciones, nota máxima, tiempo, intentos, orden al azar, detalle, respuestas correctas, bloqueo de copiar/pegar y **todas las preguntas** (con ids nuevos).
- No copia: fechas de apertura y cierre, notas publicadas, la lista de «solo estudiantes elegidos», intentos, respuestas, entregas ni sellos.
- Solo exámenes (un taller responde «Solo se pueden clonar exámenes»).
- Queda anotado en la auditoría (`clonar_evaluacion`, con el examen de origen y el número de preguntas).
- Seguridad: la función de la base (`clonar_evaluacion`, migración 0041) solo la ejecuta `service_role`; la acción de `admin-evaluaciones` comprueba antes docente, 2FA y universidad.

Para deshacerla: la copia es un borrador, se borra como cualquier otro (`Borrar evaluación`). Para quitar la función: `drop function public.clonar_evaluacion(uuid, uuid, uuid);`.

## Vista previa (D03)
Pestaña **Vista previa** de un examen: muestra las preguntas como las ve el estudiante. No crea intento, no escribe nada en la base y no muestra respuestas correctas ni explicaciones. Lo que se marque o escriba se pierde al salir. El orden al azar y los números propios de las plantillas solo se aplican cuando un estudiante lo presenta.

## Reporte
El Reporte ahora filtra por estado (No presentó, En curso, Por calificar, Calificado) y el CSV exporta lo que se ve filtrado.
