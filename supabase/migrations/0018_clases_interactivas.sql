-- 0018 · Clases interactivas dentro de cada curso.
-- · `clase`: una clase por curso (archivo HTML que vive en la carpeta /clases del repositorio). Se publica y
--   se despublica; nunca se borra.
-- · `clase_avance`: por qué diapositiva va cada estudiante (para retomar y para que el docente vea el avance).
-- · El estudiante nunca toca estas tablas: solo habla con `estudiante-examen`, que usa las funciones de abajo.
--   Las ve únicamente quien tiene matrícula activa en el curso de la clase.
-- · El docente (aal2) lee y edita las de sus universidades con RLS.

-- ---------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------
create table public.clase (
  id                 uuid primary key default gen_random_uuid(),
  universidad_id     uuid not null,
  curso_id           uuid not null,
  titulo             text not null check (length(btrim(titulo)) between 2 and 160),
  resumen            text check (resumen is null or length(resumen) <= 400),
  archivo            text not null check (archivo ~ '^[a-z0-9][a-z0-9-]{0,60}$'),   -- carpeta /clases/<archivo>.html
  total_diapositivas integer not null check (total_diapositivas between 1 and 500),
  color              text not null default '#c8f31d' check (color ~ '^#[0-9a-fA-F]{6}$'),  -- identidad de la clase
  orden              integer not null default 0,
  publicada          boolean not null default false,
  creado_en          timestamptz not null default now(),
  foreign key (curso_id, universidad_id) references public.curso (id, universidad_id),
  unique (id, universidad_id),
  unique (curso_id, archivo)
);
create index on public.clase (universidad_id, curso_id, orden);

create table public.clase_avance (
  universidad_id  uuid not null,
  clase_id        uuid not null,
  membresia_id    uuid not null,
  diapositiva     integer not null default 1 check (diapositiva >= 1),   -- dónde se quedó
  maxima          integer not null default 1 check (maxima >= 1),        -- la más lejana que vio
  completada      boolean not null default false,                        -- llegó a la última
  actualizado_en  timestamptz not null default now(),
  primary key (clase_id, membresia_id),
  foreign key (clase_id, universidad_id)     references public.clase (id, universidad_id),
  foreign key (membresia_id, universidad_id) references public.membresia (id, universidad_id)
);
create index on public.clase_avance (universidad_id, membresia_id);

-- Auditoría de los cambios del docente (antes y después), igual que en cursos.
create trigger auditar_clase after insert or update or delete on public.clase
  for each row execute function public.auditar_cambio_curso();

-- Una clase no cambia de curso ni de universidad (aislamiento estricto).
create function public.clase_curso_fijo() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.universidad_id is distinct from old.universidad_id or new.curso_id is distinct from old.curso_id then
    raise exception 'curso_fijo: una clase no puede cambiar de curso ni de universidad';
  end if;
  return new;
end;
$$;
revoke all on function public.clase_curso_fijo() from public, anon, authenticated;
create trigger clase_curso_fijo before update on public.clase
  for each row execute function public.clase_curso_fijo();

-- ---------------------------------------------------------------------
-- RLS: solo el docente (con 2FA) y solo de sus universidades. Nada se borra.
-- ---------------------------------------------------------------------
alter table public.clase        enable row level security;
alter table public.clase_avance enable row level security;

grant select, insert, update on public.clase to authenticated;
grant select on public.clase_avance to authenticated;
grant all on public.clase, public.clase_avance to service_role;

create policy clase_docente_select on public.clase for select to authenticated
  using (universidad_id in (select public.mis_universidades()));
create policy clase_docente_insert on public.clase for insert to authenticated
  with check (universidad_id in (select public.mis_universidades()));
create policy clase_docente_update on public.clase for update to authenticated
  using (universidad_id in (select public.mis_universidades()))
  with check (universidad_id in (select public.mis_universidades()));
create policy clase_avance_docente on public.clase_avance for select to authenticated
  using (universidad_id in (select public.mis_universidades()));

-- ---------------------------------------------------------------------
-- Funciones del servidor (solo service_role). La identidad llega de la cookie, nunca del navegador.
-- ---------------------------------------------------------------------

-- Clases publicadas de un curso en el que el estudiante tiene matrícula activa, con su avance.
create function public.listar_clases_estudiante(p_membresia uuid, p_universidad uuid, p_curso uuid)
returns table (id uuid, titulo text, resumen text, color text, total_diapositivas integer, orden integer,
               diapositiva integer, maxima integer, completada boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.titulo, c.resumen, c.color, c.total_diapositivas, c.orden,
         coalesce(a.diapositiva, 1), coalesce(a.maxima, 0), coalesce(a.completada, false)
  from public.clase c
  join public.matricula m on m.curso_id = c.curso_id and m.universidad_id = c.universidad_id
  join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
  left join public.clase_avance a on a.clase_id = c.id and a.membresia_id = m.membresia_id
  where c.universidad_id = p_universidad
    and c.curso_id = p_curso
    and c.publicada
    and m.membresia_id = p_membresia and m.estado = 'activa'
    and me.estado = 'activa'
  order by c.orden, c.creado_en;
$$;

-- Datos de UNA clase si el estudiante puede verla; si no, 'clase_no_disponible' (no se distingue el motivo).
create function public.acceso_clase_estudiante(p_membresia uuid, p_universidad uuid, p_clase uuid)
returns table (id uuid, curso_id uuid, titulo text, archivo text, color text, total_diapositivas integer, diapositiva integer)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  select c.id, c.curso_id, c.titulo, c.archivo, c.color, c.total_diapositivas, coalesce(a.diapositiva, 1)
  from public.clase c
  join public.matricula m on m.curso_id = c.curso_id and m.universidad_id = c.universidad_id
  join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
  left join public.clase_avance a on a.clase_id = c.id and a.membresia_id = m.membresia_id
  where c.id = p_clase and c.universidad_id = p_universidad and c.publicada
    and m.membresia_id = p_membresia and m.estado = 'activa'
    and me.estado = 'activa';
  if not found then raise exception 'clase_no_disponible'; end if;
end;
$$;

-- Guarda dónde va el estudiante. La «más lejana» solo sube; «completada» no se desmarca.
create function public.guardar_avance_clase(p_membresia uuid, p_universidad uuid, p_clase uuid, p_diapositiva integer)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_total integer;
  d integer;
begin
  select c.total_diapositivas into v_total
  from public.clase c
  join public.matricula m on m.curso_id = c.curso_id and m.universidad_id = c.universidad_id
  join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
  where c.id = p_clase and c.universidad_id = p_universidad and c.publicada
    and m.membresia_id = p_membresia and m.estado = 'activa' and me.estado = 'activa';
  if v_total is null then raise exception 'clase_no_disponible'; end if;
  if p_diapositiva is null then raise exception 'datos_invalidos'; end if;
  d := greatest(1, least(p_diapositiva, v_total));

  insert into public.clase_avance (universidad_id, clase_id, membresia_id, diapositiva, maxima, completada)
  values (p_universidad, p_clase, p_membresia, d, d, d >= v_total)
  on conflict (clase_id, membresia_id) do update
    set diapositiva    = excluded.diapositiva,
        maxima         = greatest(public.clase_avance.maxima, excluded.maxima),
        completada     = public.clase_avance.completada or greatest(public.clase_avance.maxima, excluded.maxima) >= v_total,
        actualizado_en = now();
end;
$$;

-- Datos de una clase para el docente (la ve aunque no esté publicada), solo de su universidad.
create function public.acceso_clase_docente(p_universidad uuid, p_clase uuid)
returns table (id uuid, curso_id uuid, titulo text, archivo text, color text, total_diapositivas integer)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  select c.id, c.curso_id, c.titulo, c.archivo, c.color, c.total_diapositivas
  from public.clase c where c.id = p_clase and c.universidad_id = p_universidad;
  if not found then raise exception 'clase_no_disponible'; end if;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'listar_clases_estudiante(uuid, uuid, uuid)',
    'acceso_clase_estudiante(uuid, uuid, uuid)',
    'guardar_avance_clase(uuid, uuid, uuid, integer)',
    'acceso_clase_docente(uuid, uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
