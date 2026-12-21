# Estadísticas por pregunta: discriminación y exportar

En el reporte de cada examen, tabla «Por pregunta»:
- **% de aciertos** y **Promedio**: como antes.
- **Discriminación** (nuevo): compara el acierto del 27 % de intentos con mejor resultado total contra el 27 % con peor resultado. Va de −1 a 1.
  - 0,40 o más: excelente · 0,30–0,39: buena · 0,20–0,29: aceptable · menos de 0,20: débil · negativa: revisar (los que menos saben acertaron más; suele ser clave mal puesta o enunciado confuso).
  - Hace falta **al menos 10 intentos enviados**; en ensayos no aplica. Se cuenta cada intento enviado (si hay varios por estudiante, cada uno cuenta).
- **Descargar estadísticas (CSV)**: la tabla completa con grupo alto, grupo bajo, índice y lectura. No incluye claves ni respuestas de estudiantes.

Detalle técnico: función `discriminacion_evaluacion` (migración 0042), solo el docente de esa universidad con 2FA; si falla, el resto del reporte sigue igual.

# Exportar ficha de un estudiante

Estudiantes → ⋯ → **Exportar ficha (JSON)**. Descarga lo que esa universidad guarda de la persona: matrículas, intentos (notas y fechas), entregas (nota, comentario, nombres de archivo). La cédula sale **enmascarada**; no salen códigos, IP, respuestas ni claves. Cada exportación queda en la auditoría. El archivo tiene datos personales: guárdalo con cuidado.
