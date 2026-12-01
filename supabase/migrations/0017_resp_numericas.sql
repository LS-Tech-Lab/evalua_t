-- 0017 · Una fórmula puede usar la respuesta numérica de otra pregunta: ["resp","u2"].
-- Antes ["resp", clave] solo leía preguntas de opción calculada. Ahora también lee las numéricas
-- (lo que el estudiante escribió). Sirve para «arrastrar» el error: si se equivoca en u2 pero u3 es
-- coherente con su propio u2, u3 vale. Si la otra respuesta está en blanco o no es un número, la
-- pregunta que depende de ella queda incorrecta. CREATE OR REPLACE conserva los permisos.
create or replace function public.esperado_calculada(p_intento uuid, p_pregunta uuid) returns numeric
language plpgsql stable security definer set search_path = public as $$
declare
  i public.intento_examen;
  ep public.evaluacion_pregunta;
  resp jsonb := '{}'::jsonb;
  r record;
  txt text;
begin
  select * into i from public.intento_examen where id = p_intento;
  select * into ep from public.evaluacion_pregunta where id = p_pregunta and evaluacion_id = i.evaluacion_id;
  if not found or ep.calculo is null then return null; end if;
  for r in
    select q.clave, (o.value ->> 'valor')::numeric as valor
      from public.evaluacion_pregunta q
      join public.respuesta rr on rr.evaluacion_pregunta_id = q.id and rr.intento_id = p_intento
      cross join lateral jsonb_array_elements(q.opciones) o
     where q.evaluacion_id = i.evaluacion_id and q.clave is not null and q.tipo = 'calculada_opcion'
       and o.value ->> 'id' = rr.valor ->> 'opcion'
  loop
    resp := resp || jsonb_build_object(r.clave, r.valor);
  end loop;
  for r in
    select q.clave, rr.valor ->> 'texto' as texto
      from public.evaluacion_pregunta q
      join public.respuesta rr on rr.evaluacion_pregunta_id = q.id and rr.intento_id = p_intento
     where q.evaluacion_id = i.evaluacion_id and q.clave is not null and q.tipo = 'numerica'
  loop
    txt := replace(btrim(coalesce(r.texto, '')), ',', '.');
    if txt ~ '^-?[0-9]{1,12}(\.[0-9]{1,6})?$' then
      resp := resp || jsonb_build_object(r.clave, txt::numeric);
    end if;
  end loop;
  return public.eval_expr(ep.calculo -> 'expr', coalesce(i.variables -> 'vars', '{}'::jsonb), resp);
end;
$$;
