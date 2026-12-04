-- 0019: los talleres aceptan archivos de bases de datos (DB Browser / SQLite).
-- Se redefine extension_permitida (CREATE OR REPLACE conserva los permisos):
--  * se amplía el largo máximo de la extensión de 5 a 7 letras (para .sqlite3),
--  * se añaden: db, db3, s3db, sl3, sqlite, sqlite3, sql.
create or replace function public.extension_permitida(p_nombre text) returns text
language sql immutable set search_path = public as $$
  select case when e = any (array[
                'pdf','doc','docx','xls','xlsx','ppt','pptx','odt','ods','odp','txt','csv','zip','png','jpg','jpeg',
                'db','db3','s3db','sl3','sqlite','sqlite3','sql'])
              then e end
    from (select lower(substring(p_nombre from '\.([A-Za-z0-9]{1,7})$')) as e) t;
$$;
