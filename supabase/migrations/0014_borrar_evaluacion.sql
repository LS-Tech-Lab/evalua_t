-- 0014 · Borrar evaluaciones de prueba o en borrador.
--  · Sin intentos ni entregas: se borra de verdad (junto con sus preguntas y avisos).
--  · Con intentos o entregas: no se pueden destruir (la auditoría y los eventos no se borran); se ARCHIVA:
--    queda cerrada, deja de verse en la lista del docente y los estudiantes no la ven.
--  · Nunca se borra ni archiva una evaluación con reporte sellado o con notas publicadas.
alter table public.evaluacion add column borrada_en timestamptz, add column borrada_por uuid;
create index on public.evaluacion (universidad_id) where borrada_en is null;

create function public.borrar_evaluacion(p_universidad uuid, p_evaluacion uuid, p_actor uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  e public.evaluacion;
  hay_registros boolean;
begin
  select * into e from public.evaluacion
   where id = p_evaluacion and universidad_id = p_universidad and borrada_en is null for update;
  if not found then raise exception 'no_disponible'; end if;
  if exists (select 1 from public.sello_reporte where evaluacion_id = e.id and universidad_id = e.universidad_id) then
    raise exception 'con_sello';
  end if;
  if e.notas_publicadas then raise exception 'notas_publicadas'; end if;

  hay_registros := exists (select 1 from public.intento_examen where evaluacion_id = e.id and universidad_id = e.universidad_id)
                or exists (select 1 from public.entrega where evaluacion_id = e.id and universidad_id = e.universidad_id);

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, case when hay_registros then 'archivar_evaluacion' else 'borrar_evaluacion' end,
          'evaluacion', e.id, jsonb_build_object('titulo', e.titulo, 'estado', e.estado));

  if not hay_registros then
    if e.estado <> 'borrador' then update public.evaluacion set estado = 'borrador' where id = e.id; end if;
    delete from public.evaluacion where id = e.id;
    return 'borrada';
  end if;

  update public.evaluacion
     set estado = case when estado = 'borrador' then estado else 'cerrada' end,
         borrada_en = now(), borrada_por = p_actor
   where id = e.id;
  return 'archivada';
end;
$$;
revoke all on function public.borrar_evaluacion(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.borrar_evaluacion(uuid, uuid, uuid) to service_role;
