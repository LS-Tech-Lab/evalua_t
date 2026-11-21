-- Datos iniciales: las dos universidades. Cambia los nombres por los reales.
insert into public.universidad (nombre, sigla)
values ('Universidad A', 'UNI-A'),
       ('Universidad B', 'UNI-B')
on conflict (sigla) do nothing;

-- Después de crear tu usuario en Supabase Auth (Authentication > Users),
-- vincúlalo con las universidades (ejecuta esto UNA vez, con tu id real):
--
--   select public.bootstrap_docente('00000000-0000-0000-0000-000000000000', 'Tu nombre', 'tu@correo.com');
