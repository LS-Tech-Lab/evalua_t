-- 0033 · Quitar a un estudiante de UNA unidad curricular (sin borrarlo de la universidad)
-- retirar_de_curso(): marca la matrícula como «retirada». No borra nada: sus intentos, entregas, notas, código de acceso
-- y matrículas en otras unidades curriculares quedan intactos. Es reversible: al volver a matricularlo
-- (matricular_membresia) la matrícula pasa a «activa» otra vez.
-- Solo la ejecuta service_role (admin-estudiantes, que antes comprueba docente + 2FA + universidad).
begin;

create function public.retirar_de_curso(p_universidad uuid, p_curso uuid, p_membresia uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  mat uuid;
begin
  select id into mat from public.matricula
   where universidad_id = p_universidad and curso_id = p_curso and membresia_id = p_membresia and estado = 'activa'
   for update;
  if not found then raise exception 'no_disponible'; end if;
  update public.matricula set estado = 'retirada' where id = mat;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, 'retirar_matricula', 'matricula', mat,
          jsonb_build_object('curso_id', p_curso, 'membresia_id', p_membresia));
end;
$$;

revoke all on function public.retirar_de_curso(uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.retirar_de_curso(uuid, uuid, uuid, uuid) to service_role;

commit;
