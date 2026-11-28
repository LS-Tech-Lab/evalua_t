-- 0012 · Hito 7: sello de los reportes en Excel y verificación pública.
-- · sello_reporte: cada Excel que descarga el docente queda sellado (código + huella SHA-256 de su contenido).
-- · verificar_codigo_publico: la página /verificar consulta por código sin mostrar datos personales:
--     - código de reporte (R-XXXX-XXXX-XXXX): existe, de qué evaluación y si el archivo coincide con la huella;
--     - código de intento (XXXXX-XXXXX): existe y fue enviado; nombre abreviado; la nota solo si las notas están publicadas.
-- Solo service_role puede ejecutar las funciones (la página pública entra por la función de borde «verificar-publico»).
begin;

create table public.sello_reporte (
  id             uuid primary key default gen_random_uuid(),
  universidad_id uuid not null references public.universidad (id),
  evaluacion_id  uuid not null,
  codigo         text not null unique check (codigo ~ '^R-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$' or origen <> 'plataforma'),
  huella         text not null check (length(huella) between 16 and 128),
  filas          int  not null check (filas >= 0),
  promedio       numeric(8,2),
  origen         text not null default 'plataforma' check (origen in ('plataforma', 'eval3')),
  creado_por     uuid,
  creado_en      timestamptz not null default now(),
  foreign key (evaluacion_id, universidad_id) references public.evaluacion (id, universidad_id)
);
create index on public.sello_reporte (universidad_id, evaluacion_id, creado_en desc);
create trigger sello_sin_update before update or delete on public.sello_reporte
  for each row execute function public.auditoria_inmutable();
create trigger sello_sin_truncate before truncate on public.sello_reporte
  for each statement execute function public.auditoria_inmutable();
alter table public.sello_reporte enable row level security;   -- sin políticas: solo service_role
revoke all on public.sello_reporte from public, anon, authenticated;
grant all on public.sello_reporte to service_role;

-- Guarda el sello de un reporte. El código lo genera la función de borde (aleatorio); aquí se valida y se audita.
create function public.crear_sello_reporte(p_universidad uuid, p_evaluacion uuid, p_codigo text, p_huella text,
                                           p_filas int, p_promedio numeric, p_actor uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare nuevo uuid;
begin
  if not exists (select 1 from public.evaluacion where id = p_evaluacion and universidad_id = p_universidad) then
    raise exception 'no_disponible';
  end if;
  insert into public.sello_reporte (universidad_id, evaluacion_id, codigo, huella, filas, promedio, creado_por)
  values (p_universidad, p_evaluacion, p_codigo, lower(p_huella), p_filas, p_promedio, p_actor)
  returning id into nuevo;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, 'sellar_reporte', 'sello_reporte', nuevo, jsonb_build_object('codigo', p_codigo, 'filas', p_filas));
  return nuevo;
end;
$$;

-- «Ana María Pérez Rojas» -> «Ana R.»
create function public.nombre_abreviado(p_nombre text) returns text
language sql immutable set search_path = public as $$
  select case when array_length(string_to_array(btrim(p_nombre), ' '), 1) <= 1 then btrim(p_nombre)
              else (string_to_array(btrim(p_nombre), ' '))[1] || ' ' ||
                   upper(left((string_to_array(btrim(p_nombre), ' '))[array_length(string_to_array(btrim(p_nombre), ' '), 1)], 1)) || '.'
         end;
$$;

create function public.verificar_codigo_publico(p_codigo text, p_huella text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c text := upper(regexp_replace(coalesce(p_codigo, ''), '[\s]', '', 'g'));
  s public.sello_reporte;
  r record;
  h text := nullif(lower(btrim(coalesce(p_huella, ''))), '');
begin
  if c ~ '^R-?[0-9A-F]{12}$' or c ~ '^R-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$' then
    c := 'R-' || substr(regexp_replace(c, '[^0-9A-F]', '', 'g'), 1, 4) || '-' || substr(regexp_replace(c, '[^0-9A-F]', '', 'g'), 5, 4)
         || '-' || substr(regexp_replace(c, '[^0-9A-F]', '', 'g'), 9, 4);
    select * into s from public.sello_reporte where codigo = c;
    if not found then return jsonb_build_object('valido', false); end if;
    select u.nombre as universidad, e.titulo, e.tipo into r
      from public.evaluacion e join public.universidad u on u.id = e.universidad_id
     where e.id = s.evaluacion_id and e.universidad_id = s.universidad_id;
    return jsonb_build_object(
      'valido', true, 'tipo', 'reporte', 'codigo', s.codigo,
      'universidad', r.universidad, 'evaluacion', r.titulo, 'generado_en', s.creado_en,
      'estudiantes', s.filas, 'promedio', s.promedio,
      'coincide', case when h is null then null else h = s.huella end);
  end if;

  if c ~ '^[0-9A-F]{10}$' then c := substr(c, 1, 5) || '-' || substr(c, 6, 5); end if;
  if c ~ '^[0-9A-F]{5}-[0-9A-F]{5}$' then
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

revoke all on function public.crear_sello_reporte(uuid, uuid, text, text, int, numeric, uuid) from public, anon, authenticated;
revoke all on function public.nombre_abreviado(text) from public, anon, authenticated;
revoke all on function public.verificar_codigo_publico(text, text) from public, anon, authenticated;
grant execute on function public.crear_sello_reporte(uuid, uuid, text, text, int, numeric, uuid) to service_role;
grant execute on function public.nombre_abreviado(text) to service_role;
grant execute on function public.verificar_codigo_publico(text, text) to service_role;

commit;
