-- Hito 3: talleres con entrega de archivos, publicación de notas, avisos dentro de la
-- plataforma y reportes. Todo lleva universidad_id y claves compuestas, igual que antes.
-- Los estudiantes nunca tocan tablas: usan funciones de servidor (service_role).

-- ----------------------------------------------------------------- evaluación
alter table public.evaluacion
  add column max_archivos    int     not null default 1  check (max_archivos between 1 and 5),
  add column tam_max_mb      int     not null default 10 check (tam_max_mb between 1 and 25),
  add column mostrar_detalle boolean not null default false;

-- Reglas de la evaluación (reemplaza la versión del hito 2): ahora también se publican talleres.
create or replace function public.evaluacion_reglas() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n int;
  total numeric;
  publicando boolean;
begin
  if tg_op = 'DELETE' then
    if old.estado <> 'borrador' then
      raise exception 'Solo se puede borrar una evaluación en borrador';
    end if;
    return old;
  end if;

  new.actualizado_en := now();

  if tg_op = 'UPDATE' then
    if new.tipo <> old.tipo then
      raise exception 'No se puede cambiar el tipo de una evaluación';
    end if;
    if old.estado <> 'borrador' and new.estado <> 'borrador'
       and (new.curso_id, new.tiempo_limite_min, new.intentos, new.aleatorio_preguntas, new.aleatorio_opciones,
            new.nota_maxima, new.max_archivos, new.tam_max_mb)
           is distinct from
           (old.curso_id, old.tiempo_limite_min, old.intentos, old.aleatorio_preguntas, old.aleatorio_opciones,
            old.nota_maxima, old.max_archivos, old.tam_max_mb) then
      raise exception 'La evaluación ya está publicada: vuelve a borrador para cambiar su configuración';
    end if;
    if (new.id, new.universidad_id) is distinct from (old.id, old.universidad_id) then
      raise exception 'No se puede cambiar la identidad ni la universidad de una evaluación';
    end if;
    if old.estado <> 'borrador' and new.estado = 'borrador' then
      if old.notas_publicadas then
        raise exception 'Oculta las notas antes de volver a borrador';
      end if;
      if exists (select 1 from public.intento_examen where evaluacion_id = old.id)
         or exists (select 1 from public.entrega where evaluacion_id = old.id) then
        raise exception 'No se puede volver a borrador: ya hay estudiantes que lo empezaron';
      end if;
    end if;
  end if;

  publicando := new.estado = 'publicada';
  if publicando and tg_op = 'UPDATE' then
    publicando := old.estado = 'borrador';
  end if;

  if publicando then
    if new.tipo = 'examen' then
      select count(*), coalesce(sum(puntaje), 0) into n, total from public.evaluacion_pregunta where evaluacion_id = new.id;
      if n = 0 then raise exception 'Agrega al menos una pregunta antes de publicar'; end if;
      if total <= 0 then raise exception 'El puntaje total del examen debe ser mayor que cero'; end if;
    end if;
    if new.abre_en is null or new.cierra_en is null then raise exception 'Indica la fecha de apertura y la de cierre'; end if;
    if new.cierra_en <= new.abre_en then raise exception 'El cierre debe ser posterior a la apertura'; end if;
    if new.cierra_en <= now() then raise exception 'La fecha de cierre ya pasó'; end if;
  end if;
  return new;
end;
$$;

-- Un taller no lleva preguntas.
create function public.evaluacion_pregunta_no_taller() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.evaluacion where id = new.evaluacion_id and tipo = 'taller') then
    raise exception 'Un taller no lleva preguntas: los estudiantes entregan archivos';
  end if;
  return new;
end;
$$;
create trigger evaluacion_pregunta_no_taller_trg before insert on public.evaluacion_pregunta
  for each row execute function public.evaluacion_pregunta_no_taller();

-- Las notas solo se publican con publicar_notas() (que valida y avisa a los estudiantes).
create function public.evaluacion_guardia_notas() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.notas_publicadas := false;
  elsif new.notas_publicadas is distinct from old.notas_publicadas
        and coalesce(current_setting('app.pub_notas', true), '') <> '1' then
    raise exception 'Usa el botón Publicar notas';
  end if;
  return new;
end;
$$;
create trigger evaluacion_guardia_notas_trg before insert or update on public.evaluacion
  for each row execute function public.evaluacion_guardia_notas();

-- ------------------------------------------------------------------- avisos
create table public.notificacion (
  id              uuid primary key default gen_random_uuid(),
  universidad_id  uuid not null,
  membresia_id    uuid not null,
  tipo            text not null check (tipo in ('evaluacion_nueva', 'notas_publicadas', 'entrega_calificada')),
  titulo          text not null check (length(titulo) between 1 and 200),
  cuerpo          text not null default '' check (length(cuerpo) <= 500),
  evaluacion_id   uuid,
  creada_en       timestamptz not null default now(),
  leida_en        timestamptz,
  foreign key (membresia_id, universidad_id) references public.membresia (id, universidad_id),
  foreign key (evaluacion_id, universidad_id) references public.evaluacion (id, universidad_id) on delete cascade
);
create index on public.notificacion (membresia_id, creada_en desc);
create index on public.notificacion (universidad_id, evaluacion_id);

-- Al publicar una evaluación se avisa a los estudiantes activos del curso (una sola vez).
create function public.notificar_evaluacion_nueva() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notificacion (universidad_id, membresia_id, tipo, titulo, cuerpo, evaluacion_id)
  select new.universidad_id, m.membresia_id, 'evaluacion_nueva',
         case when new.tipo = 'taller' then 'Nuevo taller: ' else 'Nueva evaluación: ' end || left(new.titulo, 150),
         'Cierra el ' || to_char(new.cierra_en at time zone 'America/Caracas', 'DD/MM/YYYY HH24:MI'),
         new.id
    from public.matricula m
    join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
   where m.curso_id = new.curso_id and m.universidad_id = new.universidad_id
     and m.estado = 'activa' and me.estado = 'activa'
     and not exists (select 1 from public.notificacion x
                      where x.evaluacion_id = new.id and x.membresia_id = m.membresia_id and x.tipo = 'evaluacion_nueva');
  return null;
end;
$$;
create trigger notificar_evaluacion_nueva_trg
  after update of estado on public.evaluacion
  for each row when (old.estado = 'borrador' and new.estado = 'publicada')
  execute function public.notificar_evaluacion_nueva();

-- ------------------------------------------------------------------ entregas
create table public.entrega (
  id              uuid primary key default gen_random_uuid(),
  universidad_id  uuid not null,
  evaluacion_id   uuid not null,
  membresia_id    uuid not null,
  creada_en       timestamptz not null default now(),
  actualizada_en  timestamptz not null default now(),
  nota            numeric(6,2) check (nota is null or nota >= 0),
  comentario      text check (comentario is null or length(comentario) <= 2000),
  calificado_por  uuid references public.docente (id),
  calificado_en   timestamptz,
  unique (id, universidad_id),
  unique (evaluacion_id, membresia_id),
  foreign key (evaluacion_id, universidad_id) references public.evaluacion (id, universidad_id),
  foreign key (membresia_id, universidad_id)  references public.membresia (id, universidad_id)
);
create index on public.entrega (universidad_id, evaluacion_id);

create table public.entrega_archivo (
  id              uuid primary key default gen_random_uuid(),
  universidad_id  uuid not null,
  entrega_id      uuid not null,
  ruta            text not null unique,
  nombre          text not null check (length(nombre) between 1 and 200),
  tam_bytes       bigint not null check (tam_bytes > 0),
  estado          text not null default 'pendiente' check (estado in ('pendiente', 'subido')),
  creado_en       timestamptz not null default now(),
  subido_en       timestamptz,
  foreign key (entrega_id, universidad_id) references public.entrega (id, universidad_id) on delete cascade
);
create index on public.entrega_archivo (universidad_id, entrega_id);

-- Bucket privado: sin políticas, solo el servidor (service_role) lo toca.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('entregas', 'entregas', false, 26214400)
    on conflict (id) do nothing;
  end if;
end $$;

-- Extensiones permitidas para entregas
create function public.extension_permitida(p_nombre text) returns text
language sql immutable set search_path = public as $$
  select case when e = any (array['pdf','doc','docx','xls','xlsx','ppt','pptx','odt','ods','odp','txt','csv','zip','png','jpg','jpeg'])
              then e end
    from (select lower(substring(p_nombre from '\.([A-Za-z0-9]{1,5})$')) as e) t;
$$;

-- El estudiante pide subir un archivo: se valida todo y se reserva la ruta.
create function public.preparar_archivo_entrega(p_membresia uuid, p_universidad uuid, p_evaluacion uuid, p_nombre text, p_tam bigint)
returns table (archivo_id uuid, ruta text)
language plpgsql security definer set search_path = public as $$
declare
  e public.evaluacion;
  ent public.entrega;
  ext text;
  usados int;
  nuevo uuid := gen_random_uuid();
  nombre_limpio text;
begin
  perform pg_advisory_xact_lock(hashtext('entrega' || p_membresia::text || p_evaluacion::text));

  select * into e from public.evaluacion
   where id = p_evaluacion and universidad_id = p_universidad and estado = 'publicada' and tipo = 'taller';
  if not found or not exists (
       select 1 from public.matricula
        where membresia_id = p_membresia and curso_id = e.curso_id and universidad_id = p_universidad and estado = 'activa') then
    raise exception 'no_disponible';
  end if;
  if now() < e.abre_en or now() > e.cierra_en then raise exception 'fuera_de_ventana'; end if;

  nombre_limpio := left(btrim(regexp_replace(coalesce(p_nombre, ''), '^.*[\\/]', '')), 200);
  ext := public.extension_permitida(nombre_limpio);
  if nombre_limpio = '' or ext is null then raise exception 'tipo_no_permitido'; end if;
  if p_tam is null or p_tam <= 0 or p_tam > e.tam_max_mb::bigint * 1024 * 1024 then raise exception 'archivo_grande'; end if;

  insert into public.entrega (universidad_id, evaluacion_id, membresia_id)
  values (p_universidad, p_evaluacion, p_membresia)
  on conflict (evaluacion_id, membresia_id) do nothing;
  select * into ent from public.entrega where evaluacion_id = p_evaluacion and membresia_id = p_membresia;
  if ent.nota is not null then raise exception 'entrega_calificada'; end if;

  -- Reservas que nunca se completaron (más de una hora) se descartan
  delete from public.entrega_archivo
   where entrega_id = ent.id and universidad_id = p_universidad and estado = 'pendiente' and creado_en < now() - interval '1 hour';

  select count(*) into usados from public.entrega_archivo where entrega_id = ent.id and universidad_id = p_universidad;
  if usados >= e.max_archivos then raise exception 'demasiados_archivos'; end if;

  insert into public.entrega_archivo (id, universidad_id, entrega_id, ruta, nombre, tam_bytes)
  values (nuevo, p_universidad, ent.id,
          p_universidad || '/' || p_evaluacion || '/' || p_membresia || '/' || nuevo || '.' || ext,
          nombre_limpio, p_tam);
  return query select a.id, a.ruta from public.entrega_archivo a where a.id = nuevo;
end;
$$;

-- El archivo ya está en el almacenamiento: se confirma con su tamaño real.
create function public.confirmar_archivo_entrega(p_membresia uuid, p_universidad uuid, p_archivo uuid, p_tam_real bigint)
returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.entrega_archivo;
  ent public.entrega;
  e public.evaluacion;
begin
  select a2.* into a from public.entrega_archivo a2
    join public.entrega en on en.id = a2.entrega_id and en.universidad_id = a2.universidad_id
   where a2.id = p_archivo and a2.universidad_id = p_universidad and en.membresia_id = p_membresia and a2.estado = 'pendiente'
   for update of a2;
  if not found then raise exception 'archivo_invalido'; end if;
  select * into ent from public.entrega where id = a.entrega_id and universidad_id = p_universidad;
  select * into e from public.evaluacion where id = ent.evaluacion_id and universidad_id = p_universidad;
  if ent.nota is not null then raise exception 'entrega_calificada'; end if;
  if now() > e.cierra_en + interval '2 minutes' then raise exception 'fuera_de_ventana'; end if;
  if p_tam_real is null or p_tam_real <= 0 or p_tam_real > e.tam_max_mb::bigint * 1024 * 1024 then raise exception 'archivo_grande'; end if;

  update public.entrega_archivo set estado = 'subido', subido_en = now(), tam_bytes = p_tam_real where id = a.id;
  update public.entrega set actualizada_en = now() where id = ent.id;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'estudiante', p_membresia, 'entregar_archivo', 'entrega', ent.id,
          jsonb_build_object('evaluacion_id', e.id, 'archivo', a.nombre));
end;
$$;

-- Borra un archivo (pendiente o subido) mientras la entrega esté abierta; devuelve la ruta a borrar del almacenamiento.
create function public.quitar_archivo_entrega(p_membresia uuid, p_universidad uuid, p_archivo uuid, p_forzar boolean default false)
returns text
language plpgsql security definer set search_path = public as $$
declare
  a public.entrega_archivo;
  ent public.entrega;
  e public.evaluacion;
begin
  select a2.* into a from public.entrega_archivo a2
    join public.entrega en on en.id = a2.entrega_id and en.universidad_id = a2.universidad_id
   where a2.id = p_archivo and a2.universidad_id = p_universidad and en.membresia_id = p_membresia
   for update of a2;
  if not found then raise exception 'archivo_invalido'; end if;
  select * into ent from public.entrega where id = a.entrega_id and universidad_id = p_universidad;
  select * into e from public.evaluacion where id = ent.evaluacion_id and universidad_id = p_universidad;
  if not p_forzar then
    if ent.nota is not null then raise exception 'entrega_calificada'; end if;
    if now() > e.cierra_en then raise exception 'fuera_de_ventana'; end if;
  end if;
  delete from public.entrega_archivo where id = a.id;
  update public.entrega set actualizada_en = now() where id = ent.id;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'estudiante', p_membresia, 'quitar_archivo_entrega', 'entrega', ent.id,
          jsonb_build_object('evaluacion_id', e.id, 'archivo', a.nombre));
  return a.ruta;
end;
$$;

-- Talleres del estudiante, con sus archivos ya subidos.
create function public.listar_talleres_estudiante(p_membresia uuid, p_universidad uuid)
returns table (
  evaluacion_id uuid, curso_codigo text, curso_nombre text, titulo text, instrucciones text,
  abre_en timestamptz, cierra_en timestamptz, max_archivos int, tam_max_mb int,
  ventana text, ahora timestamptz, calificada boolean, archivos jsonb
)
language sql stable security definer set search_path = public as $$
  select e.id, c.codigo, c.nombre, e.titulo, e.instrucciones, e.abre_en, e.cierra_en, e.max_archivos, e.tam_max_mb,
         case when now() < e.abre_en then 'proxima' when now() > e.cierra_en then 'cerrada' else 'abierta' end,
         now(),
         coalesce((select en.nota is not null from public.entrega en where en.evaluacion_id = e.id and en.membresia_id = p_membresia), false),
         coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'tam_bytes', a.tam_bytes, 'subido_en', a.subido_en) order by a.creado_en)
                     from public.entrega en
                     join public.entrega_archivo a on a.entrega_id = en.id and a.universidad_id = en.universidad_id and a.estado = 'subido'
                    where en.evaluacion_id = e.id and en.membresia_id = p_membresia), '[]'::jsonb)
    from public.matricula m
    join public.evaluacion e on e.curso_id = m.curso_id and e.universidad_id = m.universidad_id
    join public.curso c on c.id = e.curso_id and c.universidad_id = e.universidad_id
   where m.membresia_id = p_membresia and m.universidad_id = p_universidad and m.estado = 'activa'
     and e.tipo = 'taller' and e.estado = 'publicada'
   order by e.cierra_en, e.titulo;
$$;

-- --------------------------------------------------------- publicar notas
create function public.publicar_notas(p_evaluacion uuid, p_publicar boolean) returns int
language plpgsql security definer set search_path = public as $$
declare
  e public.evaluacion;
  r record;
  n_pend int;
  avisados int := 0;
begin
  select * into e from public.evaluacion where id = p_evaluacion;
  if not found or e.universidad_id not in (select public.mis_universidades()) then
    raise exception 'No autorizado';
  end if;
  if e.estado = 'borrador' then raise exception 'Publica primero la evaluación'; end if;

  if not p_publicar then
    perform set_config('app.pub_notas', '1', true);
    update public.evaluacion set notas_publicadas = false where id = e.id;
    perform set_config('app.pub_notas', '', true);
    insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id)
    values (e.universidad_id, 'docente', auth.uid(), 'ocultar_notas', 'evaluacion', e.id);
    return 0;
  end if;

  if e.tipo = 'examen' then
    if now() <= e.cierra_en then raise exception 'Las notas del examen se publican después de su cierre'; end if;
    for r in select id from public.intento_examen where evaluacion_id = e.id and estado = 'en_curso' loop
      perform public.cerrar_intento(r.id);
    end loop;
    select count(*) into n_pend from public.intento_examen i where i.evaluacion_id = e.id and i.estado = 'enviado' and i.pendientes > 0;
    if n_pend > 0 then raise exception 'Hay % intento(s) con ensayos sin calificar', n_pend; end if;

    perform set_config('app.pub_notas', '1', true);
    update public.evaluacion set notas_publicadas = true where id = e.id;
    perform set_config('app.pub_notas', '', true);

    insert into public.notificacion (universidad_id, membresia_id, tipo, titulo, cuerpo, evaluacion_id)
    select e.universidad_id, i.membresia_id, 'notas_publicadas', 'Notas publicadas: ' || left(e.titulo, 150), 'Ya puedes ver tu nota.', e.id
      from (select distinct membresia_id from public.intento_examen where evaluacion_id = e.id and estado = 'enviado') i
     where not exists (select 1 from public.notificacion x where x.evaluacion_id = e.id and x.membresia_id = i.membresia_id and x.tipo = 'notas_publicadas');
    get diagnostics avisados = row_count;
  else
    select count(distinct en.id) into n_pend
      from public.entrega en
     where en.evaluacion_id = e.id and en.nota is null
       and exists (select 1 from public.entrega_archivo a where a.entrega_id = en.id and a.universidad_id = en.universidad_id and a.estado = 'subido');
    if n_pend > 0 then raise exception 'Hay % entrega(s) sin calificar', n_pend; end if;

    perform set_config('app.pub_notas', '1', true);
    update public.evaluacion set notas_publicadas = true where id = e.id;
    perform set_config('app.pub_notas', '', true);

    insert into public.notificacion (universidad_id, membresia_id, tipo, titulo, cuerpo, evaluacion_id)
    select e.universidad_id, en.membresia_id, 'notas_publicadas', 'Notas publicadas: ' || left(e.titulo, 150), 'Ya puedes ver tu nota.', e.id
      from public.entrega en
     where en.evaluacion_id = e.id and en.nota is not null
       and not exists (select 1 from public.notificacion x where x.evaluacion_id = e.id and x.membresia_id = en.membresia_id and x.tipo = 'notas_publicadas');
    get diagnostics avisados = row_count;
  end if;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (e.universidad_id, 'docente', auth.uid(), 'publicar_notas', 'evaluacion', e.id, jsonb_build_object('avisados', avisados));
  return avisados;
end;
$$;

-- Calificar una entrega de taller
create function public.calificar_entrega(p_entrega uuid, p_nota numeric, p_comentario text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  en public.entrega;
  e public.evaluacion;
begin
  select * into en from public.entrega where id = p_entrega;
  if not found or en.universidad_id not in (select public.mis_universidades()) then
    raise exception 'No autorizado';
  end if;
  select * into e from public.evaluacion where id = en.evaluacion_id and universidad_id = en.universidad_id;
  if not exists (select 1 from public.entrega_archivo a where a.entrega_id = en.id and a.universidad_id = en.universidad_id and a.estado = 'subido') then
    raise exception 'Esa entrega no tiene archivos';
  end if;
  if p_nota is null or p_nota < 0 or p_nota > e.nota_maxima then
    raise exception 'La nota debe estar entre 0 y %', e.nota_maxima;
  end if;

  update public.entrega set nota = round(p_nota, 2), comentario = nullif(btrim(p_comentario), ''),
         calificado_por = auth.uid(), calificado_en = now()
   where id = en.id;

  -- Si las notas ya estaban publicadas, se avisa de esta calificación tardía.
  if e.notas_publicadas then
    insert into public.notificacion (universidad_id, membresia_id, tipo, titulo, cuerpo, evaluacion_id)
    select e.universidad_id, en.membresia_id, 'entrega_calificada', 'Tu entrega fue calificada: ' || left(e.titulo, 150), 'Ya puedes ver tu nota.', e.id
     where not exists (select 1 from public.notificacion x where x.evaluacion_id = e.id and x.membresia_id = en.membresia_id and x.tipo in ('notas_publicadas', 'entrega_calificada'));
  end if;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (e.universidad_id, 'docente', auth.uid(), 'calificar_entrega', 'entrega', en.id, jsonb_build_object('nota', round(p_nota, 2)));
end;
$$;

-- Lista de entregas de un taller (todos los matriculados, entreguen o no)
create function public.entregas_taller(p_evaluacion uuid)
returns table (
  membresia_id uuid, nombre text, entrega_id uuid, nota numeric, comentario text,
  actualizada_en timestamptz, archivos jsonb
)
language plpgsql stable security definer set search_path = public as $$
declare
  e public.evaluacion;
begin
  select * into e from public.evaluacion where id = p_evaluacion and tipo = 'taller';
  if not found or e.universidad_id not in (select public.mis_universidades()) then
    raise exception 'No autorizado';
  end if;
  return query
  select me.id, me.nombre, en.id, en.nota, en.comentario, en.actualizada_en,
         coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'tam_bytes', a.tam_bytes, 'subido_en', a.subido_en) order by a.creado_en)
                     from public.entrega_archivo a
                    where a.entrega_id = en.id and a.universidad_id = en.universidad_id and a.estado = 'subido'), '[]'::jsonb)
    from public.matricula m
    join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
    left join public.entrega en on en.membresia_id = me.id and en.evaluacion_id = e.id and en.universidad_id = e.universidad_id
   where m.curso_id = e.curso_id and m.universidad_id = e.universidad_id and m.estado = 'activa'
   order by me.nombre;
end;
$$;

-- Ruta de un archivo, solo si pertenece a la universidad indicada (para descargas del docente)
create function public.ruta_archivo_entrega(p_universidad uuid, p_archivo uuid) returns table (ruta text, nombre text)
language sql stable security definer set search_path = public as $$
  select a.ruta, a.nombre from public.entrega_archivo a
   where a.id = p_archivo and a.universidad_id = p_universidad and a.estado = 'subido';
$$;

-- ------------------------------------------------------- resultados del estudiante
create function public.resultados_estudiante(p_membresia uuid, p_universidad uuid)
returns table (
  evaluacion_id uuid, tipo text, titulo text, curso_codigo text, nota numeric, nota_maxima numeric,
  presentado boolean, comentario text, mostrar_detalle boolean
)
language sql stable security definer set search_path = public as $$
  select e.id, e.tipo, e.titulo, c.codigo,
         case when e.tipo = 'examen'
              then (select max(i.nota) from public.intento_examen i where i.evaluacion_id = e.id and i.membresia_id = p_membresia and i.estado = 'enviado')
              else (select en.nota from public.entrega en where en.evaluacion_id = e.id and en.membresia_id = p_membresia) end,
         e.nota_maxima,
         case when e.tipo = 'examen'
              then exists (select 1 from public.intento_examen i where i.evaluacion_id = e.id and i.membresia_id = p_membresia and i.estado = 'enviado')
              else exists (select 1 from public.entrega en where en.evaluacion_id = e.id and en.membresia_id = p_membresia) end,
         case when e.tipo = 'taller' then (select en.comentario from public.entrega en where en.evaluacion_id = e.id and en.membresia_id = p_membresia) end,
         (e.tipo = 'examen' and e.mostrar_detalle)
    from public.matricula m
    join public.evaluacion e on e.curso_id = m.curso_id and e.universidad_id = m.universidad_id
    join public.curso c on c.id = e.curso_id and c.universidad_id = e.universidad_id
   where m.membresia_id = p_membresia and m.universidad_id = p_universidad and m.estado = 'activa'
     and e.notas_publicadas
   order by e.cierra_en desc, e.titulo;
$$;

-- Detalle del mejor intento (solo si el docente lo permitió). No revela la respuesta correcta.
create function public.detalle_resultado(p_membresia uuid, p_universidad uuid, p_evaluacion uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e public.evaluacion;
  i public.intento_examen;
begin
  select e2.* into e from public.evaluacion e2
    join public.matricula m on m.curso_id = e2.curso_id and m.universidad_id = e2.universidad_id
   where e2.id = p_evaluacion and e2.universidad_id = p_universidad and e2.tipo = 'examen'
     and e2.notas_publicadas and e2.mostrar_detalle and m.membresia_id = p_membresia and m.estado = 'activa';
  if not found then raise exception 'no_disponible'; end if;

  select * into i from public.intento_examen
   where evaluacion_id = e.id and membresia_id = p_membresia and universidad_id = p_universidad and estado = 'enviado'
   order by nota desc nulls last, numero limit 1;
  if not found then raise exception 'no_disponible'; end if;

  return jsonb_build_object(
    'titulo', e.titulo, 'nota', i.nota, 'nota_maxima', e.nota_maxima,
    'preguntas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'enunciado', ep.enunciado, 'tipo', ep.tipo, 'puntaje_max', ep.puntaje, 'puntaje', r.puntaje,
               'respuesta', case when ep.tipo in ('opcion_multiple', 'verdadero_falso')
                                 then (select o ->> 'texto' from jsonb_array_elements(ep.opciones) o where o ->> 'id' = r.valor ->> 'opcion')
                                 else r.valor ->> 'texto' end,
               'comentario', r.comentario) order by ep.orden, ep.id)
        from public.evaluacion_pregunta ep
        left join public.respuesta r on r.evaluacion_pregunta_id = ep.id and r.universidad_id = ep.universidad_id and r.intento_id = i.id
       where ep.evaluacion_id = e.id), '[]'::jsonb));
end;
$$;

-- ----------------------------------------------------------------- avisos (estudiante)
create function public.listar_avisos(p_membresia uuid, p_universidad uuid)
returns table (id uuid, tipo text, titulo text, cuerpo text, evaluacion_id uuid, creada_en timestamptz, leida boolean)
language sql stable security definer set search_path = public as $$
  select n.id, n.tipo, n.titulo, n.cuerpo, n.evaluacion_id, n.creada_en, n.leida_en is not null
    from public.notificacion n
   where n.membresia_id = p_membresia and n.universidad_id = p_universidad
   order by n.creada_en desc
   limit 30;
$$;

create function public.marcar_avisos_leidos(p_membresia uuid, p_universidad uuid) returns void
language sql security definer set search_path = public as $$
  update public.notificacion set leida_en = now()
   where membresia_id = p_membresia and universidad_id = p_universidad and leida_en is null;
$$;

-- -------------------------------------------------------------------- reportes
-- Con cédula cifrada: solo el servidor la descifra, para el docente de esa universidad.
create function public.reporte_evaluacion(p_universidad uuid, p_evaluacion uuid)
returns table (
  membresia_id uuid, nombre text, cedula_cifrada text, estado text, intentos int, nota numeric, nota_maxima numeric, ultima_actividad timestamptz
)
language plpgsql stable security definer set search_path = public as $$
declare
  e public.evaluacion;
begin
  select * into e from public.evaluacion where id = p_evaluacion and universidad_id = p_universidad;
  if not found then raise exception 'no_disponible'; end if;

  if e.tipo = 'examen' then
    return query
    select me.id, me.nombre, es.cedula_cifrada,
           case when coalesce(x.en_curso, 0) > 0 then 'en_curso'
                when coalesce(x.enviados, 0) = 0 then 'no_presento'
                when coalesce(x.con_pendientes, 0) > 0 then 'por_calificar'
                else 'calificado' end,
           coalesce(x.total, 0)::int,
           case when coalesce(x.con_pendientes, 0) = 0 then x.mejor end,
           e.nota_maxima, x.ultima
      from public.matricula m
      join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
      join public.estudiante es on es.id = me.estudiante_id
      left join lateral (
        select count(*) as total,
               count(*) filter (where i.estado = 'en_curso') as en_curso,
               count(*) filter (where i.estado = 'enviado') as enviados,
               count(*) filter (where i.estado = 'enviado' and i.pendientes > 0) as con_pendientes,
               max(i.nota) filter (where i.estado = 'enviado') as mejor,
               max(coalesce(i.enviado_en, i.iniciado_en)) as ultima
          from public.intento_examen i
         where i.evaluacion_id = e.id and i.membresia_id = me.id and i.universidad_id = e.universidad_id) x on true
     where m.curso_id = e.curso_id and m.universidad_id = e.universidad_id and m.estado = 'activa'
     order by me.nombre;
  else
    return query
    select me.id, me.nombre, es.cedula_cifrada,
           case when coalesce(x.archivos, 0) = 0 then 'no_entrego'
                when x.nota is null then 'por_calificar'
                else 'calificado' end,
           case when coalesce(x.archivos, 0) > 0 then 1 else 0 end,
           x.nota, e.nota_maxima, x.actualizada
      from public.matricula m
      join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
      join public.estudiante es on es.id = me.estudiante_id
      left join lateral (
        select en.nota, en.actualizada_en as actualizada,
               (select count(*) from public.entrega_archivo a where a.entrega_id = en.id and a.universidad_id = en.universidad_id and a.estado = 'subido') as archivos
          from public.entrega en
         where en.evaluacion_id = e.id and en.membresia_id = me.id and en.universidad_id = e.universidad_id) x on true
     where m.curso_id = e.curso_id and m.universidad_id = e.universidad_id and m.estado = 'activa'
     order by me.nombre;
  end if;
end;
$$;

-- Estadísticas por pregunta de un examen (docente)
create function public.estadisticas_evaluacion(p_evaluacion uuid)
returns table (
  orden int, enunciado text, tipo text, puntaje numeric, respondieron int, correctas int, promedio numeric, pct_correcto numeric
)
language plpgsql stable security definer set search_path = public as $$
declare
  e public.evaluacion;
begin
  select ev.* into e from public.evaluacion ev where ev.id = p_evaluacion and ev.tipo = 'examen';
  if not found or e.universidad_id not in (select public.mis_universidades()) then
    raise exception 'No autorizado';
  end if;
  return query
  select ep.orden, left(ep.enunciado, 160), ep.tipo, ep.puntaje,
         count(r.id) filter (where btrim(coalesce(r.valor ->> 'opcion', r.valor ->> 'texto', '')) <> '')::int,
         count(r.id) filter (where r.es_correcta)::int,
         round(avg(r.puntaje), 2),
         case when ep.tipo = 'ensayo' then null
              else round(100.0 * count(r.id) filter (where r.es_correcta)
                         / nullif(count(r.id) filter (where btrim(coalesce(r.valor ->> 'opcion', r.valor ->> 'texto', '')) <> ''), 0), 1) end
    from public.evaluacion_pregunta ep
    left join public.respuesta r on r.evaluacion_pregunta_id = ep.id and r.universidad_id = ep.universidad_id
         and exists (select 1 from public.intento_examen i where i.id = r.intento_id and i.universidad_id = r.universidad_id and i.estado = 'enviado')
   where ep.evaluacion_id = e.id
   group by ep.id, ep.orden, ep.enunciado, ep.tipo, ep.puntaje
   order by ep.orden, ep.id;
end;
$$;

-- ----------------------------------------------------------- permisos y RLS
alter table public.notificacion      enable row level security;
alter table public.entrega           enable row level security;
alter table public.entrega_archivo   enable row level security;

grant select on public.entrega, public.entrega_archivo to authenticated;
create policy entrega_docente         on public.entrega         for select to authenticated using (universidad_id in (select public.mis_universidades()));
create policy entrega_archivo_docente on public.entrega_archivo for select to authenticated using (universidad_id in (select public.mis_universidades()));
-- notificacion: sin políticas ni permisos para authenticated (solo el servidor)

do $$
declare
  f text;
begin
  foreach f in array array[
    'evaluacion_reglas()', 'evaluacion_pregunta_no_taller()', 'evaluacion_guardia_notas()', 'notificar_evaluacion_nueva()',
    'extension_permitida(text)', 'preparar_archivo_entrega(uuid, uuid, uuid, text, bigint)',
    'confirmar_archivo_entrega(uuid, uuid, uuid, bigint)', 'quitar_archivo_entrega(uuid, uuid, uuid, boolean)',
    'listar_talleres_estudiante(uuid, uuid)', 'publicar_notas(uuid, boolean)', 'calificar_entrega(uuid, numeric, text)',
    'entregas_taller(uuid)', 'ruta_archivo_entrega(uuid, uuid)', 'resultados_estudiante(uuid, uuid)',
    'detalle_resultado(uuid, uuid, uuid)', 'listar_avisos(uuid, uuid)', 'marcar_avisos_leidos(uuid, uuid)',
    'reporte_evaluacion(uuid, uuid)', 'estadisticas_evaluacion(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- Solo el docente (con 2FA, validado dentro de cada función) puede llamar estas
grant execute on function public.publicar_notas(uuid, boolean), public.calificar_entrega(uuid, numeric, text),
  public.entregas_taller(uuid), public.estadisticas_evaluacion(uuid) to authenticated;
-- Los disparadores los ejecuta la base; no necesitan permiso directo
grant execute on function public.extension_permitida(text), public.evaluacion_guardia_notas() to authenticated;

grant all on public.notificacion, public.entrega, public.entrega_archivo to service_role;
