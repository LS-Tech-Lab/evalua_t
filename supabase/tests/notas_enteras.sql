-- Notas siempre enteras, con redondeo hacia arriba desde ,5 (migración 0034). Después de 0001 a 0034.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/notas_enteras.sql
begin;
create function pg_temp.eq(p_nombre text, p_sql text, p_esperado text) returns void language plpgsql as $$
declare r text;
begin execute p_sql into r;
  if r is distinct from p_esperado then raise exception 'FALLO: % (esperado %, real %)', p_nombre, p_esperado, r; end if;
  raise notice 'OK  % = %', p_nombre, r;
end $$;

-- Red de seguridad: el trigger real (public.nota_entera) redondea cualquier nota escrita directamente.
create temp table t_nota (id int, nota numeric(6,2));
create trigger t_nota_entera before insert or update of nota on t_nota for each row execute function public.nota_entera();
insert into t_nota values (1, 11.5), (2, 11.49), (3, 0.5), (4, 19.5), (5, null), (6, 16.75);
select pg_temp.eq('11,5 sube a 12', $q$select nota::text from t_nota where id = 1$q$, '12.00');
select pg_temp.eq('11,49 baja a 11', $q$select nota::text from t_nota where id = 2$q$, '11.00');
select pg_temp.eq('0,5 sube a 1', $q$select nota::text from t_nota where id = 3$q$, '1.00');
select pg_temp.eq('19,5 sube a 20', $q$select nota::text from t_nota where id = 4$q$, '20.00');
select pg_temp.eq('16,75 sube a 17', $q$select nota::text from t_nota where id = 6$q$, '17.00');
select pg_temp.eq('nula sigue nula', $q$select coalesce(nota::text, 'nula') from t_nota where id = 5$q$, 'nula');
update t_nota set nota = 14.5 where id = 5;
select pg_temp.eq('al actualizar también redondea', $q$select nota::text from t_nota where id = 5$q$, '15.00');

-- La fórmula del examen: multiplica antes de dividir, un solo redondeo (sin doble redondeo 11,496 -> 11,50 -> 12).
select pg_temp.eq('23 de 40 puntos sobre 20 = 11,5 -> 12', $q$select round(23::numeric * 20 / 40, 0)::text$q$, '12');
select pg_temp.eq('11,496 -> 11 (no 12)', $q$select round(11.496::numeric, 0)::text$q$, '11');
select pg_temp.eq('1 de 3 sobre 20 = 6,67 -> 7', $q$select round(1::numeric * 20 / 3, 0)::text$q$, '7');

-- Y el trigger existe en las dos tablas, sin permisos para el público.
select pg_temp.eq('trigger en intento_examen', $q$select count(*)::text from pg_trigger where tgname = 'intento_examen_nota_entera' and not tgisinternal$q$, '1');
select pg_temp.eq('trigger en entrega', $q$select count(*)::text from pg_trigger where tgname = 'entrega_nota_entera' and not tgisinternal$q$, '1');
select pg_temp.eq('anon no ejecuta nota_entera', $q$select has_function_privilege('anon', 'public.nota_entera()', 'execute')::text$q$, 'false');
rollback;
