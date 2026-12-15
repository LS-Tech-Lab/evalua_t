-- 0032 · Borrar una clase desde el panel del docente
-- borrar_clase(): borra la clase y el avance de los estudiantes en ella, y deja constancia en la auditoría
-- (con el título, el archivo y cuántos estudiantes la habían empezado; nada más). Devuelve el nombre del archivo
-- para que la función quite también el HTML del almacén `clases`.
-- Solo la ejecuta service_role (la función admin-evaluaciones, que antes comprueba docente + 2FA + universidad).
begin;

create function public.borrar_clase(p_universidad uuid, p_docente uuid, p_clase uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  k public.clase%rowtype;
  v_avances integer;
begin
  select * into k from public.clase where id = p_clase and universidad_id = p_universidad for update;
  if not found then raise exception 'clase_no_disponible'; end if;
  if not exists (select 1 from public.docente_universidad where docente_id = p_docente and universidad_id = p_universidad) then
    raise exception 'datos_invalidos: el docente no pertenece a la universidad';
  end if;

  select count(*) into v_avances from public.clase_avance where clase_id = k.id and universidad_id = p_universidad;
  delete from public.clase_avance where clase_id = k.id and universidad_id = p_universidad;
  delete from public.clase where id = k.id and universidad_id = p_universidad;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_docente, 'borrar_clase', 'clase', k.id,
          jsonb_build_object('archivo', k.archivo, 'titulo', k.titulo, 'publicada', k.publicada, 'estudiantes_con_avance', v_avances));
  return k.archivo;
end;
$$;

revoke all on function public.borrar_clase(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.borrar_clase(uuid, uuid, uuid) to service_role;

commit;
