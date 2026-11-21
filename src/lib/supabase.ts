import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configurado = Boolean(url && anon);

// Cliente del DOCENTE. El estudiante no usa Supabase Auth ni accede a tablas.
export const supabase = createClient(url ?? 'http://localhost', anon ?? 'sin-configurar', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
