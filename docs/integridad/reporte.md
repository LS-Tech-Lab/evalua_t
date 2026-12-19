# Reporte de integridad de un examen

**Dónde:** examen → pestaña **Integridad** (`/u/<universidad>/evaluaciones/<id>/integridad`).

## Qué muestra
- Resumen: cuántos estudiantes tienen severidad alta, media, baja o ningún evento, y el total de salidas.
- Tabla por estudiante: severidad, salidas, reinicios; filtro por severidad, búsqueda por nombre y orden por columna.
- **Línea de tiempo** por estudiante (salidas, justificaciones con su texto, bloqueos, desbloqueos, reinicios).
- **Descargar CSV** de lo que se ve en pantalla (nombre, estado, severidad, conteos, nota). No incluye cédula ni códigos.

## Cómo se calcula la severidad
Sigue las reglas del examen (1 salida se justifica, la 2ª bloquea):
| Severidad | Cuándo |
|---|---|
| Alta | el examen se bloqueó, o salió 2 veces o más |
| Media | salió y todavía no justifica |
| Baja | salió 1 vez y justificó |
| Sin eventos | nunca salió |

Los reinicios los hace el docente: se muestran pero **no** suben la severidad.

## Límites (importante)
Solo usa lo que la plataforma ya registra (`evento_intento`). **No** detecta copia y pegado, otros dispositivos ni ayuda externa. Una severidad alta es un motivo para revisar, no una prueba. Una salida puede tener una razón válida (señal, notificación, llamada).

## Privacidad
Solo el docente con 2FA de esa universidad puede verlo (usa `admin-evaluaciones`: acciones `panel` y `eventos`, ya existentes). No hay tablas ni funciones nuevas.

## Pruebas
`npm run test:integridad` (severidad, resumen, línea de tiempo, CSV).
