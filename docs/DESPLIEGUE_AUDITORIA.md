# Despliegue de los arreglos de la auditoría (dic 2026) — migración 0030

Rama: `fix/auditoria-2026-12`. Nada de esto está aplicado en producción todavía.

## Qué cambia
| Qué | Dónde | Efecto |
|---|---|---|
| Valores guardados con `try/catch` (`localStorage`) | `RendirExamen.tsx` | El examen abre aunque el navegador bloquee el almacenamiento |
| Pantalla de error con botón «Recargar» | `ErrorPantalla.tsx`, `main.tsx` | Un fallo de pantalla ya no deja la página en blanco |
| Errores de carga del docente | `Docente.tsx` y 10 pantallas | Aviso claro en vez de lista vacía o spinner eterno |
| `react-router-dom` 6.30 → 7.18.7 | `package.json` | Corrige la redirección abierta (CVE-2025-68470 y otras) |
| CSP `connect-src` solo a `eoaezfwbsofxqccckkmd.supabase.co` | `vercel.json` | Si cambias de proyecto de Supabase, hay que cambiar esta URL |
| Bloqueo general con excepción por red conocida | migración 0030 | Un tercero no puede dejar al estudiante fuera de su red habitual |
| Tope 120/min para cédulas inexistentes | `estudiante-auth` | Limita el gasto de Argon2 con IP inventadas |
| Lectura del cuerpo con tope real de 300 000 bytes | `_shared/comun.ts` | Un envío por trozos ya no salta el límite |
| 39 índices de claves foráneas, índice por fecha, 2 políticas RLS | migración 0030 | Rendimiento (avisos del linter de Supabase) |

## Orden
1. **Respaldo** de la base (Supabase → Database → Backups).
2. Correr en local: `npm run typecheck && npm run build` y las pruebas `test:*`; las SQL, incluida `supabase/tests/ingreso_general.sql`, con Postgres limpio + `00_stub_supabase.sql` y las migraciones 0001–0030.
3. **Migración 0030** en Supabase (es repetible: se puede aplicar dos veces sin error). Crea índices normales; las tablas son pequeñas, así que el bloqueo es breve.
4. **Funciones.** `_shared/comun.ts` cambió, así que hay que volver a desplegar las **6**, cada una con su `_shared/`:
   `estudiante-auth` y `estudiante-examen` y `verificar-publico` con `--no-verify-jwt`; `admin-estudiantes`, `admin-evaluaciones` e `ia-preguntas` con JWT.
5. **Web:** PR a `main` (no subir directo) y despliegue en Vercel.
6. Prueba rápida: ingresar como estudiante, abrir una evaluación, entrar como docente y abrir una unidad curricular.

## Marcha atrás
- Web: rollback del despliegue en Vercel.
- Funciones: volver a desplegar la versión anterior (`main`).
- 0030: los índices y la política nueva no estorban. Para volver a la `ingreso_bloqueado` anterior, usar la definición de la migración 0011.

## Lo que NO se hizo (a propósito)
- **Clave temporal por cédula** (punto 1 de la auditoría): pendiente de decisión.
- **`vite` 5 → 8:** el fallo solo afecta al servidor de desarrollo; el salto de versión es grande.
- **`exceljs`** (`unzipper`, `uuid`): corre en el navegador y el fallo es de escritura de archivos en Node; riesgo práctico bajo. Cambiarlo implica una versión muy antigua.
- **Tope global de intentos de ingreso:** permitiría a cualquiera bloquear a todos los estudiantes.
- **PDF de la IA al superar el límite diario:** se sigue borrando; conservarlo dejaría archivos huérfanos en el almacenamiento.
- **3 índices sin uso:** se dejan; pueden usarse cuando crezca la base.
- **Contraseñas filtradas de Supabase Auth:** requiere plan Pro.
