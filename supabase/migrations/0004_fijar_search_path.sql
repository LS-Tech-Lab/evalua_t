-- Endurece las funciones puras y de trigger: fija su search_path (aviso del linter de Supabase).
alter function public.auditoria_inmutable() set search_path = public;
alter function public.norm_texto(text) set search_path = public;
alter function public.validar_contenido_pregunta(text, jsonb, text[]) set search_path = public;
alter function public.tocar_actualizado() set search_path = public;
alter function public.validar_pregunta() set search_path = public;
