-- Lote 2b (I02): bloqueo opcional de copiar/pegar/cortar en los campos de un examen.
-- Apagado por defecto. Aditiva: no toca datos existentes. Después de 0039.
-- Rollback (si hiciera falta):
--   alter table public.evaluacion drop column bloquear_copia_pega;
--   (y volver a poner los checks/trigger de 0013 y 0005 si se quisiera dejar todo como antes)

-- 1) Interruptor por examen
alter table public.evaluacion add column bloquear_copia_pega boolean not null default false;

-- 2) Guardia: la configuración queda congelada fuera del borrador (se suma la columna nueva a la lista de 0005)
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
    if new.tipo <> old.tipo then raise exception 'No se puede cambiar el tipo de una evaluación'; end if;
    if old.estado <> 'borrador' and new.estado <> 'borrador'
       and (new.curso_id, new.tiempo_limite_min, new.intentos, new.aleatorio_preguntas, new.aleatorio_opciones,
            new.nota_maxima, new.max_archivos, new.tam_max_mb, new.bloquear_copia_pega)
           is distinct from
           (old.curso_id, old.tiempo_limite_min, old.intentos, old.aleatorio_preguntas, old.aleatorio_opciones,
            old.nota_maxima, old.max_archivos, old.tam_max_mb, old.bloquear_copia_pega) then
      raise exception 'La evaluación ya está publicada: vuelve a borrador para cambiar su configuración';
    end if;
    if (new.id, new.universidad_id) is distinct from (old.id, old.universidad_id) then
      raise exception 'No se puede cambiar la identidad ni la universidad de una evaluación';
    end if;
    if old.estado <> 'borrador' and new.estado = 'borrador' then
      if old.notas_publicadas then raise exception 'Oculta las notas antes de volver a borrador'; end if;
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

-- 3) Nuevos tipos de evento en la línea de tiempo (mismo método que 0013)
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.evento_intento'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%tipo%';
  if c is not null then execute format('alter table public.evento_intento drop constraint %I', c); end if;
end $$;
alter table public.evento_intento add constraint evento_intento_tipo_check
  check (tipo in ('salida', 'justificacion', 'bloqueo', 'desbloqueo', 'anulacion', 'inicio', 'entrega', 'reanudar',
                  'copia', 'pegado', 'corte'));

-- 4) Qué le toca saber al navegador: solo si el examen bloquea copiar/pegar (nunca respuestas ni nada más)
create function public.integridad_intento(p_membresia uuid, p_universidad uuid, p_intento uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare b boolean;
begin
  select e.bloquear_copia_pega into b
    from public.intento_examen i
    join public.evaluacion e on e.id = i.evaluacion_id and e.universidad_id = i.universidad_id
   where i.id = p_intento and i.membresia_id = p_membresia and i.universidad_id = p_universidad;
  if not found then raise exception 'intento_invalido'; end if;
  return jsonb_build_object('bloquear_copia_pega', b);
end;
$$;

-- 5) Anota un intento de copiar/pegar/cortar (solo del propio intento, solo en curso, con tope)
create function public.registrar_evento_integridad(p_membresia uuid, p_universidad uuid, p_intento uuid, p_tipo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
  b boolean;
  n int;
begin
  if p_tipo not in ('copia', 'pegado', 'corte') then raise exception 'evento_invalido'; end if;
  select * into i from public.intento_examen
   where id = p_intento and membresia_id = p_membresia and universidad_id = p_universidad for update;
  if not found then raise exception 'intento_invalido'; end if;
  if i.estado <> 'en_curso' then return jsonb_build_object('estado', 'ignorada'); end if;
  select e.bloquear_copia_pega into b from public.evaluacion e where e.id = i.evaluacion_id and e.universidad_id = i.universidad_id;
  if not coalesce(b, false) then return jsonb_build_object('estado', 'ignorada'); end if;
  select count(*) into n from public.evento_intento
   where intento_id = i.id and universidad_id = i.universidad_id and tipo in ('copia', 'pegado', 'corte');
  if n >= 200 then return jsonb_build_object('estado', 'tope'); end if;
  insert into public.evento_intento (universidad_id, intento_id, tipo, detalle) values (i.universidad_id, i.id, p_tipo, '{}'::jsonb);
  return jsonb_build_object('estado', 'anotado');
end;
$$;

revoke all on function public.integridad_intento(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.registrar_evento_integridad(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.integridad_intento(uuid, uuid, uuid) to service_role;
grant execute on function public.registrar_evento_integridad(uuid, uuid, uuid, text) to service_role;
