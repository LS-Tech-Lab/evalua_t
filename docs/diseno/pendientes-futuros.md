# Mejoras que quedan solo como diseño

Lo que el roadmap marca «Falta» y por qué no se implementó. Cada fila dice cuándo valdría la pena.

| ID | Qué es | Por qué se pospone | Cuándo hacerlo / cómo |
|---|---|---|---|
| I05 | Pool de preguntas (cada estudiante recibe un subconjunto) | Cambia cómo se califica y cómo se compara entre estudiantes; hay que decidir equidad (misma dificultad por sección) | Cuando haya exámenes grandes. Diseño: `grupo_pregunta` con «tomar k de n» por sección y semilla por intento (ya existe semilla). La nota se normaliza por puntaje máximo del intento |
| I07 | Huella del navegador | Poco fiable y delicada para la privacidad; se puede perjudicar a un estudiante inocente (clases en cibercafé, celular compartido) | No hacerlo. El reporte de integridad ya da señales sin identificar equipos |
| D06 | Campana de notificaciones / correo | La tabla `notificacion` existe; falta pantalla y proveedor de correo (costo y datos personales) | Campana en pantalla primero (sin correo): lista de `notificacion` del docente con «marcar leída» |
| D07, D08 | Pantalla de sesiones y códigos de recuperación de 2FA | Tocan Supabase Auth; un error bloquea al único docente | Hacer **antes** de depender más del sistema: guardar los códigos de recuperación de TOTP en el gestor de contraseñas |
| A01 | Superadministrador entre universidades | Rompe el aislamiento estricto que es el valor central | No hacerlo; si hace falta soporte, que sea por SQL del dueño |
| A05 | Exportar/borrar los datos de una persona | Ya existe «Borrar definitivamente» al estudiante (0028/0029). Falta exportar su ficha | Acción `exportar_estudiante` (JSON con sus intentos y notas, sin claves) con auditoría; baja prioridad |
| A08 | Límites de intentos configurables | Hoy son constantes en código | Mantener constantes; documentadas en `docs/seguridad/rate-limiting.md` |
| S03 | Aviso antes de vencer la sesión del estudiante | Sesión de 8 h; dentro de un examen no cierra el intento | La cookie es HttpOnly: el navegador no sabe cuándo vence. Habría que devolver la hora de vencimiento desde `estudiante-auth` (cambio en una función con sesión) y mostrar un aviso 10 min antes. Dentro de un examen no hace falta: el intento se guarda en el servidor y la sesión se renueva al volver a entrar |
| S04, S05 | Alertas por abuso de intentos | Solo hay consultas manuales | Revisar mensualmente las consultas de `docs/seguridad/rate-limiting.md` |
| C03 | Versionado de clases | `reemplazar_clase` (0039) ya sustituye el archivo | Guardar la versión anterior en el bucket `clases` con sufijo de fecha; baja prioridad |
| U01–U04 | Design system documentado, alto contraste, idiomas | El sistema es en español para dos universidades | Alto contraste primero (variables CSS ya existen para claro/oscuro): añadir un tercer tema |
| O03 | Métricas | Con el volumen actual, `/api/health` + `salud.sql` bastan | Cuando haya más de ~500 estudiantes simultáneos |
