-- 0039 · Reemplazar una clase desde el panel del docente
-- reemplazar_clase(): cambia el archivo de una clase ya creada por uno nuevo (subido antes al almacén `clases`) y,
-- si hace falta, su título, resumen y número de diapositivas. La clase conserva su id, su orden, si está publicada u
-- oculta y el avance de los estudiantes; el avance se ajusta al nuevo número de diapositivas (nunca queda por encima
-- del total, y quien ya había llegado hasta el nuevo final figura como que la completó). Deja constancia en la auditoría
-- (archivos, totales y título; nada más). Devuelve el nombre del archivo ANTERIOR para que la función lo quite del almacén.
-- Solo la ejecuta service_role (la función admin-evaluaciones, que antes comprueba docente + 2FA + universidad).
begin;

create function public.reemplazar_clase(
  p_universidad uuid, p_docente uuid, p_clase uuid, p_archivo text, p_titulo text, p_resumen text, p_total integer
) returns text
language plpgsql security definer set search_path = public as $$
declare
  k public.clase%rowtype;
  v_ajustados integer;
begin
  if p_archivo is null or p_archivo !~ '^[a-z0-9][a-z0-9-]{0,60}$'
     or p_titulo is null or length(btrim(p_titulo)) not between 2 and 160
     or (p_resumen is not null and length(p_resumen) > 400)
     or p_total is null or p_total not between 1 and 500 then
    raise exception 'datos_invalidos';
  end if;
  select * into k from public.clase where id = p_clase and universidad_id = p_universidad for update;
  if not found then raise exception 'clase_no_disponible'; end if;
  if not exists (select 1 from public.docente_universidad where docente_id = p_docente and universidad_id = p_universidad) then
    raise exception 'datos_invalidos: el docente no pertenece a la universidad';
  end if;
  if exists (select 1 from public.clase where curso_id = k.curso_id and archivo = p_archivo and id <> k.id) then
    raise exception 'clase_ya_existe';
  end if;

  update public.clase
     set archivo = p_archivo, titulo = btrim(p_titulo), resumen = nullif(btrim(coalesce(p_resumen, '')), ''),
         total_diapositivas = p_total
   where id = k.id and universidad_id = p_universidad;

  -- El avance sigue valiendo, pero dentro del nuevo total.
  update public.clase_avance
     set diapositiva = least(diapositiva, p_total),
         maxima      = least(maxima, p_total),
         completada  = completada or least(maxima, p_total) >= p_total
   where clase_id = k.id and universidad_id = p_universidad
     and (diapositiva > p_total or maxima > p_total or (not completada and maxima >= p_total));
  get diagnostics v_ajustados = row_count;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_docente, 'reemplazar_clase', 'clase', k.id,
          jsonb_build_object('archivo_anterior', k.archivo, 'archivo_nuevo', p_archivo,
                             'total_anterior', k.total_diapositivas, 'total_nuevo', p_total,
                             'titulo', btrim(p_titulo), 'publicada', k.publicada, 'avances_ajustados', v_ajustados));
  return k.archivo;
end;
$$;

revoke all on function public.reemplazar_clase(uuid, uuid, uuid, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.reemplazar_clase(uuid, uuid, uuid, text, text, text, integer) to service_role;

commit;
