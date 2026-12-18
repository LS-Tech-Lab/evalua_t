-- 0035: el docente lee la auditoría SIN la columna `ip`.
-- Antes: `grant select` sobre toda la tabla (incluida la IP). Ahora: permiso solo por columnas (todas menos `ip`)
-- y una vista `auditoria_docente_v` para consultar cómodo. La tabla sigue siendo solo de inserción (triggers 0001).
-- `security_invoker = true`: la vista aplica las políticas de quien consulta (el docente solo ve sus universidades).
-- La interfaz web no consulta esta tabla directamente (se revisó src/ y api/), así que no se rompe nada.
-- Requiere PostgreSQL 15 o superior.

revoke select on public.registro_auditoria from authenticated;
grant select (id, universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle, creado_en)
  on public.registro_auditoria to authenticated;

create view public.auditoria_docente_v with (security_invoker = true) as
  select id, universidad_id, creado_en, actor_tipo, actor_id, accion, entidad, entidad_id, detalle
    from public.registro_auditoria;

revoke all on public.auditoria_docente_v from anon, public;
grant select on public.auditoria_docente_v to authenticated;
