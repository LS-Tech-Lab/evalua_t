-- 0038: cerrar permisos de las funciones de disparador de la auditoría (creadas en 0036 sin revoke).
-- Son funciones de tipo trigger: no se pueden llamar como RPC, pero ningún rol de la web debe poder ejecutarlas.
-- Un trigger sigue funcionando sin EXECUTE: el permiso solo se comprueba al crear el trigger, no al dispararse.
-- Reversible: grant execute on function public.<nombre>() to public;
revoke all on function public.auditoria_recortar_ip() from public, anon, authenticated;
revoke all on function public.auditoria_guardia() from public, anon, authenticated;
