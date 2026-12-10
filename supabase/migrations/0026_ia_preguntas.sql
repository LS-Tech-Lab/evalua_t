-- 0026 · Preguntas generadas con IA desde un PDF (solo el docente, con 2FA).
--  · La IA NUNCA escribe en el banco: sus propuestas quedan como borradores (pregunta_ia) y solo pasan al banco
--    cuando el docente las acepta (ia_aceptar), con la misma validación de siempre y para_practica apagado.
--  · ia_trabajo: cada generación (quién, curso, tipo, cantidad, proveedor, modelo, tokens y costo). Sirve para
--    los límites (un trabajo a la vez, tope diario y tope mensual de gasto) y para la auditoría.
--  · No se guarda el PDF ni nada de estudiantes; de cada pregunta solo un fragmento corto de la fuente.
--  · Nada se borra: lo descartado queda archivado con su estado.
-- Funciones del servidor (service_role): ia_iniciar_trabajo, ia_guardar_resultado, ia_fallar_trabajo.
-- Funciones del docente (authenticated, 2FA validado dentro): ia_editar, ia_aceptar, ia_descartar, ia_uso_mes.

create table public.ia_trabajo (
  id              uuid primary key default gen_random_uuid(),
  universidad_id  uuid not null,
  curso_id        uuid not null,
  creado_por      uuid not null,
  archivo_nombre  text not null check (length(btrim(archivo_nombre)) between 1 and 200),
  tipo            text not null check (tipo in ('opcion_multiple', 'verdadero_falso', 'respuesta_corta', 'mixto')),
  cantidad        int  not null check (cantidad between 1 and 20),
  tema            text check (tema is null or length(btrim(tema)) between 1 and 80),
  proveedor       text not null check (proveedor in ('gemini', 'openai', 'simulado')),
  modelo          text not null check (length(modelo) between 1 and 100),
  estado          text not null default 'procesando' check (estado in ('procesando', 'listo', 'error')),
  error           text check (error is null or length(error) <= 300),
  generadas       int  not null default 0,
  rechazadas      int  not null default 0,
  tokens_entrada  int  not null default 0 check (tokens_entrada >= 0),
  tokens_salida   int  not null default 0 check (tokens_salida >= 0),
  costo_usd       numeric(10,4) not null default 0 check (costo_usd >= 0),
  creado_en       timestamptz not null default now(),
  terminado_en    timestamptz,
  unique (id, universidad_id),
  foreign key (curso_id, universidad_id) references public.curso (id, universidad_id)
);
create index on public.ia_trabajo (creado_por, creado_en desc);
create index on public.ia_trabajo (universidad_id, creado_en desc);

create table public.pregunta_ia (
  id                   uuid primary key default gen_random_uuid(),
  universidad_id       uuid not null,
  trabajo_id           uuid not null,
  curso_id             uuid not null,
  tipo                 text not null check (tipo in ('opcion_multiple', 'verdadero_falso', 'respuesta_corta')),
  enunciado            text not null check (length(btrim(enunciado)) between 1 and 5000),
  puntaje              numeric(6,2) not null default 1 check (puntaje > 0 and puntaje <= 1000),
  tema                 text check (tema is null or length(btrim(tema)) between 1 and 80),
  dificultad           text check (dificultad in ('facil', 'media', 'dificil')),
  opciones             jsonb not null default '[]'::jsonb,
  respuestas_aceptadas text[] not null default '{}',
  fuente               text check (fuente is null or length(fuente) <= 400),
  estado               text not null default 'pendiente' check (estado in ('pendiente', 'aceptada', 'descartada')),
  pregunta_id          uuid,   -- la pregunta creada en el banco al aceptar (sin FK: el docente puede borrarla del banco)
  creada_en            timestamptz not null default now(),
  revisada_en          timestamptz,
  unique (id, universidad_id),
  foreign key (trabajo_id, universidad_id) references public.ia_trabajo (id, universidad_id),
  foreign key (curso_id, universidad_id)   references public.curso (id, universidad_id)
);
create index on public.pregunta_ia (universidad_id, curso_id, estado);
create index on public.pregunta_ia (trabajo_id);

-- El docente (con 2FA) solo lee; todo cambio pasa por funciones.
alter table public.ia_trabajo  enable row level security;
alter table public.pregunta_ia enable row level security;
grant select on public.ia_trabajo, public.pregunta_ia to authenticated;
grant all on public.ia_trabajo, public.pregunta_ia to service_role;
create policy ia_trabajo_docente on public.ia_trabajo for select to authenticated
  using (universidad_id in (select public.mis_universidades()));
create policy pregunta_ia_docente on public.pregunta_ia for select to authenticated
  using (universidad_id in (select public.mis_universidades()));

-- Bucket privado para el PDF de paso (sin políticas: solo el servidor lo toca; se borra al terminar).
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('fuentes_ia', 'fuentes_ia', false, 10485760, array['application/pdf'])
    on conflict (id) do nothing;
  end if;
end $$;

-- ------------------------------------------------------------ iniciar un trabajo (con límites)
create function public.ia_iniciar_trabajo(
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
  select coalesce(sum(costo_usd), 0) into gasto from public.ia_trabajo
   where creado_por = p_docente and creado_en >= date_trunc('month', now());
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

-- ------------------------------------------------------------ guardar lo que devolvió la IA como borradores
-- p_preguntas: [{tipo, enunciado, tema, dificultad, opciones, respuestas_aceptadas, fuente}] (ya normalizadas por el servidor).
-- La base vuelve a validar cada una: lo que no cumpla se cuenta como rechazada y no se guarda.
create function public.ia_guardar_resultado(
  p_universidad uuid, p_trabajo uuid, p_preguntas jsonb, p_rechazadas int, p_tokens_entrada int, p_tokens_salida int, p_costo numeric
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t public.ia_trabajo;
  q jsonb;
  ok int := 0;
  mal int := coalesce(p_rechazadas, 0);
  aceptadas text[];
begin
  select * into t from public.ia_trabajo where id = p_trabajo and universidad_id = p_universidad for update;
  if not found or t.estado <> 'procesando' then raise exception 'ia_trabajo_invalido'; end if;
  if p_preguntas is null or jsonb_typeof(p_preguntas) <> 'array' then raise exception 'datos_invalidos'; end if;

  for q in select * from jsonb_array_elements(p_preguntas) loop
    begin
      if jsonb_typeof(q) <> 'object' or jsonb_typeof(q -> 'enunciado') is distinct from 'string' then
        raise exception 'pregunta inválida';
      end if;
      aceptadas := coalesce(array(select jsonb_array_elements_text(coalesce(q -> 'respuestas_aceptadas', '[]'::jsonb))), '{}');
      perform public.validar_contenido_pregunta(q ->> 'tipo', coalesce(q -> 'opciones', '[]'::jsonb), aceptadas);
      insert into public.pregunta_ia (universidad_id, trabajo_id, curso_id, tipo, enunciado, tema, dificultad, opciones, respuestas_aceptadas, fuente)
      values (p_universidad, t.id, t.curso_id, q ->> 'tipo', btrim(q ->> 'enunciado'),
              nullif(btrim(coalesce(q ->> 'tema', '')), ''), nullif(q ->> 'dificultad', ''),
              coalesce(q -> 'opciones', '[]'::jsonb), aceptadas, nullif(btrim(coalesce(q ->> 'fuente', '')), ''));
      ok := ok + 1;
    exception when others then
      mal := mal + 1;   -- esta pregunta no pasó la validación; las demás siguen
    end;
  end loop;

  update public.ia_trabajo
     set estado = 'listo', generadas = ok, rechazadas = mal, terminado_en = now(),
         tokens_entrada = greatest(coalesce(p_tokens_entrada, 0), 0), tokens_salida = greatest(coalesce(p_tokens_salida, 0), 0),
         costo_usd = greatest(coalesce(p_costo, 0), 0)
   where id = t.id;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', t.creado_por, 'ia_generar_fin', 'ia_trabajo', t.id,
          jsonb_build_object('generadas', ok, 'rechazadas', mal, 'tokens_entrada', p_tokens_entrada, 'tokens_salida', p_tokens_salida, 'costo_usd', p_costo));
  return jsonb_build_object('generadas', ok, 'rechazadas', mal);
end;
$$;

create function public.ia_fallar_trabajo(
  p_universidad uuid, p_trabajo uuid, p_mensaje text, p_tokens_entrada int, p_tokens_salida int, p_costo numeric
) returns void
language plpgsql security definer set search_path = public as $$
declare
  t public.ia_trabajo;
begin
  select * into t from public.ia_trabajo where id = p_trabajo and universidad_id = p_universidad for update;
  if not found or t.estado <> 'procesando' then return; end if;
  update public.ia_trabajo
     set estado = 'error', error = left(coalesce(p_mensaje, 'Error'), 300), terminado_en = now(),
         tokens_entrada = greatest(coalesce(p_tokens_entrada, 0), 0), tokens_salida = greatest(coalesce(p_tokens_salida, 0), 0),
         costo_usd = greatest(coalesce(p_costo, 0), 0)
   where id = t.id;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', t.creado_por, 'ia_generar_error', 'ia_trabajo', t.id, jsonb_build_object('error', left(coalesce(p_mensaje, ''), 300)));
end;
$$;

-- ------------------------------------------------------------ revisión del docente
create function public.ia_editar(p_id uuid, p_contenido jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  p public.pregunta_ia;
  nuevo_enun text;
  nuevas_op jsonb;
  nuevas_ac text[];
  nuevo_tema text;
  nueva_dif text;
  nuevo_punt numeric;
begin
  select * into p from public.pregunta_ia where id = p_id for update;
  if not found or p.universidad_id not in (select public.mis_universidades()) then raise exception 'No autorizado'; end if;
  if p.estado <> 'pendiente' then raise exception 'ia_ya_revisada'; end if;
  if p_contenido is null or jsonb_typeof(p_contenido) <> 'object' then raise exception 'datos_invalidos'; end if;

  nuevo_enun := case when p_contenido ? 'enunciado' then btrim(p_contenido ->> 'enunciado') else p.enunciado end;
  nuevas_op  := case when p_contenido ? 'opciones' then p_contenido -> 'opciones' else p.opciones end;
  nuevas_ac  := case when p_contenido ? 'respuestas_aceptadas'
                     then coalesce(array(select jsonb_array_elements_text(p_contenido -> 'respuestas_aceptadas')), '{}') else p.respuestas_aceptadas end;
  nuevo_tema := case when p_contenido ? 'tema' then nullif(btrim(coalesce(p_contenido ->> 'tema', '')), '') else p.tema end;
  nueva_dif  := case when p_contenido ? 'dificultad' then nullif(p_contenido ->> 'dificultad', '') else p.dificultad end;
  nuevo_punt := case when p_contenido ? 'puntaje' then (p_contenido ->> 'puntaje')::numeric else p.puntaje end;

  if nuevo_enun is null or length(nuevo_enun) not between 1 and 5000 then raise exception 'El enunciado debe tener entre 1 y 5000 caracteres'; end if;
  perform public.validar_contenido_pregunta(p.tipo, nuevas_op, nuevas_ac);   -- mismas reglas que el banco
  update public.pregunta_ia
     set enunciado = nuevo_enun, opciones = nuevas_op, respuestas_aceptadas = nuevas_ac, tema = nuevo_tema, dificultad = nueva_dif, puntaje = nuevo_punt
   where id = p.id;
end;
$$;

create function public.ia_aceptar(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  p public.pregunta_ia;
  nueva uuid;
begin
  select * into p from public.pregunta_ia where id = p_id for update;
  if not found or p.universidad_id not in (select public.mis_universidades()) then raise exception 'No autorizado'; end if;
  if p.estado <> 'pendiente' then raise exception 'ia_ya_revisada'; end if;
  if not exists (select 1 from public.curso where id = p.curso_id and universidad_id = p.universidad_id and estado = 'activo') then
    raise exception 'datos_invalidos: curso no disponible';
  end if;

  -- El disparador validar_pregunta del banco vuelve a validar. para_practica queda apagado (default): el docente decide después.
  insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, puntaje, tema, dificultad, opciones, respuestas_aceptadas)
  values (p.universidad_id, p.curso_id, p.tipo, p.enunciado, p.puntaje, p.tema, p.dificultad, p.opciones, p.respuestas_aceptadas)
  returning id into nueva;

  update public.pregunta_ia set estado = 'aceptada', pregunta_id = nueva, revisada_en = now() where id = p.id;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p.universidad_id, 'docente', auth.uid(), 'ia_aceptar', 'pregunta_ia', p.id, jsonb_build_object('pregunta_id', nueva, 'trabajo_id', p.trabajo_id));
  return nueva;
end;
$$;

create function public.ia_descartar(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  p public.pregunta_ia;
begin
  select * into p from public.pregunta_ia where id = p_id for update;
  if not found or p.universidad_id not in (select public.mis_universidades()) then raise exception 'No autorizado'; end if;
  if p.estado <> 'pendiente' then raise exception 'ia_ya_revisada'; end if;
  update public.pregunta_ia set estado = 'descartada', revisada_en = now() where id = p.id;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p.universidad_id, 'docente', auth.uid(), 'ia_descartar', 'pregunta_ia', p.id, jsonb_build_object('trabajo_id', p.trabajo_id));
end;
$$;

-- Gasto del mes y trabajos de las últimas 24 h del docente que consulta (para mostrarlos en pantalla).
create function public.ia_uso_mes() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'gasto_usd', coalesce((select sum(costo_usd) from public.ia_trabajo where creado_por = auth.uid() and creado_en >= date_trunc('month', now())), 0),
    'trabajos_24h', (select count(*) from public.ia_trabajo where creado_por = auth.uid() and creado_en > now() - interval '24 hours'))
   where exists (select 1 from public.docente_universidad where docente_id = auth.uid() and universidad_id in (select public.mis_universidades()));
$$;

-- ------------------------------------------------------------ permisos
do $$
declare
  f text;
begin
  foreach f in array array[
    'ia_iniciar_trabajo(uuid, uuid, uuid, text, text, int, text, text, text, numeric, int)',
    'ia_guardar_resultado(uuid, uuid, jsonb, int, int, int, numeric)',
    'ia_fallar_trabajo(uuid, uuid, text, int, int, numeric)',
    'ia_editar(uuid, jsonb)', 'ia_aceptar(uuid)', 'ia_descartar(uuid)', 'ia_uso_mes()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
grant execute on function public.ia_editar(uuid, jsonb), public.ia_aceptar(uuid), public.ia_descartar(uuid), public.ia_uso_mes() to authenticated;
