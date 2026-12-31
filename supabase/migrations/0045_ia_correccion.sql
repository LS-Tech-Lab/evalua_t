-- 0045 · La IA SUGIERE la nota de las respuestas de desarrollo; el docente revisa y guarda.
--  · criterio_correccion: la pauta de cada pregunta de desarrollo. Tabla aparte para que el estudiante nunca la reciba.
--    Se puede escribir aunque el examen ya esté publicado.
--  · ia_sugerencia: cada propuesta (notas por criterio, tokens y costo). NUNCA cambia la tabla respuesta:
--    la nota solo se guarda cuando el docente usa calificar_respuesta, como siempre.
--  · El tope mensual de gasto es uno solo para preguntas y correcciones.
-- Funciones del servidor (service_role): ia_iniciar_sugerencia, ia_terminar_sugerencia.
begin;

alter table public.respuesta add constraint respuesta_id_universidad_key unique (id, universidad_id);

create table public.criterio_correccion (
  evaluacion_pregunta_id uuid primary key,
  universidad_id         uuid not null,
  texto                  text not null check (length(btrim(texto)) between 1 and 4000),
  foreign key (evaluacion_pregunta_id, universidad_id) references public.evaluacion_pregunta (id, universidad_id) on delete cascade
);

create table public.ia_sugerencia (
  id              uuid primary key default gen_random_uuid(),
  universidad_id  uuid not null,
  respuesta_id    uuid not null,
  creado_por      uuid not null,
  proveedor       text not null check (proveedor in ('gemini', 'openai', 'simulado')),
  modelo          text not null check (length(modelo) between 1 and 100),
  estado          text not null default 'procesando' check (estado in ('procesando', 'listo', 'error')),
  error           text check (error is null or length(error) <= 300),
  resultado       jsonb,   -- {puntaje, criterios:[{criterio, puntos, maximo, razon}], comentario, alerta}
  tokens_entrada  int not null default 0 check (tokens_entrada >= 0),
  tokens_salida   int not null default 0 check (tokens_salida >= 0),
  costo_usd       numeric(10,4) not null default 0 check (costo_usd >= 0),
  creado_en       timestamptz not null default now(),
  foreign key (respuesta_id, universidad_id) references public.respuesta (id, universidad_id) on delete cascade
);
create index on public.ia_sugerencia (respuesta_id, creado_en desc);
create index on public.ia_sugerencia (creado_por, creado_en desc);

alter table public.criterio_correccion enable row level security;
alter table public.ia_sugerencia       enable row level security;
revoke all on public.criterio_correccion, public.ia_sugerencia from public, anon, authenticated;
grant select, insert, update, delete on public.criterio_correccion to authenticated;
grant select on public.ia_sugerencia to authenticated;
grant all on public.criterio_correccion, public.ia_sugerencia to service_role;
create policy criterio_correccion_docente on public.criterio_correccion for all to authenticated
  using (universidad_id in (select public.mis_universidades()))
  with check (universidad_id in (select public.mis_universidades()));
create policy ia_sugerencia_docente on public.ia_sugerencia for select to authenticated
  using (universidad_id in (select public.mis_universidades()));

-- Gasto del mes: preguntas generadas + correcciones sugeridas.
create function public.ia_gasto_mes(p_docente uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(costo_usd) from public.ia_trabajo where creado_por = p_docente and creado_en >= date_trunc('month', now())), 0)
       + coalesce((select sum(costo_usd) from public.ia_sugerencia where creado_por = p_docente and creado_en >= date_trunc('month', now())), 0);
$$;

create or replace function public.ia_iniciar_trabajo(
  p_universidad uuid, p_docente uuid, p_curso uuid, p_archivo_nombre text, p_tipo text, p_cantidad int, p_tema text,
  p_proveedor text, p_modelo text, p_tope_mensual numeric, p_max_dia int
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  id_nuevo uuid;
  gasto numeric;
begin
  if p_tipo not in ('opcion_multiple', 'verdadero_falso', 'respuesta_corta', 'mixto')
     or p_cantidad is null or p_cantidad not between 1 and 20
     or p_archivo_nombre is null or length(btrim(p_archivo_nombre)) not between 1 and 200
     or (p_tema is not null and length(btrim(p_tema)) not between 1 and 80)
     or p_tope_mensual is null or p_tope_mensual < 0 or p_max_dia is null or p_max_dia < 1 then
    raise exception 'datos_invalidos';
  end if;
  if not exists (select 1 from public.docente_universidad where docente_id = p_docente and universidad_id = p_universidad) then
    raise exception 'datos_invalidos: el docente no pertenece a la universidad';
  end if;
  if not exists (select 1 from public.curso where id = p_curso and universidad_id = p_universidad and estado = 'activo') then
    raise exception 'datos_invalidos: curso no disponible';
  end if;

  -- Un trabajo que se quedó «procesando» más de 10 minutos se cerró mal (se cortó la función): se marca como error.
  update public.ia_trabajo
     set estado = 'error', error = 'Se agotó el tiempo de espera.', terminado_en = now()
   where creado_por = p_docente and estado = 'procesando' and creado_en < now() - interval '10 minutes';

  if exists (select 1 from public.ia_trabajo where creado_por = p_docente and estado = 'procesando') then
    raise exception 'ia_en_curso';
  end if;
  if (select count(*) from public.ia_trabajo where creado_por = p_docente and creado_en > now() - interval '24 hours') >= p_max_dia then
    raise exception 'ia_limite_diario';
  end if;
  gasto := public.ia_gasto_mes(p_docente);
  if gasto >= p_tope_mensual then
    raise exception 'ia_tope_mensual';
  end if;

  insert into public.ia_trabajo (universidad_id, curso_id, creado_por, archivo_nombre, tipo, cantidad, tema, proveedor, modelo)
  values (p_universidad, p_curso, p_docente, btrim(p_archivo_nombre), p_tipo, p_cantidad, nullif(btrim(coalesce(p_tema, '')), ''), p_proveedor, p_modelo)
  returning id into id_nuevo;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_docente, 'ia_generar_inicio', 'ia_trabajo', id_nuevo,
          jsonb_build_object('curso_id', p_curso, 'tipo', p_tipo, 'cantidad', p_cantidad, 'proveedor', p_proveedor, 'modelo', p_modelo));
  return id_nuevo;
end;
$$;

create or replace function public.ia_uso_mes() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'gasto_usd', public.ia_gasto_mes(auth.uid()),
    'trabajos_24h', (select count(*) from public.ia_trabajo where creado_por = auth.uid() and creado_en > now() - interval '24 hours'))
   where exists (select 1 from public.docente_universidad where docente_id = auth.uid() and universidad_id in (select public.mis_universidades()));
$$;

-- Comprueba todo, anota el intento y devuelve SOLO lo que se manda a la IA (sin nombre ni cédula).
create function public.ia_iniciar_sugerencia(
  p_universidad uuid, p_docente uuid, p_respuesta uuid, p_proveedor text, p_modelo text, p_tope_mensual numeric, p_max_dia int
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d record;
  texto_resp text;
  id_nuevo uuid;
begin
  if p_tope_mensual is null or p_tope_mensual < 0 or p_max_dia is null or p_max_dia < 1 then
    raise exception 'datos_invalidos';
  end if;
  if not exists (select 1 from public.docente_universidad where docente_id = p_docente and universidad_id = p_universidad) then
    raise exception 'datos_invalidos';
  end if;
  select r.valor, ep.tipo, ep.enunciado, ep.puntaje as maximo, c.texto as criterios, i.estado as estado_intento, i.variables
    into d
    from public.respuesta r
    join public.evaluacion_pregunta ep on ep.id = r.evaluacion_pregunta_id and ep.universidad_id = r.universidad_id
    join public.intento_examen i on i.id = r.intento_id and i.universidad_id = r.universidad_id
    left join public.criterio_correccion c on c.evaluacion_pregunta_id = ep.id
   where r.id = p_respuesta and r.universidad_id = p_universidad;
  if not found or d.tipo <> 'ensayo' or d.estado_intento <> 'enviado' then raise exception 'datos_invalidos'; end if;
  texto_resp := btrim(coalesce(d.valor ->> 'texto', ''));
  if texto_resp = '' then raise exception 'ia_respuesta_vacia'; end if;
  if d.criterios is null then raise exception 'ia_sin_criterios'; end if;

  -- Un candado por docente: dos clics a la vez no se saltan los topes.
  perform pg_advisory_xact_lock(hashtextextended('ia_sugerencia:' || p_docente::text, 0));
  if exists (select 1 from public.ia_sugerencia where respuesta_id = p_respuesta and estado = 'procesando' and creado_en > now() - interval '3 minutes') then
    raise exception 'ia_en_curso';
  end if;
  if (select count(*) from public.ia_sugerencia where creado_por = p_docente and creado_en > now() - interval '24 hours') >= p_max_dia then
    raise exception 'ia_limite_diario';
  end if;
  if public.ia_gasto_mes(p_docente) >= p_tope_mensual then raise exception 'ia_tope_mensual'; end if;

  insert into public.ia_sugerencia (universidad_id, respuesta_id, creado_por, proveedor, modelo)
  values (p_universidad, p_respuesta, p_docente, p_proveedor, p_modelo) returning id into id_nuevo;
  return jsonb_build_object('id', id_nuevo, 'enunciado', d.enunciado, 'vars', coalesce(d.variables -> 'vars', '{}'::jsonb),
                            'maximo', d.maximo, 'criterios', d.criterios, 'respuesta', texto_resp);
end;
$$;

-- Cierra la sugerencia (con resultado o con error) y registra el gasto. No toca la respuesta ni la nota.
create function public.ia_terminar_sugerencia(
  p_universidad uuid, p_id uuid, p_resultado jsonb, p_error text, p_tokens_entrada int, p_tokens_salida int, p_costo numeric
) returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.ia_sugerencia;
begin
  select * into s from public.ia_sugerencia where id = p_id and universidad_id = p_universidad for update;
  if not found or s.estado <> 'procesando' then return; end if;
  update public.ia_sugerencia
     set estado = case when p_resultado is null then 'error' else 'listo' end,
         resultado = p_resultado, error = left(p_error, 300),
         tokens_entrada = greatest(coalesce(p_tokens_entrada, 0), 0), tokens_salida = greatest(coalesce(p_tokens_salida, 0), 0),
         costo_usd = greatest(coalesce(p_costo, 0), 0)
   where id = s.id;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', s.creado_por, case when p_resultado is null then 'ia_sugerir_error' else 'ia_sugerir_nota' end,
          'respuesta', s.respuesta_id, jsonb_build_object('proveedor', s.proveedor, 'modelo', s.modelo, 'costo_usd', p_costo));
end;
$$;

create or replace function public.clonar_evaluacion(p_universidad uuid, p_evaluacion uuid, p_actor uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  e public.evaluacion%rowtype;
  nuevo uuid := gen_random_uuid();
  n int;
begin
  select * into e from public.evaluacion where id = p_evaluacion and universidad_id = p_universidad and borrada_en is null;
  if not found then raise exception 'no_disponible'; end if;
  if e.tipo <> 'examen' then raise exception 'solo_examen'; end if;
  if not exists (select 1 from public.docente_universidad where docente_id = p_actor and universidad_id = p_universidad) then
    raise exception 'no_disponible';
  end if;

  insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, instrucciones, estado, nota_maxima, notas_publicadas,
                                 tiempo_limite_min, intentos, aleatorio_preguntas, aleatorio_opciones, max_archivos, tam_max_mb,
                                 mostrar_detalle, plantilla, nota_al_entregar, mostrar_correctas, solo_elegidos, bloquear_copia_pega)
  values (nuevo, e.universidad_id, e.curso_id, e.tipo, left(e.titulo, 150) || ' (copia)', e.instrucciones, 'borrador', e.nota_maxima, false,
          e.tiempo_limite_min, e.intentos, e.aleatorio_preguntas, e.aleatorio_opciones, e.max_archivos, e.tam_max_mb,
          e.mostrar_detalle, e.plantilla, e.nota_al_entregar, e.mostrar_correctas, false, e.bloquear_copia_pega);

  -- Los ids nuevos se calculan antes para copiar también los criterios de corrección (0045).
  with origen as (
    select q.id as anterior, gen_random_uuid() as id_nuevo from public.evaluacion_pregunta q
     where q.evaluacion_id = e.id and q.universidad_id = e.universidad_id
  ), copia as (
    insert into public.evaluacion_pregunta (id, universidad_id, evaluacion_id, orden, pregunta_origen_id, tipo, enunciado, puntaje, opciones,
                                            respuestas_aceptadas, clave, grupo, calculo, seccion, dificultad, pide_justificacion)
    select o.id_nuevo, q.universidad_id, nuevo, q.orden, q.pregunta_origen_id, q.tipo, q.enunciado, q.puntaje, q.opciones,
           q.respuestas_aceptadas, q.clave, q.grupo, q.calculo, q.seccion, q.dificultad, q.pide_justificacion
      from origen o join public.evaluacion_pregunta q on q.id = o.anterior
    returning id
  ), criterios as (
    insert into public.criterio_correccion (evaluacion_pregunta_id, universidad_id, texto)
    select o.id_nuevo, c.universidad_id, c.texto
      from origen o join public.criterio_correccion c on c.evaluacion_pregunta_id = o.anterior
  )
  select count(*) into n from copia;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, 'clonar_evaluacion', 'evaluacion', nuevo,
          jsonb_build_object('origen', e.id, 'preguntas', n));
  return nuevo;
end;
$$;

revoke all on function public.ia_gasto_mes(uuid) from public, anon, authenticated;
revoke all on function public.ia_iniciar_sugerencia(uuid, uuid, uuid, text, text, numeric, int) from public, anon, authenticated;
revoke all on function public.ia_terminar_sugerencia(uuid, uuid, jsonb, text, int, int, numeric) from public, anon, authenticated;
grant execute on function public.ia_gasto_mes(uuid) to service_role;
grant execute on function public.ia_iniciar_sugerencia(uuid, uuid, uuid, text, text, numeric, int) to service_role;
grant execute on function public.ia_terminar_sugerencia(uuid, uuid, jsonb, text, int, int, numeric) to service_role;

commit;
