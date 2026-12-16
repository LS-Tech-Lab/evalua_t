-- 0034 · Las notas son siempre enteras (redondeo hacia arriba desde ,5: 11,5 -> 12)
-- Antes la nota quedaba con 2 decimales (16,75). Ahora cada nota que se calcula o se escribe se redondea a entero:
--   · exámenes: recalcular_intento()                       (obtenidos × nota máxima ÷ posibles, redondeado una sola vez)
--   · talleres: calificar_entrega() y calificar_entrega_rubrica()
--   · red de seguridad: un trigger en intento_examen y entrega redondea cualquier nota que se escriba por otro camino.
-- NO toca las notas que ya existen (algunas ya están publicadas y en reportes sellados): solo las que se calculen o editen desde ahora.
-- Las funciones son las de 0006 (recalcular_intento) y 0024 (calificar_entrega, calificar_entrega_rubrica) con solo el redondeo cambiado;
-- create or replace conserva los permisos.
begin;

create or replace function public.recalcular_intento(p_intento uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
  posibles numeric;
  obtenidos numeric;
  pend int;
  notamax numeric;
begin
  select * into i from public.intento_examen where id = p_intento;
  if not found then return; end if;
  select coalesce(sum(puntaje), 0) into posibles from public.evaluacion_pregunta
   where id in (select public.preguntas_intento(p_intento));
  select coalesce(sum(r.puntaje), 0), count(*) filter (where r.puntaje is null)
    into obtenidos, pend
    from public.respuesta r where r.intento_id = p_intento;
  select nota_maxima into notamax from public.evaluacion where id = i.evaluacion_id;
  update public.intento_examen set
    puntos_posibles  = posibles,
    puntos_obtenidos = obtenidos,
    pendientes       = case when i.estado = 'enviado' then pend else 0 end,
    nota = case when i.estado = 'enviado' and pend = 0 and posibles > 0
                then round(obtenidos * notamax / posibles, 0) end
  where id = p_intento;
end;
$$;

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

  update public.entrega set nota = round(p_nota, 0), comentario = nullif(btrim(p_comentario), ''),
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
  values (e.universidad_id, 'docente', auth.uid(), 'calificar_entrega', 'entrega', en.id, jsonb_build_object('nota', round(p_nota, 0)));
end;
$$;

create or replace function public.calificar_entrega_rubrica(p_entrega uuid, p_puntajes jsonb, p_comentario text default null) returns numeric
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

  -- Nota entera: desde ,5 sube (11,5 -> 12). Se multiplica antes de dividir para que un valor exacto no se pierda.
  nota_calc := round(suma * e.nota_maxima / total_max, 0);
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

-- Red de seguridad: redondeo a entero (desde ,5 hacia arriba) de cualquier nota que se inserte o se cambie.
create function public.nota_entera() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.nota is not null then new.nota := floor(new.nota + 0.5); end if;
  return new;
end;
$$;
revoke all on function public.nota_entera() from public, anon, authenticated;

create trigger intento_examen_nota_entera before insert or update of nota on public.intento_examen
  for each row execute function public.nota_entera();
create trigger entrega_nota_entera before insert or update of nota on public.entrega
  for each row execute function public.nota_entera();

commit;
