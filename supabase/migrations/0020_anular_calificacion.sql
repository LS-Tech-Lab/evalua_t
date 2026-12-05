-- 0020: el docente puede anular la calificación de una entrega de taller y, si quiere,
-- dar otra oportunidad de enviar el trabajo (aunque el taller ya haya cerrado).
--  * entrega.reabierta_hasta: plazo propio de ese estudiante (no cambia el cierre del taller).
--  * anular_calificacion(): quita nota y comentario, guarda lo anterior en la auditoría
--    (nada se pierde), avisa al estudiante y, opcionalmente, reabre su entrega.
--  * preparar / confirmar / quitar archivo: respetan el plazo propio del estudiante.
--  * listar_talleres_estudiante: muestra el cierre efectivo (el del taller o el reabierto).
--  * entregas_taller: devuelve también reabierta_hasta.
--  * calificar_entrega: vuelve a avisar al estudiante cuando recalifican tras una anulación.
-- CREATE OR REPLACE conserva los permisos; las funciones nuevas o recreadas se conceden abajo.

alter table public.entrega add column reabierta_hasta timestamptz;

alter table public.notificacion drop constraint notificacion_tipo_check;
alter table public.notificacion add constraint notificacion_tipo_check
  check (tipo in ('evaluacion_nueva', 'notas_publicadas', 'entrega_calificada', 'entrega_reabierta'));

-- ------------------------------------------------------------------ anular
create function public.anular_calificacion(p_entrega uuid, p_reabrir_hasta timestamptz default null, p_motivo text default null)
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
                             'reabierta_hasta', p_reabrir_hasta));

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

-- ------------------------------------------- plazo propio del estudiante
-- Subir un archivo: la ventana usa el cierre del taller o el reabierto, el que sea más tardío.
create or replace function public.preparar_archivo_entrega(p_membresia uuid, p_universidad uuid, p_evaluacion uuid, p_nombre text, p_tam bigint)
returns table (archivo_id uuid, ruta text)
language plpgsql security definer set search_path = public as $$
declare
  e public.evaluacion;
  ent public.entrega;
  ext text;
  usados int;
  nuevo uuid := gen_random_uuid();
  nombre_limpio text;
  reab timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('entrega' || p_membresia::text || p_evaluacion::text));

  select * into e from public.evaluacion
   where id = p_evaluacion and universidad_id = p_universidad and estado = 'publicada' and tipo = 'taller';
  if not found or not exists (
       select 1 from public.matricula
        where membresia_id = p_membresia and curso_id = e.curso_id and universidad_id = p_universidad and estado = 'activa') then
    raise exception 'no_disponible';
  end if;
  select en.reabierta_hasta into reab from public.entrega en
   where en.evaluacion_id = p_evaluacion and en.membresia_id = p_membresia and en.universidad_id = p_universidad;
  if now() < e.abre_en or now() > greatest(e.cierra_en, coalesce(reab, e.cierra_en)) then raise exception 'fuera_de_ventana'; end if;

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

create or replace function public.confirmar_archivo_entrega(p_membresia uuid, p_universidad uuid, p_archivo uuid, p_tam_real bigint)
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
  if now() > greatest(e.cierra_en, coalesce(ent.reabierta_hasta, e.cierra_en)) + interval '2 minutes' then raise exception 'fuera_de_ventana'; end if;
  if p_tam_real is null or p_tam_real <= 0 or p_tam_real > e.tam_max_mb::bigint * 1024 * 1024 then raise exception 'archivo_grande'; end if;

  update public.entrega_archivo set estado = 'subido', subido_en = now(), tam_bytes = p_tam_real where id = a.id;
  update public.entrega set actualizada_en = now() where id = ent.id;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'estudiante', p_membresia, 'entregar_archivo', 'entrega', ent.id,
          jsonb_build_object('evaluacion_id', e.id, 'archivo', a.nombre));
end;
$$;

create or replace function public.quitar_archivo_entrega(p_membresia uuid, p_universidad uuid, p_archivo uuid, p_forzar boolean default false)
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
    if now() > greatest(e.cierra_en, coalesce(ent.reabierta_hasta, e.cierra_en)) then raise exception 'fuera_de_ventana'; end if;
  end if;
  delete from public.entrega_archivo where id = a.id;
  update public.entrega set actualizada_en = now() where id = ent.id;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'estudiante', p_membresia, 'quitar_archivo_entrega', 'entrega', ent.id,
          jsonb_build_object('evaluacion_id', e.id, 'archivo', a.nombre));
  return a.ruta;
end;
$$;

-- Talleres del estudiante: cierra_en y ventana ya consideran el plazo propio.
create or replace function public.listar_talleres_estudiante(p_membresia uuid, p_universidad uuid)
returns table (
  evaluacion_id uuid, curso_codigo text, curso_nombre text, titulo text, instrucciones text,
  abre_en timestamptz, cierra_en timestamptz, max_archivos int, tam_max_mb int,
  ventana text, ahora timestamptz, calificada boolean, archivos jsonb
)
language sql stable security definer set search_path = public as $$
  select e.id, c.codigo, c.nombre, e.titulo, e.instrucciones, e.abre_en, x.cierre, e.max_archivos, e.tam_max_mb,
         case when now() < e.abre_en then 'proxima' when now() > x.cierre then 'cerrada' else 'abierta' end,
         now(),
         coalesce(x.nota is not null, false),
         coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'tam_bytes', a.tam_bytes, 'subido_en', a.subido_en) order by a.creado_en)
                     from public.entrega en
                     join public.entrega_archivo a on a.entrega_id = en.id and a.universidad_id = en.universidad_id and a.estado = 'subido'
                    where en.evaluacion_id = e.id and en.membresia_id = p_membresia), '[]'::jsonb)
    from public.matricula m
    join public.evaluacion e on e.curso_id = m.curso_id and e.universidad_id = m.universidad_id
    join public.curso c on c.id = e.curso_id and c.universidad_id = e.universidad_id
    left join public.entrega en2 on en2.evaluacion_id = e.id and en2.membresia_id = p_membresia and en2.universidad_id = e.universidad_id
    cross join lateral (select en2.nota as nota, greatest(e.cierra_en, coalesce(en2.reabierta_hasta, e.cierra_en)) as cierre) x
   where m.membresia_id = p_membresia and m.universidad_id = p_universidad and m.estado = 'activa'
     and e.tipo = 'taller' and e.estado = 'publicada'
   order by x.cierre, e.titulo;
$$;

-- ------------------------------------------------------ lista del docente
-- Cambia el tipo de retorno (columna nueva): hay que recrearla y volver a conceder permisos.
drop function public.entregas_taller(uuid);
create function public.entregas_taller(p_evaluacion uuid)
returns table (
  membresia_id uuid, nombre text, entrega_id uuid, nota numeric, comentario text,
  actualizada_en timestamptz, archivos jsonb, reabierta_hasta timestamptz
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
                    where a.entrega_id = en.id and a.universidad_id = en.universidad_id and a.estado = 'subido'), '[]'::jsonb),
         en.reabierta_hasta
    from public.matricula m
    join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
    left join public.entrega en on en.membresia_id = me.id and en.evaluacion_id = e.id and en.universidad_id = e.universidad_id
   where m.curso_id = e.curso_id and m.universidad_id = e.universidad_id and m.estado = 'activa'
   order by me.nombre;
end;
$$;

-- ------------------------------------- recalificar: avisar de nuevo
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

-- ------------------------------------------------------------- permisos
do $$
declare
  f text;
begin
  foreach f in array array['anular_calificacion(uuid, timestamptz, text)', 'entregas_taller(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
-- Solo el docente (con 2FA, validado dentro de cada función) puede llamarlas
grant execute on function public.anular_calificacion(uuid, timestamptz, text), public.entregas_taller(uuid) to authenticated;
