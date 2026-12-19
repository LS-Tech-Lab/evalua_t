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

Los pasos 5 y 8 necesitan una sesión real de docente; no se pueden hacer desde las herramientas de Claude.
