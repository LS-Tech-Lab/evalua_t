# Pantalla de Auditoría

Ruta: `/u/<universidad>/auditoria` (menú «Auditoría»). Solo lectura.

- Lee la vista `auditoria_docente_v` (0035), que ya filtra por universidad con RLS y no expone la IP.
- Filtros: acción, quién (docente/estudiante/sistema), desde/hasta (días en hora de Caracas). Por defecto oculta «pregunta añadida/quitada de evaluación» (son muy numerosas); hay casilla para incluirlas.
- Páginas de 50 con «Cargar más». «Descargar CSV» exporta lo que está cargado.
- El resumen del detalle **nunca** muestra `clave`, `calculo`, `opciones`, `respuestas_aceptadas`, `enunciado`, respuestas, cédula ni códigos (`resumenDetalle` en `src/lib/auditoria.ts`).
- Acción nueva en la base: añadir su etiqueta en `ETIQUETAS`; si falta, se muestra el nombre técnico legible.
