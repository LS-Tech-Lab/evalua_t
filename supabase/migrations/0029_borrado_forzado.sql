-- 0029: el borrado total permite borrar aunque haya notas publicadas, si el docente lo confirma (p_forzar).
-- Los reportes sellados siguen bloqueando siempre. Reemplaza las funciones de 0028 (firma nueva con p_forzar).

drop function if exists public.borrar_curso_total(uuid, uuid, uuid, text, boolean);
drop function if exists public.borrar_estudiante_total(uuid, uuid, uuid, text, boolean);

-- ───────── Unidad curricular ─────────
create or replace function public.borrar_curso_total(
  p_universidad uuid, p_curso uuid, p_actor uuid, p_confirmar text, p_ejecutar boolean default false, p_forzar boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c public.curso%rowtype;
  r jsonb;
  n int;
  rutas jsonb;
  sellos int;
  publicadas int;
begin
  select * into c from public.curso where id = p_curso and universidad_id = p_universidad;
  if not found then raise exception 'no_disponible'; end if;

  select count(*) into sellos from public.sello_reporte s
    join public.evaluacion e on e.id = s.evaluacion_id and e.universidad_id = s.universidad_id
   where e.curso_id = c.id and e.universidad_id = p_universidad;
  select count(*) into publicadas from public.evaluacion
   where curso_id = c.id and universidad_id = p_universidad and notas_publicadas;

  r := jsonb_build_object(
    'codigo', c.codigo, 'nombre', c.nombre,
    'evaluaciones', (select count(*) from public.evaluacion where curso_id = c.id and universidad_id = p_universidad),
    'preguntas_banco', (select count(*) from public.pregunta where curso_id = c.id and universidad_id = p_universidad),
    'matriculas', (select count(*) from public.matricula where curso_id = c.id and universidad_id = p_universidad),
    'intentos', (select count(*) from public.intento_examen i join public.evaluacion e on e.id = i.evaluacion_id and e.universidad_id = i.universidad_id
                  where e.curso_id = c.id and e.universidad_id = p_universidad),
    'entregas', (select count(*) from public.entrega x join public.evaluacion e on e.id = x.evaluacion_id and e.universidad_id = x.universidad_id
                  where e.curso_id = c.id and e.universidad_id = p_universidad),
    'clases', (select count(*) from public.clase where curso_id = c.id and universidad_id = p_universidad),
    'reportes_sellados', sellos,
    'notas_publicadas', publicadas,
    'bloqueos', to_jsonb(array_remove(array[
        case when sellos > 0 then 'con_sello' end,
        case when publicadas > 0 then 'notas_publicadas' end], null)),
    'forzable', sellos = 0
  );

  if not p_ejecutar then return r; end if;
  if sellos > 0 then raise exception 'con_sello'; end if;
  if publicadas > 0 and not p_forzar then raise exception 'notas_publicadas'; end if;
  if p_confirmar is distinct from c.codigo then raise exception 'confirmacion'; end if;

  perform set_config('app.borrado_total', '1', true);

  -- archivos de entregas (se borran de Storage después, desde la función)
  select coalesce(jsonb_agg(a.ruta), '[]'::jsonb) into rutas
    from public.entrega_archivo a
    join public.entrega x on x.id = a.entrega_id and x.universidad_id = a.universidad_id
    join public.evaluacion e on e.id = x.evaluacion_id and e.universidad_id = x.universidad_id
   where e.curso_id = c.id and e.universidad_id = p_universidad;

  delete from public.evento_intento ev using public.intento_examen i, public.evaluacion e
   where ev.intento_id = i.id and ev.universidad_id = i.universidad_id
     and i.evaluacion_id = e.id and i.universidad_id = e.universidad_id
     and e.curso_id = c.id and e.universidad_id = p_universidad;
  delete from public.intento_examen i using public.evaluacion e
   where i.evaluacion_id = e.id and i.universidad_id = e.universidad_id
     and e.curso_id = c.id and e.universidad_id = p_universidad;
  delete from public.entrega x using public.evaluacion e
   where x.evaluacion_id = e.id and x.universidad_id = e.universidad_id
     and e.curso_id = c.id and e.universidad_id = p_universidad;

  -- notas publicadas (solo llega aquí con p_forzar): se despublican con la misma bandera que usa publicar_notas
  perform set_config('app.pub_notas', '1', true);
  update public.evaluacion set notas_publicadas = false
   where curso_id = c.id and universidad_id = p_universidad and notas_publicadas;
  update public.evaluacion set estado = 'borrador'
   where curso_id = c.id and universidad_id = p_universidad and estado <> 'borrador';
  delete from public.evaluacion where curso_id = c.id and universidad_id = p_universidad;

  delete from public.clase_avance a using public.clase k
   where a.clase_id = k.id and a.universidad_id = k.universidad_id and k.curso_id = c.id and k.universidad_id = p_universidad;
  delete from public.clase where curso_id = c.id and universidad_id = p_universidad;
  delete from public.clase_vivo where curso_id = c.id and universidad_id = p_universidad;

  delete from public.practica_respuesta pr using public.practica_sesion s
   where pr.sesion_id = s.id and pr.universidad_id = s.universidad_id and s.curso_id = c.id and s.universidad_id = p_universidad;
  delete from public.practica_sesion where curso_id = c.id and universidad_id = p_universidad;

  delete from public.pregunta_ia where curso_id = c.id and universidad_id = p_universidad;
  delete from public.ia_trabajo where curso_id = c.id and universidad_id = p_universidad;
  delete from public.pregunta where curso_id = c.id and universidad_id = p_universidad;
  delete from public.matricula where curso_id = c.id and universidad_id = p_universidad;
  delete from public.curso where id = c.id and universidad_id = p_universidad;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, 'borrar_curso_total', 'curso', c.id, (r - 'bloqueos' - 'forzable') || jsonb_build_object('forzado', p_forzar and publicadas > 0));

  return r || jsonb_build_object('rutas', rutas, 'borrado', true);
end;
$$;

-- ───────── Estudiante (membresía en una universidad) ─────────
create or replace function public.borrar_estudiante_total(
  p_universidad uuid, p_membresia uuid, p_actor uuid, p_confirmar text, p_ejecutar boolean default false, p_forzar boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m public.membresia%rowtype;
  r jsonb;
  rutas jsonb;
  sellos int;
  publicadas int;
  quedan int;
begin
  select * into m from public.membresia where id = p_membresia and universidad_id = p_universidad;
  if not found then raise exception 'no_disponible'; end if;

  -- notas publicadas: el estudiante tiene intento o entrega en una evaluación con notas publicadas
  select count(distinct e.id) into publicadas from public.evaluacion e
   where e.universidad_id = p_universidad and e.notas_publicadas
     and (exists (select 1 from public.intento_examen i where i.evaluacion_id = e.id and i.universidad_id = e.universidad_id and i.membresia_id = m.id)
       or exists (select 1 from public.entrega x where x.evaluacion_id = e.id and x.universidad_id = e.universidad_id and x.membresia_id = m.id));
  -- reportes sellados que incluyen sus notas
  select count(distinct s.id) into sellos from public.sello_reporte s
   where s.universidad_id = p_universidad
     and exists (select 1 from public.intento_examen i where i.evaluacion_id = s.evaluacion_id and i.universidad_id = s.universidad_id and i.membresia_id = m.id);

  r := jsonb_build_object(
    'nombre', m.nombre,
    'matriculas', (select count(*) from public.matricula where membresia_id = m.id and universidad_id = p_universidad),
    'intentos', (select count(*) from public.intento_examen where membresia_id = m.id and universidad_id = p_universidad),
    'entregas', (select count(*) from public.entrega where membresia_id = m.id and universidad_id = p_universidad),
    'practicas', (select count(*) from public.practica_sesion where membresia_id = m.id and universidad_id = p_universidad),
    'reportes_sellados', sellos,
    'notas_publicadas', publicadas,
    'bloqueos', to_jsonb(array_remove(array[
        case when sellos > 0 then 'con_sello' end,
        case when publicadas > 0 then 'notas_publicadas' end], null)),
    'forzable', sellos = 0
  );

  if not p_ejecutar then return r; end if;
  if sellos > 0 then raise exception 'con_sello'; end if;
  if publicadas > 0 and not p_forzar then raise exception 'notas_publicadas'; end if;
  if p_confirmar is distinct from m.nombre then raise exception 'confirmacion'; end if;

  perform set_config('app.borrado_total', '1', true);

  select coalesce(jsonb_agg(a.ruta), '[]'::jsonb) into rutas
    from public.entrega_archivo a
    join public.entrega x on x.id = a.entrega_id and x.universidad_id = a.universidad_id
   where x.membresia_id = m.id and x.universidad_id = p_universidad;

  delete from public.evento_intento ev using public.intento_examen i
   where ev.intento_id = i.id and ev.universidad_id = i.universidad_id
     and i.membresia_id = m.id and i.universidad_id = p_universidad;
  delete from public.intento_examen where membresia_id = m.id and universidad_id = p_universidad;
  delete from public.entrega where membresia_id = m.id and universidad_id = p_universidad;
  delete from public.practica_respuesta pr using public.practica_sesion s
   where pr.sesion_id = s.id and pr.universidad_id = s.universidad_id and s.membresia_id = m.id and s.universidad_id = p_universidad;
  delete from public.practica_sesion where membresia_id = m.id and universidad_id = p_universidad;
  delete from public.clase_avance where membresia_id = m.id and universidad_id = p_universidad;
  delete from public.evaluacion_habilitado where membresia_id = m.id and universidad_id = p_universidad;
  delete from public.notificacion where membresia_id = m.id and universidad_id = p_universidad;
  delete from public.sesion_estudiante where membresia_id = m.id and universidad_id = p_universidad;
  delete from public.codigo_acceso where membresia_id = m.id and universidad_id = p_universidad;
  delete from public.matricula where membresia_id = m.id and universidad_id = p_universidad;
  delete from public.membresia where id = m.id and universidad_id = p_universidad;

  -- la persona (cédula cifrada) solo se borra si no queda en ninguna otra universidad
  select count(*) into quedan from public.membresia where estudiante_id = m.estudiante_id;
  if quedan = 0 then delete from public.estudiante where id = m.estudiante_id; end if;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, 'borrar_estudiante_total', 'membresia', m.id,
          (r - 'bloqueos' - 'forzable' - 'nombre') || jsonb_build_object('persona_borrada', quedan = 0, 'forzado', p_forzar and publicadas > 0));

  return r || jsonb_build_object('rutas', rutas, 'borrado', true);
end;
$$;

revoke all on function public.borrar_curso_total(uuid, uuid, uuid, text, boolean, boolean) from public, anon, authenticated;
revoke all on function public.borrar_estudiante_total(uuid, uuid, uuid, text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.borrar_curso_total(uuid, uuid, uuid, text, boolean, boolean) to service_role;
grant execute on function public.borrar_estudiante_total(uuid, uuid, uuid, text, boolean, boolean) to service_role;
