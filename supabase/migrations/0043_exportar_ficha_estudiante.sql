-- 0043: exportar la ficha de un estudiante (A05). Solo lo que esta universidad guarda sobre esa persona.
-- Incluye: nombre, estado, matrículas, intentos de examen (nota y fechas) y entregas de talleres (nota, comentario, nombres de archivo).
-- NO incluye: cédula (la Edge Function añade solo la versión enmascarada), códigos de acceso, IP, respuestas dadas ni claves del examen.
-- Deja constancia en la auditoría. Solo service_role; el docente la usa a través de admin-estudiantes.

create function public.exportar_ficha_estudiante(p_universidad uuid, p_membresia uuid, p_actor uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m public.membresia;
  ficha jsonb;
begin
  if not exists (select 1 from public.docente_universidad where docente_id = p_actor and universidad_id = p_universidad) then
    raise exception 'No autorizado';
  end if;
  select * into m from public.membresia where id = p_membresia and universidad_id = p_universidad;
  if not found then raise exception 'no_disponible'; end if;

  ficha := jsonb_build_object(
    'generado_en', now(),
    'estudiante', jsonb_build_object('nombre', m.nombre, 'estado', m.estado, 'registrado_en', m.creado_en),
    'matriculas', coalesce((
      select jsonb_agg(jsonb_build_object('curso', c.nombre, 'codigo', c.codigo, 'periodo', c.periodo, 'estado', mt.estado, 'desde', mt.creado_en) order by mt.creado_en)
        from public.matricula mt join public.curso c on c.id = mt.curso_id and c.universidad_id = mt.universidad_id
       where mt.membresia_id = m.id and mt.universidad_id = m.universidad_id), '[]'::jsonb),
    'intentos', coalesce((
      select jsonb_agg(jsonb_build_object('evaluacion', e.titulo, 'numero', i.numero, 'estado', i.estado, 'iniciado_en', i.iniciado_en,
                                          'enviado_en', i.enviado_en, 'puntos', i.puntos_obtenidos, 'puntos_posibles', i.puntos_posibles,
                                          'nota', i.nota, 'nota_maxima', e.nota_maxima, 'notas_publicadas', e.notas_publicadas)
                       order by i.iniciado_en)
        from public.intento_examen i join public.evaluacion e on e.id = i.evaluacion_id and e.universidad_id = i.universidad_id
       where i.membresia_id = m.id and i.universidad_id = m.universidad_id), '[]'::jsonb),
    'entregas', coalesce((
      select jsonb_agg(jsonb_build_object('evaluacion', e.titulo, 'entregada_en', en.creada_en, 'nota', en.nota, 'nota_maxima', e.nota_maxima,
                                          'comentario', en.comentario, 'calificada_en', en.calificado_en,
                                          'archivos', coalesce((select jsonb_agg(jsonb_build_object('nombre', a.nombre, 'tam_bytes', a.tam_bytes) order by a.creado_en)
                                                                  from public.entrega_archivo a where a.entrega_id = en.id and a.universidad_id = en.universidad_id and a.estado = 'subido'), '[]'::jsonb))
                       order by en.creada_en)
        from public.entrega en join public.evaluacion e on e.id = en.evaluacion_id and e.universidad_id = en.universidad_id
       where en.membresia_id = m.id and en.universidad_id = m.universidad_id), '[]'::jsonb)
  );

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, 'exportar_ficha_estudiante', 'membresia', m.id,
          jsonb_build_object('intentos', jsonb_array_length(ficha -> 'intentos'), 'entregas', jsonb_array_length(ficha -> 'entregas')));
  return ficha;
end;
$$;

revoke all on function public.exportar_ficha_estudiante(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.exportar_ficha_estudiante(uuid, uuid, uuid) to service_role;
