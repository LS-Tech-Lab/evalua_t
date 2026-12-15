-- 0031 · Clases subidas desde el panel del docente
--  1) Bucket privado `clases` (solo HTML, hasta 5 MB). Sin políticas: solo el servidor (service_role) lo toca.
--     Ruta de cada archivo: <universidad_id>/<archivo>.html
--  2) registrar_clase(): crea la fila de `clase` (oculta) para un archivo ya subido, comprobando universidad y curso.
-- Las clases que ya viven en el repositorio (carpeta clases/) siguen funcionando igual.
begin;

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('clases', 'clases', false, 5242880, array['text/html'])
    on conflict (id) do nothing;
  end if;
end $$;

create function public.registrar_clase(
  p_universidad uuid, p_docente uuid, p_curso uuid, p_archivo text, p_titulo text, p_resumen text, p_total integer, p_color text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_orden integer;
begin
  if p_archivo is null or p_archivo !~ '^[a-z0-9][a-z0-9-]{0,60}$'
     or p_titulo is null or length(btrim(p_titulo)) not between 2 and 160
     or (p_resumen is not null and length(p_resumen) > 400)
     or p_total is null or p_total not between 1 and 500
     or p_color is null or p_color !~ '^#[0-9a-fA-F]{6}$' then
    raise exception 'datos_invalidos';
  end if;
  if not exists (select 1 from public.docente_universidad where docente_id = p_docente and universidad_id = p_universidad) then
    raise exception 'datos_invalidos: el docente no pertenece a la universidad';
  end if;
  if not exists (select 1 from public.curso where id = p_curso and universidad_id = p_universidad) then
    raise exception 'curso_no_disponible';
  end if;
  if exists (select 1 from public.clase where curso_id = p_curso and archivo = p_archivo) then
    raise exception 'clase_ya_existe';
  end if;

  select coalesce(max(orden), 0) + 1 into v_orden from public.clase where curso_id = p_curso and universidad_id = p_universidad;
  insert into public.clase (universidad_id, curso_id, titulo, resumen, archivo, total_diapositivas, color, orden, publicada)
  values (p_universidad, p_curso, btrim(p_titulo), nullif(btrim(coalesce(p_resumen, '')), ''), p_archivo, p_total, p_color, v_orden, false)
  returning id into v_id;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_docente, 'crear_clase', 'clase', v_id, jsonb_build_object('archivo', p_archivo, 'titulo', btrim(p_titulo)));
  return v_id;
end;
$$;

revoke all on function public.registrar_clase(uuid, uuid, uuid, text, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.registrar_clase(uuid, uuid, uuid, text, text, text, integer, text) to service_role;

commit;
