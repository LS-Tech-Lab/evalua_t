-- Lote 3 (D02): clonar un examen. Aditiva: solo crea una función; no toca datos ni tablas.
-- Rollback: drop function public.clonar_evaluacion(uuid, uuid, uuid);
-- La copia nace como BORRADOR, sin fechas, sin notas publicadas y sin lista de «solo estudiantes elegidos»;
-- conserva la configuración (tiempo, intentos, aleatorios, detalle, correctas, bloqueo de copiar/pegar) y TODAS las preguntas
-- (con ids nuevos). No copia intentos, respuestas, entregas ni sellos. Deja constancia en la auditoría.
-- Solo la ejecuta service_role (la función admin-evaluaciones, que antes comprueba docente + 2FA + universidad).
begin;

create function public.clonar_evaluacion(p_universidad uuid, p_evaluacion uuid, p_actor uuid) returns uuid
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

  insert into public.evaluacion_pregunta (id, universidad_id, evaluacion_id, orden, pregunta_origen_id, tipo, enunciado, puntaje, opciones,
                                          respuestas_aceptadas, clave, grupo, calculo, seccion, dificultad, pide_justificacion)
  select gen_random_uuid(), q.universidad_id, nuevo, q.orden, q.pregunta_origen_id, q.tipo, q.enunciado, q.puntaje, q.opciones,
         q.respuestas_aceptadas, q.clave, q.grupo, q.calculo, q.seccion, q.dificultad, q.pide_justificacion
    from public.evaluacion_pregunta q
   where q.evaluacion_id = e.id and q.universidad_id = e.universidad_id;
  get diagnostics n = row_count;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, 'clonar_evaluacion', 'evaluacion', nuevo,
          jsonb_build_object('origen', e.id, 'preguntas', n));
  return nuevo;
end;
$$;

revoke all on function public.clonar_evaluacion(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.clonar_evaluacion(uuid, uuid, uuid) to service_role;

commit;
