import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// En desarrollo, /api/estudiante/* se redirige a la función de Supabase para que la cookie
// de sesión del estudiante sea del mismo sitio que la app (igual que hace vercel.json en producción).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react()],
    // Versión publicada (primeros 7 del commit) para los reportes de error; vacía fuera de Vercel.
    define: { 'import.meta.env.VITE_VERSION': JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7)) },
    server: {
      proxy: {
        '/api/estudiante': {
          target: env.VITE_SUPABASE_URL,
          changeOrigin: true,
          rewrite: (p: string) => p.replace(/^\/api\/estudiante/, '/functions/v1/estudiante-auth'),
        },
        '/api/examen': {
          target: env.VITE_SUPABASE_URL,
          changeOrigin: true,
          rewrite: (p: string) => p.replace(/^\/api\/examen/, '/functions/v1/estudiante-examen'),
        },
      },
    },
  };
});
