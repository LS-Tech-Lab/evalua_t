# Clases en vivo (migración 0027) — opción 1: enlace de videollamada

El docente programa la clase en **Cursos → (curso) → Clases en vivo** con título, fecha, hora, duración y el enlace de **Google Meet** (también Zoom, Jitsi o Teams, solo `https`). La plataforma **no transmite video**.

## Cómo se comporta
- El estudiante matriculado ve la clase en su curso. El **enlace solo viaja desde 15 min antes del inicio hasta 1 h después de la hora de fin** (lo decide la base, no el navegador); fuera de esa ventana ve "El botón para entrar aparece 15 minutos antes". La lista se refresca sola cada minuto.
- Los enlaces se validan en la base (`enlace_clase_valido`): un sitio ajeno o un `javascript:` no entra.
- Después de la clase el docente puede pegar el enlace de la **grabación** (editando la clase); el estudiante lo ve en "Grabaciones".
- Nada se borra: cancelar archiva la clase. Cada alta, edición y cancelación queda en la auditoría.
- El estudiante habla con `estudiante-examen` (ruta `clases-vivo`); el docente, directo con la base (RLS + 2FA).

## Despliegue
Aplicar 0027, redesplegar `estudiante-examen` (ruta nueva) y desplegar la web.

## Pruebas
`supabase/tests/clases_en_vivo.sql` (44 comprobaciones: enlaces, ventana del enlace, aislamiento entre universidades y cursos, 2FA, permisos). No probado con un Meet real ni en un celular.

## Pendientes (decididos para más adelante)
- **Video dentro de la página (Jitsi embebido):** exige permitir un recuadro externo en la CSP, como ya se hace con `/api/clase`.
- **Video propio (LiveKit, Daily u otro):** control total y asistencia automática, pero con costo por minuto e infraestructura.
- **Asistencia:** marcar quién hizo clic en "Entrar" (hoy no se registra) y reporte por clase.
- **Aviso al estudiante** (campana) cuando se programa una clase, y recordatorio previo.
- **Clases repetidas** (semanal) en un solo paso.
- Grabación subida a la plataforma (hoy solo se enlaza a Drive, YouTube, etc.).
