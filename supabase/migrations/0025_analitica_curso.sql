-- 0025 · Analítica del curso (solo lectura, solo para el docente con 2FA).
--  · analitica_temas(curso): % de aciertos por tema, separado en exámenes y práctica.
--      - Exámenes: por cada estudiante activo y examen se toma su MEJOR intento enviado (igual que la nota del reporte);
--        cada pregunta no abierta (sin ensayos) cuenta como una oportunidad, y la que quedó sin responder cuenta como fallo.
--      - El tema sale de la pregunta del banco de la que se copió (pregunta_origen_id); si ya no existe o no tiene tema: «Sin tema».
--      - Práctica: respuestas de práctica de estudiantes activos (el tema se guardó al responder).
--  · analitica_riesgo(curso, umbral): estudiantes en riesgo, con las razones.
--      Señales: promedio bajo el umbral · evaluaciones ya cerradas sin presentar/entregar · caída de 20 puntos o más entre las dos últimas notas.
--      Nivel: alto con 2 senales o más (o 2 evaluaciones sin presentar), medio con 1, ninguno sin senales.
-- Sin tablas nuevas. No tocan notas ni intentos.

create function public.analitica_temas(p_curso uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c public.curso;
begin
  select * into c from public.curso where id = p_curso;
  if not found or c.universidad_id not in (select public.mis_universidades()) then
    raise exception 'No autorizado';
  end if;

  return coalesce((
    with mejores as (
      select distinct on (i.evaluacion_id, i.membresia_id) i.id as intento_id, i.evaluacion_id
        from public.intento_examen i
        join public.evaluacion e on e.id = i.evaluacion_id and e.universidad_id = i.universidad_id
        join public.matricula m on m.membresia_id = i.membresia_id and m.universidad_id = i.universidad_id
             and m.curso_id = c.id and m.estado = 'activa'
       where i.universidad_id = c.universidad_id and e.curso_id = c.id and e.tipo = 'examen'
         and e.borrada_en is null and i.estado = 'enviado'
       order by i.evaluacion_id, i.membresia_id, i.nota desc nulls last, i.enviado_en desc, i.id
    ), examen as (
      select coalesce(nullif(btrim(p.tema), ''), 'Sin tema') as tema,
             count(*) as total, count(*) filter (where r.es_correcta) as aciertos
        from mejores mj
        join public.evaluacion_pregunta ep on ep.evaluacion_id = mj.evaluacion_id and ep.universidad_id = c.universidad_id and ep.tipo <> 'ensayo'
        left join public.respuesta r on r.intento_id = mj.intento_id and r.evaluacion_pregunta_id = ep.id and r.universidad_id = c.universidad_id
        left join public.pregunta p on p.id = ep.pregunta_origen_id and p.universidad_id = c.universidad_id
       group by 1
    ), practica as (
      select coalesce(nullif(btrim(pr.tema), ''), 'Sin tema') as tema,
             count(*) as total, count(*) filter (where pr.es_correcta) as aciertos
        from public.practica_respuesta pr
        join public.practica_sesion ps on ps.id = pr.sesion_id and ps.universidad_id = pr.universidad_id
        join public.matricula m on m.membresia_id = ps.membresia_id and m.universidad_id = ps.universidad_id
             and m.curso_id = c.id and m.estado = 'activa'
       where ps.curso_id = c.id and ps.universidad_id = c.universidad_id
       group by 1
    )
    select jsonb_agg(jsonb_build_object('tema', x.tema, 'fuente', x.fuente, 'total', x.total, 'aciertos', x.aciertos) order by x.tema, x.fuente)
      from (select tema, 'examen' as fuente, total, aciertos from examen
            union all
            select tema, 'practica', total, aciertos from practica) x
  ), '[]'::jsonb);
end;
$$;

create function public.analitica_riesgo(p_curso uuid, p_umbral numeric default 50) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c public.curso;
begin
  select * into c from public.curso where id = p_curso;
  if not found or c.universidad_id not in (select public.mis_universidades()) then
    raise exception 'No autorizado';
  end if;
  if p_umbral is null or p_umbral < 0 or p_umbral > 100 then raise exception 'El umbral debe estar entre 0 y 100'; end if;

  return (
    with evs as (
      select e.id, e.tipo, e.nota_maxima, e.cierra_en,
             (e.estado = 'cerrada' or (e.cierra_en is not null and e.cierra_en < now())) as cerrada
        from public.evaluacion e
       where e.curso_id = c.id and e.universidad_id = c.universidad_id and e.borrada_en is null and e.estado in ('publicada', 'cerrada')
    ), est as (
      select me.id as mid, me.nombre
        from public.matricula m
        join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
       where m.curso_id = c.id and m.universidad_id = c.universidad_id and m.estado = 'activa'
    ), celdas as (
      select est.mid, evs.id as eid, evs.nota_maxima, evs.cierra_en, evs.cerrada,
             case when evs.tipo = 'examen' then
                    (select max(i.nota) from public.intento_examen i
                      where i.evaluacion_id = evs.id and i.membresia_id = est.mid and i.universidad_id = c.universidad_id
                        and i.estado = 'enviado' and i.pendientes = 0)
                  else
                    (select en.nota from public.entrega en
                      where en.evaluacion_id = evs.id and en.membresia_id = est.mid and en.universidad_id = c.universidad_id)
             end as nota,
             case when evs.tipo = 'examen' then
                    exists (select 1 from public.intento_examen i
                             where i.evaluacion_id = evs.id and i.membresia_id = est.mid and i.universidad_id = c.universidad_id)
                  else
                    exists (select 1 from public.entrega en
                              join public.entrega_archivo a on a.entrega_id = en.id and a.universidad_id = en.universidad_id and a.estado = 'subido'
                             where en.evaluacion_id = evs.id and en.membresia_id = est.mid and en.universidad_id = c.universidad_id)
             end as participo
        from est cross join evs
    ), con_nota as (
      select mid, 100.0 * nota / nota_maxima as pct,
             row_number() over (partition by mid order by cierra_en desc nulls last, eid) as rn
        from celdas where nota is not null and nota_maxima > 0
    ), por_est as (
      select est.mid, est.nombre,
             (select count(*) from con_nota cn where cn.mid = est.mid)::int as calificadas,
             (select round(avg(cn.pct), 1) from con_nota cn where cn.mid = est.mid) as promedio,
             (select count(*) from celdas ce where ce.mid = est.mid and ce.cerrada and not ce.participo)::int as faltantes,
             (select round(cn.pct, 1) from con_nota cn where cn.mid = est.mid and cn.rn = 1) as ultima,
             (select round(cn.pct, 1) from con_nota cn where cn.mid = est.mid and cn.rn = 2) as penultima
        from est
    ), senales as (
      select p.*,
             (p.calificadas > 0 and p.promedio < p_umbral) as s_promedio,
             (p.faltantes >= 1) as s_faltantes,
             (p.ultima is not null and p.penultima is not null and p.penultima - p.ultima >= 20) as s_caida
        from por_est p
    )
    select jsonb_build_object(
      'evaluaciones', (select count(*) from evs),
      'estudiantes', coalesce(jsonb_agg(jsonb_build_object(
          'membresia_id', s.mid, 'nombre', s.nombre, 'calificadas', s.calificadas, 'promedio', s.promedio,
          'faltantes', s.faltantes, 'ultima', s.ultima, 'penultima', s.penultima,
          'razones', to_jsonb(array_remove(array[
              case when s.s_promedio then 'promedio_bajo' end,
              case when s.s_faltantes then 'sin_presentar' end,
              case when s.s_caida then 'caida' end], null)),
          'nivel', case when (s.s_promedio::int + s.s_faltantes::int + s.s_caida::int) >= 2 or s.faltantes >= 2 then 'alto'
                        when (s.s_promedio::int + s.s_faltantes::int + s.s_caida::int) = 1 then 'medio'
                        else 'ninguno' end
        ) order by s.nombre), '[]'::jsonb))
      from senales s
  );
end;
$$;

revoke all on function public.analitica_temas(uuid), public.analitica_riesgo(uuid, numeric) from public, anon;
grant execute on function public.analitica_temas(uuid), public.analitica_riesgo(uuid, numeric) to authenticated, service_role;
