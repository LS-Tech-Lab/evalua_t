-- Pruebas de la migración 0026: preguntas con IA.
-- Uso (después de las migraciones 0001 a 0026, desde la raíz del proyecto): psql -v ON_ERROR_STOP=1 -f supabase/tests/ia_preguntas.sql
begin;

create function pg_temp.debe_fallar(p_nombre text, p_sql text, p_patron text default '%') returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm ilike p_patron then
      raise notice 'OK  % (falló como debe: %)', p_nombre, left(sqlerrm, 70);
      return;
    end if;
    raise exception 'FALLO: "%" falló por otra razón: % (esperaba %)', p_nombre, sqlerrm, p_patron;
  end;
  raise exception 'FALLO: "%" debía fallar y no falló', p_nombre;
end $$;
create function pg_temp.val(p_sql text) returns text language plpgsql as $$
declare r text; begin execute p_sql into r; return r; end $$;
create function pg_temp.eq(p_nombre text, p_sql text, p_esperado text) returns void language plpgsql as $$
declare r text := pg_temp.val(p_sql);
begin
  if r is distinct from p_esperado then raise exception 'FALLO: % (esperado %, real %)', p_nombre, p_esperado, r; end if;
  raise notice 'OK  % = %', p_nombre, r;
end $$;
create function pg_temp.ok(p_nombre text, p_sql text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise notice 'OK  %', p_nombre;
exception when others then
  raise exception 'FALLO: "%" no debía fallar: %', p_nombre, sqlerrm;
end $$;

create temp table ids (k text primary key, v uuid);

-- ---------- datos base ----------
grant select on ids to public;

insert into public.universidad (id, nombre, sigla) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Universidad B', 'UB');
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001'), ('d2000000-0000-0000-0000-000000000002');
insert into public.docente (id, nombre, correo) values
  ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com'),
  ('d2000000-0000-0000-0000-000000000002', 'Docente Dos', 'dos@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'BD', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B', 'BD', '2026-2');

-- ---------- iniciar trabajo ----------
select public.ia_iniciar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
  'tema1.pdf', 'mixto', 5, 'Claves', 'simulado', 'simulado', 5, 10) as t1 \gset
select pg_temp.eq('trabajo creado en procesando', format($q$select estado from public.ia_trabajo where id = %L$q$, :'t1'), 'procesando');
select pg_temp.eq('auditoría de inicio', $q$select count(*)::text from public.registro_auditoria where accion = 'ia_generar_inicio'$q$, '1');
select pg_temp.debe_fallar('segundo trabajo mientras hay uno en curso',
  $q$select public.ia_iniciar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'x.pdf', 'mixto', 5, null, 'simulado', 'simulado', 5, 10)$q$, '%ia_en_curso%');
select pg_temp.debe_fallar('curso de otra universidad',
  $q$select public.ia_iniciar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-00000000000b', 'x.pdf', 'mixto', 5, null, 'simulado', 'simulado', 5, 10)$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('docente de otra universidad',
  $q$select public.ia_iniciar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000002', 'ca000000-0000-0000-0000-00000000000a', 'x.pdf', 'mixto', 5, null, 'simulado', 'simulado', 5, 10)$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('cantidad fuera de rango',
  $q$select public.ia_iniciar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'x.pdf', 'mixto', 21, null, 'simulado', 'simulado', 5, 10)$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('tipo inválido',
  $q$select public.ia_iniciar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'x.pdf', 'ensayo', 5, null, 'simulado', 'simulado', 5, 10)$q$, '%datos_invalidos%');

-- ---------- guardar resultado: 1 buena de cada tipo + 2 malas ----------
select public.ia_guardar_resultado('aaaaaaaa-0000-0000-0000-000000000001', :'t1', $j$[
  {"tipo":"opcion_multiple","enunciado":"¿Qué es una clave primaria?","tema":"Claves","dificultad":"facil","fuente":"pág. 2",
   "opciones":[{"id":"a","texto":"Identifica una fila","correcta":true},{"id":"b","texto":"Un índice","correcta":false},{"id":"c","texto":"Una vista","correcta":false}],"respuestas_aceptadas":[]},
  {"tipo":"verdadero_falso","enunciado":"Una clave foránea referencia otra tabla.","opciones":[{"id":"v","texto":"Verdadero","correcta":true},{"id":"f","texto":"Falso","correcta":false}]},
  {"tipo":"respuesta_corta","enunciado":"Siglas de Structured Query Language","opciones":[],"respuestas_aceptadas":["SQL"]},
  {"tipo":"opcion_multiple","enunciado":"Sin correcta","opciones":[{"id":"a","texto":"x","correcta":false},{"id":"b","texto":"y","correcta":false}]},
  {"tipo":"ensayo","enunciado":"No se permite ensayo","opciones":[]}
]$j$::jsonb, 1, 1200, 800, 0.0123) as r \gset
select pg_temp.eq('resultado: generadas', format($q$select (%L::jsonb ->> 'generadas')$q$, :'r'), '3');
select pg_temp.eq('resultado: rechazadas (2 por la base + 1 del servidor)', format($q$select (%L::jsonb ->> 'rechazadas')$q$, :'r'), '3');
select pg_temp.eq('trabajo listo con costo', format($q$select estado || '/' || costo_usd || '/' || tokens_entrada from public.ia_trabajo where id = %L$q$, :'t1'), 'listo/0.0123/1200');
select pg_temp.eq('borradores pendientes', $q$select count(*)::text from public.pregunta_ia where estado = 'pendiente'$q$, '3');
select pg_temp.debe_fallar('no se guarda dos veces el mismo trabajo',
  format($q$select public.ia_guardar_resultado('aaaaaaaa-0000-0000-0000-000000000001', %L, '[]'::jsonb, 0, 0, 0, 0)$q$, :'t1'), '%ia_trabajo_invalido%');
select pg_temp.eq('la IA no escribió en el banco', $q$select count(*)::text from public.pregunta$q$, '0');

-- ---------- fallar ----------
select public.ia_iniciar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'b.pdf', 'opcion_multiple', 3, null, 'gemini', 'gemini-2.5-flash', 5, 10) as t2 \gset
select public.ia_fallar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', :'t2', 'El proveedor no respondió', 100, 0, 0.001);
select pg_temp.eq('trabajo en error', format($q$select estado || '/' || error from public.ia_trabajo where id = %L$q$, :'t2'), 'error/El proveedor no respondió');
select public.ia_fallar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', :'t2', 'otra vez', 0, 0, 0);
select pg_temp.eq('fallar dos veces no cambia nada', format($q$select error from public.ia_trabajo where id = %L$q$, :'t2'), 'El proveedor no respondió');

-- ---------- límites ----------
select public.ia_iniciar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'c.pdf', 'mixto', 3, null, 'simulado', 'simulado', 5, 10) as t3 \gset
select pg_temp.debe_fallar('tope diario (3 trabajos hoy, máximo 3)',
  format($q$select public.ia_iniciar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'd.pdf', 'mixto', 3, null, 'simulado', 'simulado', 5, 3)$q$), '%ia_en_curso%');
select public.ia_fallar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', :'t3', 'cerrado', 0, 0, 0);
select pg_temp.debe_fallar('tope diario real',
  $q$select public.ia_iniciar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'd.pdf', 'mixto', 3, null, 'simulado', 'simulado', 5, 3)$q$, '%ia_limite_diario%');
select pg_temp.debe_fallar('tope mensual (gastó 0.0123+0.001, tope 0.01)',
  $q$select public.ia_iniciar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'd.pdf', 'mixto', 3, null, 'simulado', 'simulado', 0.01, 10)$q$, '%ia_tope_mensual%');

-- Un trabajo colgado más de 10 minutos se cierra solo y deja iniciar otro.
select public.ia_iniciar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'e.pdf', 'mixto', 3, null, 'simulado', 'simulado', 5, 10) as t4 \gset
update public.ia_trabajo set creado_en = now() - interval '11 minutes' where id = :'t4';
select pg_temp.ok('trabajo colgado no bloquea',
  $q$select public.ia_iniciar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'f.pdf', 'mixto', 3, null, 'simulado', 'simulado', 5, 10)$q$);
select pg_temp.eq('el colgado quedó en error', format($q$select estado from public.ia_trabajo where id = %L$q$, :'t4'), 'error');

-- ---------- revisión del docente ----------
insert into ids select 'p_om', id from public.pregunta_ia where tipo = 'opcion_multiple';
insert into ids select 'p_vf', id from public.pregunta_ia where tipo = 'verdadero_falso';
insert into ids select 'p_rc', id from public.pregunta_ia where tipo = 'respuesta_corta';
select v as p_om from ids where k = 'p_om' \gset
select v as p_vf from ids where k = 'p_vf' \gset
select v as p_rc from ids where k = 'p_rc' \gset

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);
select pg_temp.eq('el docente ve sus borradores', $q$select count(*)::text from public.pregunta_ia$q$, '3');
select pg_temp.eq('uso del mes', $q$select (public.ia_uso_mes() ->> 'trabajos_24h')$q$, '5');
select pg_temp.ok('editar enunciado y opciones', format($q$select public.ia_editar(%L, '{"enunciado":"¿Qué es una PK?","puntaje":2,"opciones":[{"id":"a","texto":"Identifica una fila","correcta":true},{"id":"b","texto":"Un índice","correcta":false}]}'::jsonb)$q$, :'p_om'));
select pg_temp.eq('edición guardada', format($q$select enunciado || '/' || puntaje || '/' || jsonb_array_length(opciones) from public.pregunta_ia where id = %L$q$, :'p_om'), '¿Qué es una PK?/2.00/2');
select pg_temp.debe_fallar('editar con dos correctas',
  format($q$select public.ia_editar(%L, '{"opciones":[{"id":"a","texto":"x","correcta":true},{"id":"b","texto":"y","correcta":true}]}'::jsonb)$q$, :'p_om'), '%exactamente una%');
select pg_temp.debe_fallar('editar con enunciado vacío',
  format($q$select public.ia_editar(%L, '{"enunciado":"  "}'::jsonb)$q$, :'p_om'), '%enunciado%');
select pg_temp.ok('aceptar', format($q$select public.ia_aceptar(%L)$q$, :'p_om'));
select pg_temp.eq('pregunta en el banco, sin práctica', $q$select count(*)::text from public.pregunta where enunciado = '¿Qué es una PK?' and para_practica = false and tema = 'Claves'$q$, '1');
select pg_temp.eq('borrador aceptado con enlace', format($q$select estado || '/' || (pregunta_id is not null) from public.pregunta_ia where id = %L$q$, :'p_om'), 'aceptada/true');
select pg_temp.debe_fallar('aceptar dos veces', format($q$select public.ia_aceptar(%L)$q$, :'p_om'), '%ia_ya_revisada%');
select pg_temp.debe_fallar('editar una ya aceptada', format($q$select public.ia_editar(%L, '{"enunciado":"x"}'::jsonb)$q$, :'p_om'), '%ia_ya_revisada%');
select pg_temp.ok('descartar', format($q$select public.ia_descartar(%L)$q$, :'p_vf'));
select pg_temp.debe_fallar('descartar dos veces', format($q$select public.ia_descartar(%L)$q$, :'p_vf'), '%ia_ya_revisada%');
select pg_temp.ok('aceptar respuesta corta', format($q$select public.ia_aceptar(%L)$q$, :'p_rc'));

-- Otro docente no ve ni toca nada.
select set_config('request.jwt.claims', '{"sub":"d2000000-0000-0000-0000-000000000002","aal":"aal2","role":"authenticated"}', true);
select pg_temp.eq('otro docente no ve borradores', $q$select count(*)::text from public.pregunta_ia$q$, '0');
select pg_temp.eq('otro docente no ve trabajos', $q$select count(*)::text from public.ia_trabajo$q$, '0');
select pg_temp.eq('otro docente: uso en cero', $q$select (public.ia_uso_mes() ->> 'trabajos_24h')$q$, '0');
select pg_temp.debe_fallar('otro docente no puede aceptar', format($q$select public.ia_aceptar(%L)$q$, :'p_vf'), '%No autorizado%');
-- Sin 2FA no se puede.
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal1","role":"authenticated"}', true);
select pg_temp.eq('sin 2FA no ve nada', $q$select count(*)::text from public.pregunta_ia$q$, '0');
select pg_temp.debe_fallar('sin 2FA no puede descartar', format($q$select public.ia_descartar(%L)$q$, :'p_vf'), '%No autorizado%');
-- Anónimo y el docente no pueden usar las funciones del servidor.
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);
select pg_temp.debe_fallar('docente no llama a ia_iniciar_trabajo',
  $q$select public.ia_iniciar_trabajo('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'x.pdf', 'mixto', 3, null, 'simulado', 'simulado', 5, 10)$q$, '%permission denied%');
select pg_temp.debe_fallar('docente no escribe directo', $q$insert into public.ia_trabajo (universidad_id, curso_id, creado_por, archivo_nombre, tipo, cantidad, proveedor, modelo) values ('aaaaaaaa-0000-0000-0000-000000000001','ca000000-0000-0000-0000-00000000000a','d1000000-0000-0000-0000-000000000001','x','mixto',1,'simulado','s')$q$, '%permission denied%');
set local role anon;
select pg_temp.debe_fallar('anon no llama a ia_aceptar', format($q$select public.ia_aceptar(%L)$q$, :'p_vf'), '%permission denied%');
reset role;

select pg_temp.eq('auditoría de revisión', $q$select count(*)::text from public.registro_auditoria where accion in ('ia_aceptar', 'ia_descartar')$q$, '3');
rollback;
