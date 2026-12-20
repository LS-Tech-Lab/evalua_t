# Diseño (no implementado): extensibilidad X01–X03

Solo diseño. Con un docente y dos universidades hoy no hay quien consuma estas puertas; se implementan cuando aparezca un uso real (por ejemplo, conectar con el campus virtual de la universidad). Todo lo de abajo respeta las reglas del proyecto: `universidad_id` en cada tabla, claves foráneas compuestas, funciones auxiliares solo `service_role`, nada de respuestas correctas hacia afuera, auditoría solo inserción.

## X01 Tokens de API (lectura)
**Para qué:** que otra herramienta (una hoja de cálculo, un tablero) lea notas sin usar la sesión del docente.
- Tabla `token_api(id, universidad_id, nombre, hash, prefijo, alcances text[], creado_en, expira_en, revocado_en, ultimo_uso)`. El token se muestra **una sola vez** al crearlo; en la base solo vive su hash (SHA-256 con `PEPPER` propio distinto del de cédulas) y los primeros 6 caracteres para reconocerlo.
- Alcances mínimos y de solo lectura: `notas:leer`, `evaluaciones:leer`. Nada de escritura ni de estudiantes con cédula. Las respuestas correctas y las respuestas de los estudiantes **no** tienen alcance.
- Nueva Edge Function `api-publica` con `--no-verify-jwt` (se autentica con `Authorization: Bearer`), siempre filtrando por la `universidad_id` del token; nunca acepta una universidad desde la URL.
- Límite por token (por minuto), expiración obligatoria (máx. 90 días), revocación inmediata, y cada uso y cada alta/baja queda en `registro_auditoria`.
- Pantalla en el panel (junto a Auditoría) para crear, ver prefijo/último uso y revocar.
- Pruebas SQL: un token de la universidad A jamás ve datos de B; un token revocado o vencido no funciona.
- Riesgo principal: un token filtrado. Por eso expira, es de solo lectura y se puede revocar con un clic.

## X02 Webhooks (salida)
**Para qué:** avisar a otro sistema cuando algo ocurre (notas publicadas, intento enviado).
- Tabla `webhook(id, universidad_id, url, secreto_cifrado, eventos text[], activo)` y `webhook_entrega(id, webhook_id, evento, estado, intentos, proximo_intento)` (cola).
- El contenido lleva solo identificadores y el tipo de evento, **sin notas ni nombres**; quien recibe pide el detalle con un token (X01). Así un webhook mal configurado no filtra datos.
- Firma HMAC-SHA256 en una cabecera con marca de tiempo (anti-repetición, tolerancia 5 min).
- Protección contra SSRF: solo `https`, se rechazan IPs privadas/locales y redirecciones, con límite de tiempo y de tamaño de respuesta.
- Envío con reintentos (1, 5, 30 min) desde una tarea de `pg_cron` que llama a una Edge Function; se desactiva solo tras N fallos y se avisa al docente.
- Depende de X01 (para leer el detalle). No hacer X02 sin X01.

## X03 LTI 1.3 (campus virtual)
**Para qué:** abrir un examen desde Moodle/Canvas y devolver la nota.
- Es el más grande: firma de mensajes con claves públicas (JWKS), flujo OIDC, mapeo de identidad del campus ↔ estudiante de la plataforma (hoy el estudiante entra con cédula+código, sin correo), y devolución de notas (AGS).
- Choca con una regla de fondo: la identidad del estudiante sale solo de la cookie `est_sess`. LTI exigiría un segundo camino de entrada → superficie de ataque nueva.
- Recomendación: **no hacerlo** salvo que una universidad lo pida por escrito. Alternativa barata: exportar notas en CSV con el formato de carga del campus (ya existe CSV y Excel sellado).

## Orden recomendado si algún día se hace
X01 → X02 → (X03 solo bajo pedido). Cada paso con su migración aditiva, pruebas SQL de aislamiento entre universidades y revisión de seguridad antes de «aplica».
