# Diseño (no implementado): roles, flags y modo mantenimiento

Hoy hay un solo docente por universidad, así que esto se deja en diseño hasta que haga falta.

## A02 Roles
- `docente_universidad.rol` ya existe. Propuesta: `admin` (todo), `docente` (sus cursos), `auxiliar` (solo calificar y ver reportes).
- Las políticas RLS y las Edge Functions admin consultarían una función `rol_en(universidad)` (solo `service_role` para escribir, lectura vía `mis_universidades()`).
- Cada acción de `admin-*` declara el rol mínimo. Sin pasar por la interfaz: pruebas SQL que verifiquen que `auxiliar` no puede borrar ni publicar.
- Riesgo: tocar muchas políticas a la vez. Hacerlo por migraciones pequeñas, una por tabla.

## A03 Feature flags
- Tabla `feature_flag(universidad_id, clave, activo, actualizado_en)` con FK compuesta y RLS de lectura; escritura solo por función admin con auditoría.
- Primer uso razonable: encender funciones nuevas (p. ej. bloqueo de copia) por universidad.
- La web lee los flags al entrar a la universidad; el servidor siempre revalida (el navegador no decide).

## A06 Modo mantenimiento
- Un flag global `mantenimiento` leído por `estudiante-auth` y `estudiante-examen`: responde 503 con mensaje claro, sin cortar intentos en curso (se permite guardar/enviar).
- Aviso al docente en el panel. Todo cambio queda en `registro_auditoria`.
