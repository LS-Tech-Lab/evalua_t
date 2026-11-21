-- =====================================================================
-- Plataforma de evaluaciones y talleres - Hito 1: base, aislamiento y acceso
--
-- Reglas que esta migración hace cumplir en la propia base de datos:
--   1. Toda tabla de negocio lleva universidad_id (NOT NULL).
--   2. Las relaciones usan clave compuesta (id, universidad_id): una fila de
--      la Universidad A nunca puede apuntar a una fila de la Universidad B.
--   3. RLS: el docente solo ve filas de sus universidades y solo con 2FA (aal2).
--   4. El estudiante NO accede a tablas: todo pasa por funciones del servidor.
--   5. Los códigos se guardan solo como hash; la auditoría es de solo inserción.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Identidad y acceso
-- ---------------------------------------------------------------------

create table public.universidad (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null check (length(btrim(nombre)) between 2 and 120),
  sigla      text not null unique check (sigla ~ '^[A-Za-z0-9_-]{1,20}$'),
  estado     text not null default 'activa' check (estado in ('activa', 'archivada')),
  creado_en  timestamptz not null default now()
);

-- Cuenta del docente: el id es el mismo de auth.users (Supabase Auth).
create table public.docente (
  id         uuid primary key references auth.users (id) on delete cascade,
  nombre     text not null,
  correo     text not null,
  creado_en  timestamptz not null default now()
);

-- A qué universidades accede cada docente y con qué rol (hoy: un solo docente, rol admin).
create table public.docente_universidad (
  docente_id      uuid not null references public.docente (id) on delete cascade,
  universidad_id  uuid not null references public.universidad (id) on delete cascade,
  rol             text not null default 'admin' check (rol in ('admin')),
  primary key (docente_id, universidad_id)
);

-- Identidad mínima: SOLO la cédula. Nombre, cursos, notas y códigos viven en la membresía.
-- La cédula va cifrada (AES-GCM, en la función del servidor) y se busca por HMAC.
-- Los intentos fallidos se cuentan por cédula porque es lo único que el atacante controla.
create table public.estudiante (
  id                 uuid primary key default gen_random_uuid(),
  cedula_cifrada     text not null,
  cedula_busqueda    text not null unique,
  intentos_fallidos  int not null default 0,
  bloqueado_hasta    timestamptz,
  creado_en          timestamptz not null default now()
);

create table public.membresia (
  id              uuid primary key default gen_random_uuid(),
  universidad_id  uuid not null references public.universidad (id),
  estudiante_id   uuid not null references public.estudiante (id),
  nombre          text not null check (length(btrim(nombre)) between 2 and 160),
  estado          text not null default 'activa' check (estado in ('activa', 'suspendida', 'retirada')),
  creado_en       timestamptz not null default now(),
  unique (id, universidad_id),
  unique (universidad_id, estudiante_id)       -- máximo una membresía por universidad
);
create index on public.membresia (estudiante_id);

create table public.codigo_acceso (
  id              uuid primary key default gen_random_uuid(),
  universidad_id  uuid not null,
  membresia_id    uuid not null,
  hash            text not null,               -- Argon2id codificado; nunca el código
  estado          text not null default 'activo' check (estado in ('activo', 'revocado', 'reemplazado')),
  creado_por      uuid references public.docente (id),
  creado_en       timestamptz not null default now(),
  revocado_en     timestamptz,
  ultimo_uso      timestamptz,
  foreign key (membresia_id, universidad_id) references public.membresia (id, universidad_id)
);
-- Un solo código activo por membresía.
create unique index codigo_activo_unico on public.codigo_acceso (membresia_id) where estado = 'activo';

create table public.sesion_estudiante (
  id                 uuid primary key default gen_random_uuid(),
  universidad_id     uuid not null,
  membresia_id       uuid not null,
  token_hash         text not null unique,     -- SHA-256 del token; el token solo vive en la cookie
  creada_en          timestamptz not null default now(),
  ultima_actividad   timestamptz not null default now(),
  expira_en          timestamptz not null,
  revocada_en        timestamptz,
  ip                 text,
  agente             text,
  foreign key (membresia_id, universidad_id) references public.membresia (id, universidad_id)
);
create index on public.sesion_estudiante (membresia_id);

-- Para el límite de intentos por IP.
create table public.intento_ingreso (
  id         bigint generated always as identity primary key,
  ip         text not null,
  creado_en  timestamptz not null default now()
);
create index on public.intento_ingreso (ip, creado_en);

-- ---------------------------------------------------------------------
-- Académico
-- ---------------------------------------------------------------------

create table public.curso (
  id              uuid primary key default gen_random_uuid(),
  universidad_id  uuid not null references public.universidad (id),
  nombre          text not null check (length(btrim(nombre)) between 2 and 160),
  codigo          text not null check (length(btrim(codigo)) between 1 and 40),
  periodo         text not null check (length(btrim(periodo)) between 1 and 40),
  estado          text not null default 'activo' check (estado in ('activo', 'archivado')),
  creado_en       timestamptz not null default now(),
  unique (id, universidad_id),
  unique (universidad_id, codigo, periodo)
);

create table public.matricula (
  id              uuid primary key default gen_random_uuid(),
  universidad_id  uuid not null,
  curso_id        uuid not null,
  membresia_id    uuid not null,
  estado          text not null default 'activa' check (estado in ('activa', 'retirada')),
  creado_en       timestamptz not null default now(),
  -- Claves compuestas: curso y membresía deben ser de la MISMA universidad.
  foreign key (curso_id, universidad_id)     references public.curso (id, universidad_id),
  foreign key (membresia_id, universidad_id) references public.membresia (id, universidad_id),
  unique (curso_id, membresia_id)
);
create index on public.matricula (universidad_id, curso_id);
create index on public.matricula (membresia_id);

-- ---------------------------------------------------------------------
-- Auditoría (solo inserción)
-- ---------------------------------------------------------------------

create table public.registro_auditoria (
  id              bigint generated always as identity primary key,
  universidad_id  uuid references public.universidad (id),   -- nulo solo en eventos globales
  actor_tipo      text not null check (actor_tipo in ('docente', 'estudiante', 'sistema')),
  actor_id        uuid,
  accion          text not null,
  entidad         text,
  entidad_id      uuid,
  detalle         jsonb not null default '{}'::jsonb,
  ip              text,
  creado_en       timestamptz not null default now()
);
create index on public.registro_auditoria (universidad_id, creado_en desc);

create function public.auditoria_inmutable() returns trigger
language plpgsql as $$
begin
  raise exception 'El registro de auditoría no se puede modificar ni borrar';
end;
$$;
create trigger auditoria_sin_update before update or delete on public.registro_auditoria
  for each row execute function public.auditoria_inmutable();
create trigger auditoria_sin_truncate before truncate on public.registro_auditoria
  for each statement execute function public.auditoria_inmutable();

-- Audita automáticamente los cambios hechos directamente por el docente (p. ej. cursos).
create function public.auditar_cambio() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  fila record;
begin
  fila := case when tg_op = 'DELETE' then old else new end;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (fila.universidad_id, 'docente', auth.uid(), lower(tg_op) || '_' || tg_table_name,
          tg_table_name, fila.id, to_jsonb(fila));
  return fila;
end;
$$;
create trigger auditar_curso after insert or update or delete on public.curso
  for each row execute function public.auditar_cambio();

-- ---------------------------------------------------------------------
-- Funciones de apoyo para RLS
-- ---------------------------------------------------------------------

-- Universidades a las que accede el docente de la sesión. Exige 2FA (aal2):
-- sin segundo factor, la lista es vacía y por tanto no se ve nada.
create function public.mis_universidades() returns setof uuid
language sql stable security definer set search_path = public as $$
  select du.universidad_id
  from public.docente_universidad du
  where du.docente_id = auth.uid()
    and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

-- Crear una universidad y vincularla al docente que la crea.
create function public.crear_universidad(p_nombre text, p_sigla text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  nueva uuid;
begin
  if not exists (select 1 from public.docente where id = auth.uid())
     or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'No autorizado';
  end if;
  insert into public.universidad (nombre, sigla) values (p_nombre, p_sigla) returning id into nueva;
  insert into public.docente_universidad (docente_id, universidad_id) values (auth.uid(), nueva);
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (nueva, 'docente', auth.uid(), 'crear_universidad', 'universidad', nueva,
          jsonb_build_object('nombre', p_nombre, 'sigla', p_sigla));
  return nueva;
end;
$$;

-- Alta atómica de una membresía (estudiante + membresía + matrícula + código).
-- Solo la usan las funciones del servidor (service_role), que ya cifraron la cédula
-- y calcularon el hash del código.
create function public.alta_membresia(
  p_universidad     uuid,
  p_curso           uuid,
  p_nombre          text,
  p_cedula_cifrada  text,
  p_cedula_busqueda text,
  p_codigo_hash     text,
  p_actor           uuid
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  est uuid;
  mem uuid;
begin
  if not exists (select 1 from public.curso where id = p_curso and universidad_id = p_universidad) then
    raise exception 'curso_invalido';
  end if;

  insert into public.estudiante (cedula_cifrada, cedula_busqueda)
  values (p_cedula_cifrada, p_cedula_busqueda)
  on conflict (cedula_busqueda) do nothing;
  select id into est from public.estudiante where cedula_busqueda = p_cedula_busqueda;

  if exists (select 1 from public.membresia where universidad_id = p_universidad and estudiante_id = est) then
    raise exception 'membresia_existente';
  end if;

  insert into public.membresia (universidad_id, estudiante_id, nombre)
  values (p_universidad, est, p_nombre) returning id into mem;

  insert into public.matricula (universidad_id, curso_id, membresia_id)
  values (p_universidad, p_curso, mem);

  insert into public.codigo_acceso (universidad_id, membresia_id, hash, creado_por)
  values (p_universidad, mem, p_codigo_hash, p_actor);

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, 'alta_estudiante', 'membresia', mem,
          jsonb_build_object('curso_id', p_curso)),
         (p_universidad, 'docente', p_actor, 'generar_codigo', 'membresia', mem, '{}'::jsonb);
  return mem;
end;
$$;

-- Vincula al primer docente (ya creado en Supabase Auth) con todas las universidades.
-- Se ejecuta una sola vez, a mano, desde el SQL editor (rol postgres).
create function public.bootstrap_docente(p_user uuid, p_nombre text, p_correo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.docente (id, nombre, correo) values (p_user, p_nombre, p_correo)
  on conflict (id) do update set nombre = excluded.nombre, correo = excluded.correo;
  insert into public.docente_universidad (docente_id, universidad_id)
  select p_user, u.id from public.universidad u
  on conflict do nothing;
end;
$$;

-- ---------------------------------------------------------------------
-- Permisos y RLS
-- ---------------------------------------------------------------------

-- Punto de partida: nadie accede a nada.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;

alter table public.universidad          enable row level security;
alter table public.docente              enable row level security;
alter table public.docente_universidad  enable row level security;
alter table public.estudiante           enable row level security;
alter table public.membresia            enable row level security;
alter table public.codigo_acceso        enable row level security;
alter table public.sesion_estudiante    enable row level security;
alter table public.intento_ingreso      enable row level security;
alter table public.curso                enable row level security;
alter table public.matricula            enable row level security;
alter table public.registro_auditoria   enable row level security;

-- Docente (rol "authenticated" con 2FA). El rol anon no recibe nada.
grant execute on function public.mis_universidades()            to authenticated;
grant execute on function public.crear_universidad(text, text)  to authenticated;

grant select on public.universidad, public.docente, public.docente_universidad to authenticated;
create policy universidad_docente on public.universidad for select to authenticated
  using (id in (select public.mis_universidades()));
create policy docente_propio on public.docente for select to authenticated
  using (id = auth.uid());
create policy docente_univ_propio on public.docente_universidad for select to authenticated
  using (docente_id = auth.uid());

grant select, insert, update, delete on public.curso to authenticated;
create policy curso_docente_select on public.curso for select to authenticated
  using (universidad_id in (select public.mis_universidades()));
create policy curso_docente_insert on public.curso for insert to authenticated
  with check (universidad_id in (select public.mis_universidades()));
create policy curso_docente_update on public.curso for update to authenticated
  using (universidad_id in (select public.mis_universidades()))
  with check (universidad_id in (select public.mis_universidades()));
create policy curso_docente_delete on public.curso for delete to authenticated
  using (universidad_id in (select public.mis_universidades()));

-- Lectura solamente; las altas pasan por funciones del servidor.
grant select on public.membresia, public.matricula, public.registro_auditoria to authenticated;
create policy membresia_docente on public.membresia for select to authenticated
  using (universidad_id in (select public.mis_universidades()));
create policy matricula_docente on public.matricula for select to authenticated
  using (universidad_id in (select public.mis_universidades()));
create policy auditoria_docente on public.registro_auditoria for select to authenticated
  using (universidad_id in (select public.mis_universidades()));

-- Estado del código SIN el hash (permiso por columnas).
grant select (id, universidad_id, membresia_id, estado, creado_en, revocado_en, ultimo_uso)
  on public.codigo_acceso to authenticated;
create policy codigo_docente on public.codigo_acceso for select to authenticated
  using (universidad_id in (select public.mis_universidades()));

-- estudiante, sesion_estudiante e intento_ingreso: sin política y sin permisos
-- para authenticated/anon. Solo las funciones del servidor (service_role) los tocan.
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;
revoke execute on function public.bootstrap_docente(uuid, text, text) from service_role;
