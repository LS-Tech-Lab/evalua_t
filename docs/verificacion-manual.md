# Verificación manual pendiente

Cosas hechas en el código que `ESTADO.md` marca como «sin probar en un navegador real». Marca cada una cuando la pruebes en producción. Nivel actual de todas: **código/local**.

| # | Qué probar | Pasos | Resultado esperado | Hecho |
|---|---|---|---|---|
| 1 | Reconexión del examen (lote 1) | En un celular, con un examen de prueba: responder, apagar el wifi 30 s, responder otra, volver a prender | Sale «Sin conexión — reintentando», luego «Guardado»; al recargar vuelve a la misma pregunta con todo | ☐ |
| 2 | Marcar y revisar (lote 1) | Marcar 2 preguntas, dejar 1 sin responder, tocar «Revisar y enviar» | La ventana lista sin responder y marcadas, y cada número lleva a su pregunta | ☐ |
| 3 | Atajos con lector de pantalla | Con NVDA o VoiceOver: recorrer un examen entero solo con teclado | Se oyen el guardado, los avisos de tiempo y el estado de cada pregunta | ☐ |
| 4 | Panel en vivo del docente | Abrir un examen con 2 estudiantes activos | Se ven estado, avance y salidas; «Desbloquear» funciona | ☐ |
| 5 | Excel con sello | Descargar el Excel de una evaluación cerrada y subirlo en `/verificar` | Dice que el archivo es auténtico | ☐ |
| 6 | Botón «Borrar evaluación» | Con una evaluación de prueba en borrador | Pide confirmación y la borra | ☐ |
| 7 | Clases en un celular | Abrir una clase interactiva desde la cuenta de un estudiante | Se ve, avanza y el docente ve el avance | ☐ |
| 8 | `CLASES_SECRETO` | Comparar (sin pegarlo en ningún chat) que Supabase y Vercel tengan el mismo valor | Una clase abre sin error 403 | ☐ |
| 9 | Dirección pública | Decidir la dirección definitiva de `/verificar` | Decisión anotada en `ESTADO.md` | ☐ |
| 10 | Reporte de integridad (lote 2) | Examen con 2 estudiantes de prueba, uno que salga de la página dos veces → pestaña «Integridad» | El que salió 2 veces sale con severidad Alta, su línea de tiempo lista las salidas y el CSV baja sin cédulas | ☐ |
| 11 | `/api/health` | Abrir `https://<tu-sitio>/api/health` tras el despliegue | `{"ok":true,...}` con la versión del commit | ☐ |
| 12 | Reportes CSP | Con el sitio publicado, abrir las pantallas principales con la consola del navegador abierta; luego buscar `csp-violacion` en los Logs de Vercel | Sin errores de CSP en pantallas normales y sin líneas `csp-violacion` | ☐ |
| 13 | Bloqueo de copiar y pegar (lote 2b) | Examen de prueba con «Bloquear copiar y pegar» activado; como estudiante, intentar copiar y pegar en una respuesta (también con celular: mantener pulsado → pegar) | No copia ni pega, aparece el aviso, y en la pestaña «Integridad» del docente salen los intentos. Con la opción apagada todo funciona normal | ☐ |
| 14 | Clonar y vista previa (lote 3) | En «Evaluaciones» abrir «⋯» de un examen → «Clonar examen»; luego abrir su pestaña «Vista previa» | La copia aparece como borrador «… (copia)», sin fechas y con las mismas preguntas; la vista previa no crea intentos ni muestra respuestas correctas | ☐ |
| 15 | Pantalla de Auditoría (lote 4) | Entrar como docente → «Auditoría» en el menú; probar filtros de acción, quién y fechas; «Cargar más»; «Descargar CSV» | Lista acciones recientes con hora de Caracas; nunca aparecen claves ni textos de preguntas; con otra universidad activa solo salen sus registros | ☐ |
| 18 | Mejoras de uso (revisión UX) | En el celular y en la computadora: Inicio del docente (botón «+ Nueva evaluación», recuadros), menú (Evaluaciones primero; botón de Auditoría arriba a la derecha sin romper la cabecera a 360 px), Auditoría (filtros plegados en el celular), ayudas «¿Cómo…?», y terminar un examen (comprobante) | Nada se corta ni se solapa; los enlaces del Inicio llevan donde dice; el comprobante se lee bien | ☐ |
| 17 | Estadísticas y ficha (lote 7) | En el reporte de un examen con 10 o más intentos enviados: ver la columna «Discriminación» y «Descargar estadísticas (CSV)». En Estudiantes → ⋯ → «Exportar ficha (JSON)» | La columna muestra índice y lectura; el CSV abre en Excel; el JSON trae la cédula enmascarada y no trae códigos ni respuestas; en Auditoría aparece «exportar_ficha_estudiante» | ☐ |
| 16 | Primer respaldo y restauración (lote 5) | Seguir `docs/operacion/backups.md`: `pg_dump`, descargar Storage y restaurar en una base local | `scripts/salud.sql` da todo `true` en la copia y los conteos coinciden con producción | ☐ |

Los pasos 5 y 8 necesitan una sesión real de docente; no se pueden hacer desde las herramientas de Claude.
