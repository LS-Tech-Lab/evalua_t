-- 0024 · Rúbricas para talleres.
--  · Cada taller puede tener una rúbrica: criterios (con puntos máximos) y, por criterio, niveles con descripción.
--  · El docente califica por criterio; la nota del taller se calcula sola:
--      nota = suma de puntos / suma de máximos × nota_maxima del taller (2 decimales).
--  · La nota sigue viviendo en entrega.nota: reportes, avisos y vista del estudiante no cambian.
--  · Cuando ya se calificó con la rúbrica, no se puede cambiar su estructura (los puntajes perderían sentido).
--  · Calificar con nota directa (calificar_entrega) o anular la calificación quita el desglose;
--    lo anterior queda en la auditoría.
-- Las funciones nuevas se conceden abajo; calificar_entrega y anular_calificacion se redefinen (CREATE OR REPLACE).

create table public.rubrica_criterio (
  id              uuid primary key default gen_random_uuid(),
  universidad_id  uuid not null,
  evaluacion_id   uuid not null,
  orden           int  not null check (orden between 1 and 12),
  nombre          text not null check (length(btrim(nombre)) between 1 and 120),
  descripcion     text check (descripcion is null or length(descripcion) <= 500),
  puntos_max      numeric(6,2) not null check (puntos_max > 0 and puntos_max <= 1000),
  unique (id, universidad_id),
  unique (evaluacion_id, orden),
  foreign key (evaluacion_id, universidad_id) references public.evaluacion (id, universidad_id) on delete cascade
);
create index on public.rubrica_criterio (universidad_id, evaluacion_id);

create table public.rubrica_nivel (
  id              uuid primary key default gen_random_uuid(),
  universidad_id  uuid not null,
  criterio_id     uuid not null,
  orden           int  not null check (orden between 1 and 6),
  nombre          text not null check (length(btrim(nombre)) between 1 and 80),
  descripcion     text check (descripcion is null or length(descripcion) <= 400),
  puntos          numeric(6,2) not null check (puntos >= 0),
  unique (id, universidad_id),
  unique (criterio_id, orden),
  foreign key (criterio_id, universidad_id) references public.rubrica_criterio (id, universidad_id) on delete cascade
);
create index on public.rubrica_nivel (universidad_id, criterio_id);

create table public.entrega_criterio (
  entrega_id      uuid not null,
  criterio_id     uuid not null,
  universidad_id  uuid not null,
  puntos          numeric(6,2) not null check (puntos >= 0),
  nivel_id        uuid,
  comentario      text check (comentario is null or length(comentario) <= 500),
  primary key (entrega_id, criterio_id),
  foreign key (entrega_id, universidad_id)  references public.entrega (id, universidad_id) on delete cascade,
  foreign key (criterio_id, universidad_id) references public.rubrica_criterio (id, universidad_id),
  foreign key (nivel_id, universidad_id)    references public.rubrica_nivel (id, universidad_id)
);
create index on public.entrega_criterio (universidad_id, criterio_id);

-- RLS: solo lectura para el docente (con 2FA) de la universidad; todo cambio pasa por funciones.
alter table public.rubrica_criterio enable row level security;
alter table public.rubrica_nivel    enable row level security;
alter table public.entrega_criterio enable row level security;
grant select on public.rubrica_criterio, public.rubrica_nivel, public.entrega_criterio to authenticated;
grant all on public.rubrica_criterio, public.rubrica_nivel, public.entrega_criterio to service_role;
create policy rubrica_criterio_docente on public.rubrica_criterio for select to authenticated
  using (universidad_id in (select public.mis_universidades()));
create policy rubrica_nivel_docente on public.rubrica_nivel for select to authenticated
  using (universidad_id in (select public.mis_universidades()));
create policy entrega_criterio_docente on public.entrega_criterio for select to authenticated
  using (universidad_id in (select public.mis_universidades()));

-- ------------------------------------------------------------ estructura como jsonb
create function public.rubrica_json(p_universidad uuid, p_evaluacion uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'orden', c.orden, 'nombre', c.nombre, 'descripcion', c.descripcion, 'puntos_max', c.puntos_max,
           'niveles', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'nombre', n.nombre, 'descripcion', n.descripcion, 'puntos', n.puntos) order by n.orden)
                                  from public.rubrica_nivel n where n.criterio_id = c.id and n.universidad_id = c.universidad_id), '[]'::jsonb)
         ) order by c.orden), '[]'::jsonb)
    from public.rubrica_criterio c
   where c.evaluacion_id = p_evaluacion and c.universidad_id = p_universidad;
$$;

-- ------------------------------------------------------------ guardar la rúbrica
-- p_criterios: [{nombre, descripcion?, puntos_max, niveles?: [{nombre, descripcion?, puntos}]}]. [] la quita.
create function public.guardar_rubrica(p_evaluacion uuid, p_criterios jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  e public.evaluacion;
  c jsonb;
  n jsonb;
  i int := 0;
  j int;
  nuevo uuid;
  pmax numeric;
  anterior jsonb;
begin
  select * into e from public.evaluacion where id = p_evaluacion and tipo = 'taller' and borrada_en is null for update;
  if not found or e.universidad_id not in (select public.mis_universidades()) then
    raise exception 'No autorizado';
  end if;
  if p_criterios is null or jsonb_typeof(p_criterios) <> 'array' then raise exception 'La rúbrica debe ser una lista de criterios'; end if;
  if jsonb_array_length(p_criterios) > 12 then raise exception 'Una rúbrica puede tener hasta 12 criterios'; end if;
  if exists (select 1 from public.entrega_criterio x where x.universidad_id = e.universidad_id
               and x.criterio_id in (select id from public.rubrica_criterio where evaluacion_id = e.id)) then
    raise exception 'rubrica_en_uso: ya se calificó con esta rúbrica y no se puede cambiar';
  end if;

  -- Validar todo antes de tocar nada.
  for c in select * from jsonb_array_elements(p_criterios) loop
    if jsonb_typeof(c) <> 'object' or jsonb_typeof(c -> 'nombre') is distinct from 'string'
       or length(btrim(c ->> 'nombre')) not between 1 and 120 then
      raise exception 'Cada criterio necesita un nombre de 1 a 120 caracteres';
    end if;
    if c ? 'descripcion' and jsonb_typeof(c -> 'descripcion') not in ('string', 'null') then raise exception 'Descripción de criterio inválida'; end if;
    if length(coalesce(c ->> 'descripcion', '')) > 500 then raise exception 'La descripción de un criterio admite hasta 500 caracteres'; end if;
    if jsonb_typeof(c -> 'puntos_max') is distinct from 'number' then raise exception 'Cada criterio necesita sus puntos máximos'; end if;
    pmax := (c ->> 'puntos_max')::numeric;
    if pmax <= 0 or pmax > 1000 then raise exception 'Los puntos de un criterio deben ser mayores que 0 y no pasar de 1000'; end if;
    if c ? 'niveles' and jsonb_typeof(c -> 'niveles') <> 'array' then raise exception 'Los niveles deben ser una lista'; end if;
    if jsonb_array_length(coalesce(c -> 'niveles', '[]'::jsonb)) > 6 then raise exception 'Un criterio admite hasta 6 niveles'; end if;
    for n in select * from jsonb_array_elements(coalesce(c -> 'niveles', '[]'::jsonb)) loop
      if jsonb_typeof(n) <> 'object' or jsonb_typeof(n -> 'nombre') is distinct from 'string'
         or length(btrim(n ->> 'nombre')) not between 1 and 80 then
        raise exception 'Cada nivel necesita un nombre de 1 a 80 caracteres';
      end if;
      if length(coalesce(n ->> 'descripcion', '')) > 400 then raise exception 'La descripción de un nivel admite hasta 400 caracteres'; end if;
      if jsonb_typeof(n -> 'puntos') is distinct from 'number' or (n ->> 'puntos')::numeric < 0 or (n ->> 'puntos')::numeric > pmax then
        raise exception 'Los puntos de un nivel deben estar entre 0 y los puntos del criterio';
      end if;
    end loop;
  end loop;

  anterior := public.rubrica_json(e.universidad_id, e.id);
  delete from public.rubrica_criterio where evaluacion_id = e.id and universidad_id = e.universidad_id;

  for c in select * from jsonb_array_elements(p_criterios) loop
    i := i + 1;
    insert into public.rubrica_criterio (universidad_id, evaluacion_id, orden, nombre, descripcion, puntos_max)
    values (e.universidad_id, e.id, i, btrim(c ->> 'nombre'), nullif(btrim(coalesce(c ->> 'descripcion', '')), ''), round((c ->> 'puntos_max')::numeric, 2))
    returning id into nuevo;
    j := 0;
    for n in select * from jsonb_array_elements(coalesce(c -> 'niveles', '[]'::jsonb)) loop
      j := j + 1;
      insert into public.rubrica_nivel (universidad_id, criterio_id, orden, nombre, descripcion, puntos)
      values (e.universidad_id, nuevo, j, btrim(n ->> 'nombre'), nullif(btrim(coalesce(n ->> 'descripcion', '')), ''), round((n ->> 'puntos')::numeric, 2));
    end loop;
  end loop;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (e.universidad_id, 'docente', auth.uid(), 'guardar_rubrica', 'evaluacion', e.id,
          jsonb_build_object('criterios', i, 'anterior', anterior));
end;
$$;

-- ------------------------------------------------------------ lo que ve el docente
-- {criterios, usada, puntajes: [{entrega_id, criterio_id, puntos, nivel_id, comentario}]}
create function public.rubrica_docente(p_evaluacion uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e public.evaluacion;
begin
  select * into e from public.evaluacion where id = p_evaluacion and tipo = 'taller';
  if not found or e.universidad_id not in (select public.mis_universidades()) then
    raise exception 'No autorizado';
  end if;
  return jsonb_build_object(
    'criterios', public.rubrica_json(e.universidad_id, e.id),
    'usada', exists (select 1 from public.entrega_criterio x join public.rubrica_criterio c on c.id = x.criterio_id and c.universidad_id = x.universidad_id
                      where c.evaluacion_id = e.id and c.universidad_id = e.universidad_id),
    'puntajes', coalesce((select jsonb_agg(jsonb_build_object('entrega_id', x.entrega_id, 'criterio_id', x.criterio_id, 'puntos', x.puntos,
                                                              'nivel_id', x.nivel_id, 'comentario', x.comentario))
                            from public.entrega_criterio x join public.rubrica_criterio c on c.id = x.criterio_id and c.universidad_id = x.universidad_id
                           where c.evaluacion_id = e.id and c.universidad_id = e.universidad_id), '[]'::jsonb));
end;
$$;

-- ------------------------------------------------------------ calificar con la rúbrica
-- p_puntajes: [{criterio_id, puntos, nivel_id?, comentario?}] — uno por cada criterio. Devuelve la nota.
create function public.calificar_entrega_rubrica(p_entrega uuid, p_puntajes jsonb, p_comentario text default null) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  en public.entrega;
  e public.evaluacion;
  p jsonb;
  cr public.rubrica_criterio;
  total_max numeric;
  suma numeric := 0;
  nota_calc numeric;
  vistos uuid[] := '{}';
  cid uuid;
  nid uuid;
  pts numeric;
  anterior jsonb;
begin
  select * into en from public.entrega where id = p_entrega for update;
  if not found or en.universidad_id not in (select public.mis_universidades()) then
    raise exception 'No autorizado';
  end if;
  select * into e from public.evaluacion where id = en.evaluacion_id and universidad_id = en.universidad_id;
  select sum(puntos_max) into total_max from public.rubrica_criterio where evaluacion_id = e.id and universidad_id = e.universidad_id;
  if total_max is null then raise exception 'sin_rubrica: este taller no tiene rúbrica'; end if;
  if p_puntajes is null or jsonb_typeof(p_puntajes) <> 'array' then raise exception 'Faltan los puntajes'; end if;

  for p in select * from jsonb_array_elements(p_puntajes) loop
    if jsonb_typeof(p) <> 'object' or jsonb_typeof(p -> 'criterio_id') is distinct from 'string'
       or (p ->> 'criterio_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Puntaje inválido';
    end if;
    cid := (p ->> 'criterio_id')::uuid;
    select * into cr from public.rubrica_criterio where id = cid and evaluacion_id = e.id and universidad_id = e.universidad_id;
    if not found then raise exception 'Ese criterio no pertenece a este taller'; end if;
    if cid = any (vistos) then raise exception 'Un criterio está repetido'; end if;
    vistos := vistos || cid;
    if jsonb_typeof(p -> 'puntos') is distinct from 'number' then raise exception 'Falta el puntaje de "%"', cr.nombre; end if;
    pts := (p ->> 'puntos')::numeric;
    if pts < 0 or pts > cr.puntos_max then raise exception 'El puntaje de "%" debe estar entre 0 y %', cr.nombre, cr.puntos_max; end if;
    if length(coalesce(p ->> 'comentario', '')) > 500 then raise exception 'El comentario de un criterio admite hasta 500 caracteres'; end if;
    if p ? 'nivel_id' and jsonb_typeof(p -> 'nivel_id') = 'string' then
      nid := (p ->> 'nivel_id')::uuid;
      if not exists (select 1 from public.rubrica_nivel where id = nid and criterio_id = cid and universidad_id = e.universidad_id) then
        raise exception 'Ese nivel no pertenece al criterio';
      end if;
    end if;
    suma := suma + round(pts, 2);
  end loop;
  if (select count(*) from public.rubrica_criterio where evaluacion_id = e.id and universidad_id = e.universidad_id) <> coalesce(array_length(vistos, 1), 0) then
    raise exception 'Hay que calificar todos los criterios';
  end if;

  nota_calc := round(suma / total_max * e.nota_maxima, 2);
  anterior := coalesce((select jsonb_agg(jsonb_build_object('criterio_id', criterio_id, 'puntos', puntos)) from public.entrega_criterio where entrega_id = en.id), '[]'::jsonb);

  -- La nota, el aviso y la auditoría de la nota los maneja calificar_entrega (que además borra el desglose anterior).
  perform public.calificar_entrega(en.id, nota_calc, p_comentario);

  for p in select * from jsonb_array_elements(p_puntajes) loop
    nid := case when p ? 'nivel_id' and jsonb_typeof(p -> 'nivel_id') = 'string' then (p ->> 'nivel_id')::uuid end;
    insert into public.entrega_criterio (entrega_id, criterio_id, universidad_id, puntos, nivel_id, comentario)
    values (en.id, (p ->> 'criterio_id')::uuid, en.universidad_id, round((p ->> 'puntos')::numeric, 2), nid,
            nullif(btrim(coalesce(p ->> 'comentario', '')), ''));
  end loop;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (e.universidad_id, 'docente', auth.uid(), 'calificar_rubrica', 'entrega', en.id,
          jsonb_build_object('puntajes', p_puntajes, 'suma', suma, 'total_max', total_max, 'nota', nota_calc, 'desglose_anterior', anterior));
  return nota_calc;
end;
$$;

-- ------------------------------------------------------------ lo que ve el estudiante
-- null si el taller no tiene rúbrica. Los puntajes solo aparecen con las notas publicadas.
create function public.rubrica_estudiante(p_membresia uuid, p_universidad uuid, p_evaluacion uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e public.evaluacion;
  en public.entrega;
  crit jsonb;
  ver boolean;
begin
  select e2.* into e from public.evaluacion e2
   where e2.id = p_evaluacion and e2.universidad_id = p_universidad and e2.tipo = 'taller' and e2.estado = 'publicada' and e2.borrada_en is null
     and exists (select 1 from public.matricula m where m.membresia_id = p_membresia and m.curso_id = e2.curso_id
                  and m.universidad_id = p_universidad and m.estado = 'activa');
  if not found then raise exception 'no_disponible'; end if;
  crit := public.rubrica_json(p_universidad, e.id);
  if jsonb_array_length(crit) = 0 then return null; end if;
  select * into en from public.entrega where evaluacion_id = e.id and membresia_id = p_membresia and universidad_id = p_universidad;
  ver := e.notas_publicadas and en.id is not null and en.nota is not null;
  return jsonb_build_object(
    'criterios', crit,
    'nota', case when ver then en.nota end,
    'nota_maxima', e.nota_maxima,
    'puntajes', case when ver then coalesce((select jsonb_agg(jsonb_build_object('criterio_id', x.criterio_id, 'puntos', x.puntos, 'nivel_id', x.nivel_id, 'comentario', x.comentario))
                                               from public.entrega_criterio x where x.entrega_id = en.id and x.universidad_id = p_universidad), '[]'::jsonb) end);
end;
$$;

-- ------------------------------------------- redefinidas: limpian el desglose
create or replace function public.calificar_entrega(p_entrega uuid, p_nota numeric, p_comentario text default null) returns void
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

  -- Un cambio de nota directo deja sin efecto el desglose por criterio (queda en la auditoría de calificar_rubrica).
  delete from public.entrega_criterio where entrega_id = en.id and universidad_id = en.universidad_id;

  update public.entrega set nota = round(p_nota, 2), comentario = nullif(btrim(p_comentario), ''),
         calificado_por = auth.uid(), calificado_en = now()
   where id = en.id;

  -- Si las notas ya estaban publicadas, se avisa de esta calificación tardía.
  -- Tras una anulación (aviso 'entrega_reabierta') se vuelve a avisar.
  if e.notas_publicadas then
    insert into public.notificacion (universidad_id, membresia_id, tipo, titulo, cuerpo, evaluacion_id)
    select e.universidad_id, en.membresia_id, 'entrega_calificada', 'Tu entrega fue calificada: ' || left(e.titulo, 150), 'Ya puedes ver tu nota.', e.id
     where not exists (
       select 1 from public.notificacion x
        where x.evaluacion_id = e.id and x.membresia_id = en.membresia_id and x.tipo in ('notas_publicadas', 'entrega_calificada')
          and x.creada_en > coalesce((select max(r.creada_en) from public.notificacion r
                                       where r.evaluacion_id = e.id and r.membresia_id = en.membresia_id and r.tipo = 'entrega_reabierta'),
                                     '-infinity'::timestamptz));
  end if;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (e.universidad_id, 'docente', auth.uid(), 'calificar_entrega', 'entrega', en.id, jsonb_build_object('nota', round(p_nota, 2)));
end;
$$;

create or replace function public.anular_calificacion(p_entrega uuid, p_reabrir_hasta timestamptz default null, p_motivo text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  en public.entrega;
  e public.evaluacion;
  motivo text := nullif(left(btrim(coalesce(p_motivo, '')), 500), '');
  cuerpo_aviso text;
begin
  select * into en from public.entrega where id = p_entrega for update;
  if not found or en.universidad_id not in (select public.mis_universidades()) then
    raise exception 'No autorizado';
  end if;
  select * into e from public.evaluacion where id = en.evaluacion_id and universidad_id = en.universidad_id;
  if e.tipo <> 'taller' then raise exception 'Solo se anulan calificaciones de talleres'; end if;
  if en.nota is null then raise exception 'Esa entrega no está calificada'; end if;
  if p_reabrir_hasta is not null then
    if e.estado <> 'publicada' then raise exception 'El taller no está publicado: no se puede reabrir la entrega'; end if;
    if p_reabrir_hasta <= now() then raise exception 'La nueva fecha límite debe ser futura'; end if;
  end if;

  -- Lo anterior queda guardado en la auditoría antes de quitarlo.
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (e.universidad_id, 'docente', auth.uid(), 'anular_calificacion', 'entrega', en.id,
          jsonb_build_object('evaluacion_id', e.id, 'membresia_id', en.membresia_id,
                             'nota_anterior', en.nota, 'comentario_anterior', en.comentario,
                             'calificado_en_anterior', en.calificado_en, 'motivo', motivo,
                             'desglose_anterior', coalesce((select jsonb_agg(jsonb_build_object('criterio_id', x.criterio_id, 'puntos', x.puntos, 'comentario', x.comentario))
                                                              from public.entrega_criterio x where x.entrega_id = en.id and x.universidad_id = en.universidad_id), '[]'::jsonb),
                             'reabierta_hasta', p_reabrir_hasta));

  delete from public.entrega_criterio where entrega_id = en.id and universidad_id = en.universidad_id;

  update public.entrega
     set nota = null, comentario = null, calificado_por = null, calificado_en = null,
         reabierta_hasta = coalesce(p_reabrir_hasta, reabierta_hasta), actualizada_en = now()
   where id = en.id;

  -- Aviso: solo si el estudiante pudo haber visto la nota o si se le reabre la entrega.
  if e.notas_publicadas or p_reabrir_hasta is not null then
    cuerpo_aviso := case
      when p_reabrir_hasta is not null then
        'Puedes volver a enviar tu trabajo hasta el ' || to_char(p_reabrir_hasta at time zone 'America/Caracas', 'DD/MM/YYYY HH12:MI AM') || '.'
      else 'Tu entrega será revisada de nuevo.' end;
    insert into public.notificacion (universidad_id, membresia_id, tipo, titulo, cuerpo, evaluacion_id)
    values (e.universidad_id, en.membresia_id, 'entrega_reabierta',
            'Se retiró tu calificación: ' || left(e.titulo, 150), cuerpo_aviso, e.id);
  end if;
end;
$$;

-- ------------------------------------------------------------ permisos
do $$
declare
  f text;
begin
  foreach f in array array['rubrica_json(uuid, uuid)', 'guardar_rubrica(uuid, jsonb)', 'rubrica_docente(uuid)',
                           'calificar_entrega_rubrica(uuid, jsonb, text)', 'rubrica_estudiante(uuid, uuid, uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
-- Solo el docente (con 2FA, validado dentro de cada función) llama a estas tres
grant execute on function public.guardar_rubrica(uuid, jsonb), public.rubrica_docente(uuid),
                          public.calificar_entrega_rubrica(uuid, jsonb, text) to authenticated;
