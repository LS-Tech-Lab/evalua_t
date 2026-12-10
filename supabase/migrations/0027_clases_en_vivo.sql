-- 0027 · Clases en vivo (opción 1: el docente programa la clase con un enlace de videollamada, p. ej. Google Meet).
--  · La plataforma NO transmite video: solo guarda fecha, hora y enlace, y se los muestra a los estudiantes matriculados.
--  · Enlaces permitidos (para que nadie pueda poner un sitio ajeno): Google Meet, Zoom, Jitsi y Microsoft Teams, solo https.
--  · El estudiante recibe el enlace únicamente desde 15 min antes del inicio hasta 1 h después de la hora de fin;
--    fuera de esa ventana ve la clase sin enlace (así no circula por adelantado).
--  · Nada se borra: una clase cancelada queda archivada (estado = 'cancelada').
--  · grabacion_url (opcional) se agrega después de la clase.
-- Docente (authenticated, 2FA validado dentro): clase_vivo_guardar, clase_vivo_cancelar. Estudiante (service_role): clases_vivo_estudiante.

create table public.clase_vivo (
  id             uuid primary key default gen_random_uuid(),
  universidad_id uuid not null,
  curso_id       uuid not null,
  titulo         text not null check (length(btrim(titulo)) between 1 and 120),
  descripcion    text check (descripcion is null or length(descripcion) <= 1000),
  inicia_en      timestamptz not null,
  duracion_min   int  not null default 60 check (duracion_min between 15 and 480),
  enlace         text not null check (length(enlace) <= 300),
  grabacion_url  text check (grabacion_url is null or (length(grabacion_url) <= 500 and grabacion_url ~ '^https://[^\s]+$')),
  estado         text not null default 'programada' check (estado in ('programada', 'cancelada')),
  creado_por     uuid not null,
  creada_en      timestamptz not null default now(),
  unique (id, universidad_id),
  foreign key (curso_id, universidad_id) references public.curso (id, universidad_id)
);
create index on public.clase_vivo (universidad_id, curso_id, inicia_en desc);

alter table public.clase_vivo enable row level security;
grant select on public.clase_vivo to authenticated;
grant all on public.clase_vivo to service_role;
create policy clase_vivo_docente on public.clase_vivo for select to authenticated
  using (universidad_id in (select public.mis_universidades()));

-- ¿El enlace es de una videollamada permitida? (solo https, sin espacios)
create function public.enlace_clase_valido(p_url text) returns boolean
language sql immutable set search_path = public as $$
  select p_url is not null and length(p_url) <= 300 and (
       p_url ~ '^https://meet\.google\.com/[a-z0-9-]{3,}(\?[^\s]*)?$'
    or p_url ~ '^https://([a-z0-9-]+\.)?zoom\.us/j/[0-9]{6,}(\?[^\s]*)?$'
    or p_url ~ '^https://meet\.jit\.si/[A-Za-z0-9_-]{3,}$'
    or p_url ~ '^https://teams\.microsoft\.com/l/meetup-join/[^\s]+$');
$$;

-- Crear (p_id null) o editar una clase en vivo. p_contenido: {titulo, descripcion, inicia_en, duracion_min, enlace, grabacion_url}
create function public.clase_vivo_guardar(p_universidad uuid, p_curso uuid, p_id uuid, p_contenido jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  c public.clase_vivo;
  v_titulo text;
  v_desc text;
  v_inicia timestamptz;
  v_dur int;
  v_enlace text;
  v_grab text;
  nuevo uuid;
begin
  if p_universidad is null or p_universidad not in (select public.mis_universidades()) then raise exception 'No autorizado'; end if;
  if p_contenido is null or jsonb_typeof(p_contenido) <> 'object' then raise exception 'datos_invalidos'; end if;
  if not exists (select 1 from public.curso where id = p_curso and universidad_id = p_universidad and estado = 'activo') then
    raise exception 'datos_invalidos: curso no disponible';
  end if;

  if p_id is not null then
    select * into c from public.clase_vivo where id = p_id and universidad_id = p_universidad and curso_id = p_curso for update;
    if not found then raise exception 'datos_invalidos: clase no encontrada'; end if;
    if c.estado = 'cancelada' then raise exception 'Una clase cancelada no se puede editar'; end if;
  end if;

  v_titulo := btrim(coalesce(p_contenido ->> 'titulo', c.titulo));
  v_desc   := case when p_contenido ? 'descripcion' then nullif(btrim(coalesce(p_contenido ->> 'descripcion', '')), '') else c.descripcion end;
  begin
    v_inicia := coalesce((p_contenido ->> 'inicia_en')::timestamptz, c.inicia_en);
    v_dur    := coalesce((p_contenido ->> 'duracion_min')::int, c.duracion_min, 60);
  exception when others then
    raise exception 'La fecha, la hora o la duración no son válidas';
  end;
  v_enlace := btrim(coalesce(p_contenido ->> 'enlace', c.enlace));
  v_grab   := case when p_contenido ? 'grabacion_url' then nullif(btrim(coalesce(p_contenido ->> 'grabacion_url', '')), '') else c.grabacion_url end;

  if v_titulo is null or length(v_titulo) not between 1 and 120 then raise exception 'El título debe tener entre 1 y 120 caracteres'; end if;
  if v_desc is not null and length(v_desc) > 1000 then raise exception 'La descripción no puede pasar de 1000 caracteres'; end if;
  if v_inicia is null then raise exception 'Falta la fecha y hora de inicio'; end if;
  if v_dur not between 15 and 480 then raise exception 'La duración debe ser de 15 a 480 minutos'; end if;
  if not public.enlace_clase_valido(v_enlace) then
    raise exception 'El enlace debe ser de Google Meet, Zoom, Jitsi o Teams (https)';
  end if;
  if v_grab is not null and (length(v_grab) > 500 or v_grab !~ '^https://[^\s]+$') then
    raise exception 'El enlace de la grabación debe empezar por https://';
  end if;

  if p_id is null then
    insert into public.clase_vivo (universidad_id, curso_id, titulo, descripcion, inicia_en, duracion_min, enlace, grabacion_url, creado_por)
    values (p_universidad, p_curso, v_titulo, v_desc, v_inicia, v_dur, v_enlace, v_grab, auth.uid())
    returning id into nuevo;
    insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
    values (p_universidad, 'docente', auth.uid(), 'clase_vivo_crear', 'clase_vivo', nuevo, jsonb_build_object('curso_id', p_curso, 'inicia_en', v_inicia));
    return nuevo;
  end if;

  update public.clase_vivo set titulo = v_titulo, descripcion = v_desc, inicia_en = v_inicia, duracion_min = v_dur, enlace = v_enlace, grabacion_url = v_grab
   where id = c.id;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', auth.uid(), 'clase_vivo_editar', 'clase_vivo', c.id, jsonb_build_object('curso_id', p_curso, 'inicia_en', v_inicia));
  return c.id;
end;
$$;

create function public.clase_vivo_cancelar(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  c public.clase_vivo;
begin
  select * into c from public.clase_vivo where id = p_id for update;
  if not found or c.universidad_id not in (select public.mis_universidades()) then raise exception 'No autorizado'; end if;
  if c.estado = 'cancelada' then return; end if;
  update public.clase_vivo set estado = 'cancelada' where id = c.id;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (c.universidad_id, 'docente', auth.uid(), 'clase_vivo_cancelar', 'clase_vivo', c.id, jsonb_build_object('curso_id', c.curso_id));
end;
$$;

-- Lo que ve el estudiante: clases no canceladas de su curso (próximas y de los últimos 60 días), con el enlace solo en la ventana de entrada.
create function public.clases_vivo_estudiante(p_membresia uuid, p_universidad uuid, p_curso uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform 1
    from public.curso c
    join public.matricula m on m.curso_id = c.id and m.universidad_id = c.universidad_id
    join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
   where c.id = p_curso and c.universidad_id = p_universidad and c.estado = 'activo'
     and m.membresia_id = p_membresia and m.estado = 'activa' and me.estado = 'activa';
  if not found then raise exception 'clase_no_disponible'; end if;

  return coalesce((
    select jsonb_agg(x order by (x ->> 'inicia_en')) from (
      select jsonb_build_object(
        'id', v.id, 'titulo', v.titulo, 'descripcion', v.descripcion, 'inicia_en', v.inicia_en, 'duracion_min', v.duracion_min,
        'puede_entrar', now() between v.inicia_en - interval '15 minutes' and v.inicia_en + make_interval(mins => v.duracion_min) + interval '1 hour',
        'enlace', case when now() between v.inicia_en - interval '15 minutes' and v.inicia_en + make_interval(mins => v.duracion_min) + interval '1 hour'
                       then v.enlace end,
        'terminada', now() > v.inicia_en + make_interval(mins => v.duracion_min) + interval '1 hour',
        'grabacion_url', v.grabacion_url) as x
        from public.clase_vivo v
       where v.universidad_id = p_universidad and v.curso_id = p_curso and v.estado = 'programada'
         and v.inicia_en > now() - interval '60 days'
       limit 100) t), '[]'::jsonb);
end;
$$;

-- Permisos
revoke all on function public.enlace_clase_valido(text) from public, anon, authenticated;
revoke all on function public.clase_vivo_guardar(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.clase_vivo_cancelar(uuid) from public, anon, authenticated;
revoke all on function public.clases_vivo_estudiante(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.enlace_clase_valido(text), public.clase_vivo_guardar(uuid, uuid, uuid, jsonb),
  public.clase_vivo_cancelar(uuid), public.clases_vivo_estudiante(uuid, uuid, uuid) to service_role;
grant execute on function public.clase_vivo_guardar(uuid, uuid, uuid, jsonb), public.clase_vivo_cancelar(uuid) to authenticated;
