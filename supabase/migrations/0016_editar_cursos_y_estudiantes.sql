-- 0016 · Edición de cursos y de nombres de estudiantes.
-- · Al cambiar un curso (nombre, código o período) la auditoría guarda cómo era antes y cómo quedó.
-- · Un curso nunca cambia de universidad (aislamiento estricto).
-- · renombrar_membresia: corrige el nombre de un estudiante en UNA universidad; la cédula no se toca.
--   El nombre anterior queda en la auditoría (que es de solo inserción). Los reportes ya sellados no cambian:
--   su sello guarda la huella del archivo tal como se descargó.

-- ---------------------------------------------------------------------
-- Auditoría de cursos con el antes y el después
-- ---------------------------------------------------------------------
create function public.auditar_cambio_curso() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  fila record;
begin
  fila := case when tg_op = 'DELETE' then old else new end;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (fila.universidad_id, 'docente', auth.uid(), lower(tg_op) || '_' || tg_table_name, tg_table_name, fila.id,
          case when tg_op = 'UPDATE' then jsonb_build_object('antes', to_jsonb(old), 'despues', to_jsonb(new))
               else to_jsonb(fila) end);
  return fila;
end;
$$;
revoke all on function public.auditar_cambio_curso() from public, anon, authenticated;

drop trigger auditar_curso on public.curso;
create trigger auditar_curso after insert or update or delete on public.curso
  for each row execute function public.auditar_cambio_curso();

-- Un curso no puede pasar a otra universidad.
create function public.curso_universidad_fija() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.universidad_id is distinct from old.universidad_id then
    raise exception 'universidad_fija: un curso no puede cambiar de universidad';
  end if;
  return new;
end;
$$;
revoke all on function public.curso_universidad_fija() from public, anon, authenticated;
create trigger curso_universidad_fija before update on public.curso
  for each row execute function public.curso_universidad_fija();

-- ---------------------------------------------------------------------
-- Corregir el nombre de un estudiante
-- ---------------------------------------------------------------------
create function public.renombrar_membresia(p_universidad uuid, p_membresia uuid, p_nombre text, p_actor uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  nuevo text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  anterior text;
begin
  if length(nuevo) not between 2 and 160 then raise exception 'nombre_invalido'; end if;
  select nombre into anterior from public.membresia where id = p_membresia and universidad_id = p_universidad;
  if not found then raise exception 'membresia_invalida'; end if;
  if anterior = nuevo then return; end if;   -- sin cambios: no se audita
  update public.membresia set nombre = nuevo where id = p_membresia and universidad_id = p_universidad;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, 'renombrar_estudiante', 'membresia', p_membresia,
          jsonb_build_object('antes', anterior, 'despues', nuevo));
end;
$$;
revoke all on function public.renombrar_membresia(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.renombrar_membresia(uuid, uuid, text, uuid) to service_role;
