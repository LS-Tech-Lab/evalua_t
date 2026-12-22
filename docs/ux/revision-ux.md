# Revisión UX/UI (21/12/2026) y mejoras aplicadas

Revisión hecha leyendo el código de las pantallas clave (ingreso, mis evaluaciones, examen, inicio del docente, menú). No se midió en un celular real: ver `docs/verificacion-manual.md`, fila 18.

## Ya estaba bien
- Examen: «Revisar y enviar» → diálogo con lo que falta y atajos a cada pregunta → pantalla de cierre. Copia local y reintento si falla la red.
- «Probar mi teléfono antes del examen», alto contraste, enlace de salto, respeto a «reducir movimiento», botones de 48 px.

## Mejoras aplicadas
| # | Mejora | Principio |
|---|---|---|
| 1 | Comprobante al terminar el examen: título, hora (del teléfono) y «Respondiste X de Y» | Pico y final |
| 2 | Botón «+ Nueva evaluación» en el Inicio del docente (abre el formulario con `?nueva=1`) | Pareto, Parkinson |
| 3 | Menú: Evaluaciones primero; Auditoría pasa a un botón aparte en la cabecera (en el celular la barra inferior queda con 5 opciones) | Posición serial, Pareto |
| 4 | Ingreso: `autoComplete` de cédula = `username` y de clave = `current-password` para que el gestor de contraseñas ayude | Reconocer vs recordar |
| 5 | Inicio del docente: el recuadro «por cerrar y publicar» va directo a calificar (si hay una) o a la lista de cerradas, y se distingue; «publicadas» filtra por publicadas (`?estado=`) | Similitud, Carga cognitiva |
| 6 | Ayuda plegable (`AyudaBreve`) en configuración del examen, Estudiantes y Auditoría | Paradoja del usuario activo |
| 7 | Auditoría: filtros plegados en el celular, con conteo de filtros activos | Divulgación progresiva |

## Decisión sobre la clave
El punto 4 tiene un compromiso: en un equipo compartido el navegador podría ofrecer guardar la clave. Es una decisión del propio estudiante (el navegador pregunta). Si se prefiere lo contrario, volver a `autoComplete="off"` en `IngresoEstudiante.tsx`.

## Pruebas
- `tests/manual/examen-navegador.cjs` (job `e2e`) comprueba el comprobante.
- El resto es de interfaz del docente: sin prueba automática; ver fila 18 de `docs/verificacion-manual.md`.
