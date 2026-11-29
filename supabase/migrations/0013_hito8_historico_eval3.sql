-- 0013 · Hito 8: traer a la plataforma los resultados reales de eval3 y poder verificarlos.
--  1) evento_intento acepta los tipos de eval3: 'inicio', 'entrega', 'reanudar'.
--  2) registrar_sello_historico: guarda el sello que eval3 ya había generado (origen 'eval3').
--     El código de ese sello es su propia huella de 64 caracteres.
--  3) verificar_codigo_publico entiende además:
--       · sellos de eval3 (64 caracteres hexadecimales): existe, evaluación, fecha, cuántos estudiantes y si el archivo coincide;
--       · códigos de entrega de eval3 (8 caracteres hexadecimales, por ejemplo AB12CD34).
begin;

-- ---------------------------------------------------------------- 1) tipos de evento
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.evento_intento'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%tipo%';
  if c is not null then execute format('alter table public.evento_intento drop constraint %I', c); end if;
end $$;
alter table public.evento_intento add constraint evento_intento_tipo_check
  check (tipo in ('salida', 'justificacion', 'bloqueo', 'desbloqueo', 'anulacion', 'inicio', 'entrega', 'reanudar'));

-- ---------------------------------------------------------------- 2) sello histórico
create function public.registrar_sello_historico(p_universidad uuid, p_evaluacion uuid, p_huella text,
                                                 p_filas int, p_promedio numeric, p_creado_en timestamptz,
                                                 p_actor uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  h text := lower(btrim(coalesce(p_huella, '')));
  nuevo uuid;
begin
  if h !~ '^[0-9a-f]{64}$' then raise exception 'huella_invalida'; end if;
  if not exists (select 1 from public.evaluacion where id = p_evaluacion and universidad_id = p_universidad) then
    raise exception 'no_disponible';
  end if;
  insert into public.sello_reporte (universidad_id, evaluacion_id, codigo, huella, filas, promedio, origen, creado_por, creado_en)
  values (p_universidad, p_evaluacion, h, h, p_filas, p_promedio, 'eval3', p_actor, p_creado_en)
  returning id into nuevo;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, case when p_actor is null then 'sistema' else 'docente' end, p_actor,
          'sello_historico_eval3', 'sello_reporte', nuevo, jsonb_build_object('filas', p_filas));
  return nuevo;
end;
$$;
revoke all on function public.registrar_sello_historico(uuid, uuid, text, int, numeric, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.registrar_sello_historico(uuid, uuid, text, int, numeric, timestamptz, uuid) to service_role;

-- ---------------------------------------------------------------- 3) verificación pública ampliada
create or replace function public.verificar_codigo_publico(p_codigo text, p_huella text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c text := upper(regexp_replace(coalesce(p_codigo, ''), '[\s]', '', 'g'));
  s public.sello_reporte;
  r record;
  h text := nullif(lower(btrim(coalesce(p_huella, ''))), '');
begin
  -- Sello de un reporte hecho por la plataforma (R-XXXX-XXXX-XXXX) o traído de eval3 (64 hex).
  if c ~ '^R-?[0-9A-F]{12}$' or c ~ '^R-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$' or c ~ '^[0-9A-F]{64}$' then
    if c ~ '^[0-9A-F]{64}$' then
      select * into s from public.sello_reporte where codigo = lower(c) and origen = 'eval3';
    else
      c := 'R-' || substr(regexp_replace(c, '[^0-9A-F]', '', 'g'), 1, 4) || '-' || substr(regexp_replace(c, '[^0-9A-F]', '', 'g'), 5, 4)
           || '-' || substr(regexp_replace(c, '[^0-9A-F]', '', 'g'), 9, 4);
      select * into s from public.sello_reporte where codigo = c;
    end if;
    if not found then return jsonb_build_object('valido', false); end if;
    select u.nombre as universidad, e.titulo, e.tipo into r
      from public.evaluacion e join public.universidad u on u.id = e.universidad_id
     where e.id = s.evaluacion_id and e.universidad_id = s.universidad_id;
    return jsonb_build_object(
      'valido', true, 'tipo', 'reporte', 'codigo', s.codigo, 'origen', s.origen,
      'universidad', r.universidad, 'evaluacion', r.titulo, 'generado_en', s.creado_en,
      'estudiantes', s.filas, 'promedio', s.promedio,
      'coincide', case when h is null then null else h = s.huella end);
  end if;

  -- Código de entrega: XXXXX-XXXXX (plataforma) o 8 caracteres (eval3).
  if c ~ '^[0-9A-F]{10}$' then c := substr(c, 1, 5) || '-' || substr(c, 6, 5); end if;
  if c ~ '^[0-9A-F]{5}-[0-9A-F]{5}$' or c ~ '^[0-9A-F]{8}$' then
    select u.nombre as universidad, e.titulo, e.notas_publicadas, e.nota_maxima, me.nombre, i.enviado_en, i.nota, i.pendientes into r
      from public.intento_examen i
      join public.evaluacion e on e.id = i.evaluacion_id and e.universidad_id = i.universidad_id
      join public.universidad u on u.id = i.universidad_id
      join public.membresia me on me.id = i.membresia_id and me.universidad_id = i.universidad_id
     where i.codigo_verificacion = c and i.estado = 'enviado'
     order by i.enviado_en limit 1;
    if not found then return jsonb_build_object('valido', false); end if;
    return jsonb_build_object(
      'valido', true, 'tipo', 'intento', 'codigo', c,
      'universidad', r.universidad, 'evaluacion', r.titulo,
      'estudiante', public.nombre_abreviado(r.nombre), 'enviado_en', r.enviado_en,
      'nota', case when r.notas_publicadas and r.pendientes = 0 then r.nota end,
      'nota_maxima', case when r.notas_publicadas and r.pendientes = 0 then r.nota_maxima end);
  end if;

  return jsonb_build_object('valido', false);
end;
$$;

-- «PEREZ GOMEZ ANA MARIA (GOB)» -> «PEREZ M.»: las marcas entre paréntesis al final del nombre no cuentan.
create or replace function public.nombre_abreviado(p_nombre text) returns text
language sql immutable set search_path = public as $$
  with n as (select btrim(regexp_replace(coalesce(p_nombre, ''), '\s*\([^)]*\)\s*$', '')) as t)
  select case when array_length(string_to_array(n.t, ' '), 1) <= 1 then n.t
              else (string_to_array(n.t, ' '))[1] || ' ' ||
                   upper(left((string_to_array(n.t, ' '))[array_length(string_to_array(n.t, ' '), 1)], 1)) || '.'
         end
    from n;
$$;

commit;
