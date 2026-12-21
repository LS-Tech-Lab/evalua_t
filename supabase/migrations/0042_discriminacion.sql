-- 0042: índice de discriminación por pregunta (solo lectura, solo el docente de esa universidad).
-- Compara el acierto del grupo alto (27 % con mejor resultado total) con el del grupo bajo (27 % con peor).
-- indice = %alto − %bajo, de −1 a 1. Pregunta con índice bajo o negativo: revisar enunciado o clave.
-- Reglas: solo intentos enviados; solo preguntas objetivas (no ensayo); con menos de 10 intentos no se calcula.
-- No devuelve claves ni respuestas de nadie. Aditiva: no toca tablas ni funciones existentes.

create function public.discriminacion_evaluacion(p_evaluacion uuid)
returns table (
  orden int, tipo text, intentos int, grupo int, pct_alto numeric, pct_bajo numeric, indice numeric
)
language plpgsql stable security definer set search_path = public as $$
declare
  e public.evaluacion;
  n int;
  k int;
begin
  select ev.* into e from public.evaluacion ev where ev.id = p_evaluacion and ev.tipo = 'examen';
  if not found or e.universidad_id not in (select public.mis_universidades()) then
    raise exception 'No autorizado';
  end if;

  select count(*)::int into n
    from public.intento_examen i
   where i.evaluacion_id = e.id and i.universidad_id = e.universidad_id and i.estado = 'enviado' and i.puntos_posibles > 0;
  k := greatest(1, round(n * 0.27)::int);

  return query
  with rango as (
    select i.id,
           row_number() over (order by i.puntos_obtenidos / i.puntos_posibles desc, i.id) as r
      from public.intento_examen i
     where i.evaluacion_id = e.id and i.universidad_id = e.universidad_id and i.estado = 'enviado' and i.puntos_posibles > 0
  ),
  grupos as (
    select id, case when r <= k then 'alto' when r > n - k then 'bajo' end as g from rango
  )
  select ep.orden, ep.tipo, n, k,
         case when n < 10 or ep.tipo = 'ensayo' then null
              else round(100.0 * count(r2.id) filter (where g.g = 'alto' and r2.es_correcta) / k, 1) end,
         case when n < 10 or ep.tipo = 'ensayo' then null
              else round(100.0 * count(r2.id) filter (where g.g = 'bajo' and r2.es_correcta) / k, 1) end,
         case when n < 10 or ep.tipo = 'ensayo' then null
              else round((count(r2.id) filter (where g.g = 'alto' and r2.es_correcta)
                        - count(r2.id) filter (where g.g = 'bajo' and r2.es_correcta))::numeric / k, 2) end
    from public.evaluacion_pregunta ep
    left join grupos g on g.g is not null
    left join public.respuesta r2 on r2.intento_id = g.id and r2.universidad_id = ep.universidad_id and r2.evaluacion_pregunta_id = ep.id
   where ep.evaluacion_id = e.id
   group by ep.id, ep.orden, ep.tipo
   order by ep.orden, ep.id;
end;
$$;

revoke all on function public.discriminacion_evaluacion(uuid) from public, anon, authenticated;
grant execute on function public.discriminacion_evaluacion(uuid) to authenticated, service_role;
