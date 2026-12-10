-- Pruebas de la migración 0027: clases en vivo.
-- Uso (después de las migraciones 0001 a 0027, desde la raíz del proyecto): psql -v ON_ERROR_STOP=1 -f supabase/tests/clases_en_vivo.sql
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
  ('ca000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A2', 'SO', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B', 'BD', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Ana A', 'cifrada-ana', 'busq-ana', 'h', 'd1000000-0000-0000-0000-000000000001') as ana \gset

-- ---------- enlaces permitidos ----------
select pg_temp.eq('Meet válido', $q$select public.enlace_clase_valido('https://meet.google.com/abc-defg-hij')::text$q$, 'true');
select pg_temp.eq('Zoom válido', $q$select public.enlace_clase_valido('https://us02web.zoom.us/j/123456789?pwd=abc')::text$q$, 'true');
select pg_temp.eq('Jitsi válido', $q$select public.enlace_clase_valido('https://meet.jit.si/MiClaseBD')::text$q$, 'true');
select pg_temp.eq('Teams válido', $q$select public.enlace_clase_valido('https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc')::text$q$, 'true');
select pg_temp.eq('http sin s', $q$select public.enlace_clase_valido('http://meet.google.com/abc-defg-hij')::text$q$, 'false');
select pg_temp.eq('sitio ajeno', $q$select public.enlace_clase_valido('https://meet.google.com.evil.com/abc-defg-hij')::text$q$, 'false');
select pg_temp.eq('con espacios', $q$select public.enlace_clase_valido('https://meet.google.com/abc defg')::text$q$, 'false');
select pg_temp.eq('javascript:', $q$select public.enlace_clase_valido('javascript:alert(1)')::text$q$, 'false');
select pg_temp.eq('nulo', $q$select coalesce(public.enlace_clase_valido(null)::text, 'null')$q$, 'false');

-- ---------- docente ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);

select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', null,
  jsonb_build_object('titulo', 'Repaso de claves', 'descripcion', 'Traer dudas', 'inicia_en', (now() + interval '2 days')::text, 'duracion_min', 90,
                     'enlace', 'https://meet.google.com/abc-defg-hij')) as futura \gset
select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', null,
  jsonb_build_object('titulo', 'Clase en curso', 'inicia_en', (now() - interval '10 minutes')::text,
                     'enlace', 'https://meet.google.com/zzz-yyyy-xxx')) as ahora \gset
select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', null,
  jsonb_build_object('titulo', 'Por empezar', 'inicia_en', (now() + interval '10 minutes')::text,
                     'enlace', 'https://meet.google.com/aaa-bbbb-ccc')) as pronto \gset
select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', null,
  jsonb_build_object('titulo', 'Ya pasó', 'inicia_en', (now() - interval '1 day')::text,
                     'enlace', 'https://meet.google.com/ppp-qqqq-rrr')) as pasada \gset
select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', null,
  jsonb_build_object('titulo', 'Se cancela', 'inicia_en', (now() + interval '3 days')::text,
                     'enlace', 'https://meet.google.com/ccc-cccc-ccc')) as cancelar \gset
select pg_temp.eq('docente ve sus 5 clases', $q$select count(*)::text from public.clase_vivo$q$, '5');
select pg_temp.eq('duración por defecto 60', format($q$select duracion_min::text from public.clase_vivo where id = %L$q$, :'ahora'), '60');
select pg_temp.eq('auditoría de creación', $q$select count(*)::text from public.registro_auditoria where accion = 'clase_vivo_crear'$q$, '5');

select pg_temp.debe_fallar('enlace de sitio ajeno',
  $q$select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', null, '{"titulo":"x","inicia_en":"2030-01-01T10:00:00Z","enlace":"https://evil.com/meet"}'::jsonb)$q$, '%Google Meet, Zoom%');
select pg_temp.debe_fallar('sin título',
  $q$select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', null, '{"titulo":"  ","inicia_en":"2030-01-01T10:00:00Z","enlace":"https://meet.google.com/abc-defg-hij"}'::jsonb)$q$, '%título%');
select pg_temp.debe_fallar('sin fecha',
  $q$select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', null, '{"titulo":"x","enlace":"https://meet.google.com/abc-defg-hij"}'::jsonb)$q$, '%fecha%');
select pg_temp.debe_fallar('fecha inválida',
  $q$select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', null, '{"titulo":"x","inicia_en":"mañana","enlace":"https://meet.google.com/abc-defg-hij"}'::jsonb)$q$, '%fecha%');
select pg_temp.debe_fallar('duración fuera de rango',
  $q$select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', null, '{"titulo":"x","inicia_en":"2030-01-01T10:00:00Z","duracion_min":5,"enlace":"https://meet.google.com/abc-defg-hij"}'::jsonb)$q$, '%duración%');
select pg_temp.debe_fallar('grabación sin https',
  $q$select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', null, '{"titulo":"x","inicia_en":"2030-01-01T10:00:00Z","enlace":"https://meet.google.com/abc-defg-hij","grabacion_url":"ftp://x"}'::jsonb)$q$, '%grabación%');
select pg_temp.debe_fallar('curso de otra universidad',
  $q$select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-00000000000b', null, '{"titulo":"x","inicia_en":"2030-01-01T10:00:00Z","enlace":"https://meet.google.com/abc-defg-hij"}'::jsonb)$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('universidad ajena',
  $q$select public.clase_vivo_guardar('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', null, '{"titulo":"x","inicia_en":"2030-01-01T10:00:00Z","enlace":"https://meet.google.com/abc-defg-hij"}'::jsonb)$q$, '%No autorizado%');

-- editar: cambiar título y agregar grabación sin tocar lo demás
select pg_temp.ok('editar parcial', format($q$select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', %L, '{"titulo":"Ya pasó (grabada)","grabacion_url":"https://drive.google.com/file/d/abc/view"}'::jsonb)$q$, :'pasada'));
select pg_temp.eq('edición aplicada y resto intacto', format($q$select titulo || '/' || grabacion_url || '/' || enlace from public.clase_vivo where id = %L$q$, :'pasada'),
  'Ya pasó (grabada)/https://drive.google.com/file/d/abc/view/https://meet.google.com/ppp-qqqq-rrr');
select pg_temp.debe_fallar('editar clase de otro curso (id cruzado)',
  format($q$select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-0000000000a2', %L, '{"titulo":"x"}'::jsonb)$q$, :'pasada'), '%no encontrada%');

select public.clase_vivo_cancelar(:'cancelar');
select pg_temp.eq('cancelada queda archivada', format($q$select estado from public.clase_vivo where id = %L$q$, :'cancelar'), 'cancelada');
select public.clase_vivo_cancelar(:'cancelar');
select pg_temp.eq('cancelar dos veces no duplica la auditoría', $q$select count(*)::text from public.registro_auditoria where accion = 'clase_vivo_cancelar'$q$, '1');
select pg_temp.debe_fallar('editar una cancelada', format($q$select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', %L, '{"titulo":"x"}'::jsonb)$q$, :'cancelar'), '%cancelada%');

-- Otro docente y sin 2FA
select set_config('request.jwt.claims', '{"sub":"d2000000-0000-0000-0000-000000000002","aal":"aal2","role":"authenticated"}', true);
select pg_temp.eq('otro docente no ve clases', $q$select count(*)::text from public.clase_vivo$q$, '0');
select pg_temp.debe_fallar('otro docente no cancela', format($q$select public.clase_vivo_cancelar(%L)$q$, :'futura'), '%No autorizado%');
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal1","role":"authenticated"}', true);
select pg_temp.eq('sin 2FA no ve nada', $q$select count(*)::text from public.clase_vivo$q$, '0');
select pg_temp.debe_fallar('sin 2FA no crea', $q$select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', null, '{"titulo":"x","inicia_en":"2030-01-01T10:00:00Z","enlace":"https://meet.google.com/abc-defg-hij"}'::jsonb)$q$, '%No autorizado%');
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);
select pg_temp.debe_fallar('docente no escribe directo', $q$insert into public.clase_vivo (universidad_id, curso_id, titulo, inicia_en, enlace, creado_por) values ('aaaaaaaa-0000-0000-0000-000000000001','ca000000-0000-0000-0000-00000000000a','x',now(),'https://meet.google.com/abc-defg-hij','d1000000-0000-0000-0000-000000000001')$q$, '%permission denied%');
select pg_temp.debe_fallar('docente no llama a la función del estudiante', format($q$select public.clases_vivo_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a')$q$, :'ana'), '%permission denied%');
set local role anon;
select pg_temp.debe_fallar('anon no llama a guardar', $q$select public.clase_vivo_guardar('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', null, '{}'::jsonb)$q$, '%permission denied%');
reset role;

-- ---------- estudiante ----------
select pg_temp.eq('estudiante: 4 clases (la cancelada no aparece)',
  format($q$select jsonb_array_length(public.clases_vivo_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a'))::text$q$, :'ana'), '4');
select public.clases_vivo_estudiante(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a') as lista \gset
select pg_temp.eq('en curso: enlace visible', format($q$select (select e ->> 'enlace' from jsonb_array_elements(%L::jsonb) e where e ->> 'titulo' = 'Clase en curso')$q$, :'lista'), 'https://meet.google.com/zzz-yyyy-xxx');
select pg_temp.eq('por empezar (10 min): enlace visible', format($q$select (select e ->> 'puede_entrar' from jsonb_array_elements(%L::jsonb) e where e ->> 'titulo' = 'Por empezar')$q$, :'lista'), 'true');
select pg_temp.eq('futura (2 días): sin enlace', format($q$select coalesce((select e ->> 'enlace' from jsonb_array_elements(%L::jsonb) e where e ->> 'titulo' = 'Repaso de claves'), 'SIN')$q$, :'lista'), 'SIN');
select pg_temp.eq('futura: no puede entrar', format($q$select (select e ->> 'puede_entrar' from jsonb_array_elements(%L::jsonb) e where e ->> 'titulo' = 'Repaso de claves')$q$, :'lista'), 'false');
select pg_temp.eq('pasada: terminada, sin enlace, con grabación', format($q$select (e ->> 'terminada') || '/' || coalesce(e ->> 'enlace', 'SIN') || '/' || (e ->> 'grabacion_url') from jsonb_array_elements(%L::jsonb) e where e ->> 'titulo' = 'Ya pasó (grabada)'$q$, :'lista'),
  'true/SIN/https://drive.google.com/file/d/abc/view');
select pg_temp.eq('orden por fecha', format($q$select (%L::jsonb -> 0) ->> 'titulo'$q$, :'lista'), 'Ya pasó (grabada)');
select pg_temp.debe_fallar('curso de otra universidad', format($q$select public.clases_vivo_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-00000000000b')$q$, :'ana'), '%clase_no_disponible%');
select pg_temp.debe_fallar('curso donde no está matriculada', format($q$select public.clases_vivo_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-0000000000a2')$q$, :'ana'), '%clase_no_disponible%');
select pg_temp.debe_fallar('membresía inventada', $q$select public.clases_vivo_estudiante('99999999-9999-9999-9999-999999999999', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a')$q$, '%clase_no_disponible%');
-- Clase de más de 60 días: no aparece
update public.clase_vivo set inicia_en = now() - interval '70 days' where id = :'pasada';
select pg_temp.eq('clases de hace más de 60 días no se listan', format($q$select jsonb_array_length(public.clases_vivo_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a'))::text$q$, :'ana'), '3');
rollback;
