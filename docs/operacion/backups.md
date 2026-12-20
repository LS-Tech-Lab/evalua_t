# Respaldos y recuperación (A07)

## Punto de partida (20/12/2026)
La organización de Supabase está en el **plan gratuito**. Ese plan **no hace respaldos descargables** ni recuperación a un punto en el tiempo. Si la base se daña o se borra por error, hoy no habría de dónde recuperarla salvo un respaldo que hagas tú. Por eso este documento es un procedimiento manual.
(Pasar al plan Pro cambia esto: respaldos diarios automáticos. Es una decisión de costo del dueño.)

## Qué hay que guardar
| Qué | Dónde está | Cómo se respalda |
|---|---|---|
| Datos (tablas, notas, auditoría) | Postgres de Supabase | `pg_dump` (abajo) |
| Archivos de entregas y clases | Storage: buckets `entregas` y `clases` | **No van en el `pg_dump`**. Descargarlos aparte (panel de Supabase → Storage, o `supabase storage cp`) |
| Código y migraciones | GitHub | Ya está; es la fuente para reconstruir el esquema |
| Secretos (`CEDULA_KEY`, `PEPPER`, `CLASES_SECRETO`, `IP_SECRETO`, llaves de IA) | Supabase y Vercel | Guardarlos en un gestor de contraseñas. **Sin `CEDULA_KEY` y `PEPPER` las cédulas guardadas no se pueden usar**: perder un respaldo con ellos pero sin las llaves lo deja inútil |

## Cada cuánto
- Antes de cualquier migración grande o borrado definitivo.
- Al cerrar cada evaluación importante y al publicar notas.
- Como mínimo, una vez por mes.

## Cómo hacerlo (en tu computadora, no en el chat)
1. Copia la cadena de conexión: Supabase → Project Settings → Database → Connection string. **No la pegues en el chat ni la subas al repositorio.**
2. Con `pg_dump` instalado:
   ```
   pg_dump "<cadena de conexión>" --no-owner --format=custom --schema=public --schema=storage -f respaldo-AAAA-MM-DD.dump
   ```
3. Guarda el archivo **fuera del repositorio**, cifrado (contiene cédulas cifradas, nombres y notas) y en dos lugares (por ejemplo disco externo y almacenamiento en la nube privado).
4. Descarga también los archivos de Storage.
5. Anota la fecha en un cuaderno de respaldos.

## Prueba de restauración (obligatoria al menos una vez)
Un respaldo que nunca se restauró no es un respaldo.
1. Crea un Postgres local vacío (ver `docs/testing.md`).
2. `pg_restore --no-owner -d <base local> respaldo-AAAA-MM-DD.dump`
3. Ejecuta `scripts/salud.sql` y comprueba que todas las filas den `true`, y cuenta filas de `estudiante`, `intento_examen` y `registro_auditoria` contra lo que ves en producción.
4. Borra la base local y el archivo si son de prueba.

## Si algo sale mal
- **Se borró algo por error:** no sigas operando. Restaura el respaldo en una base aparte, saca de ahí solo lo perdido y vuélvelo a insertar. La auditoría es de solo inserción y ayuda a saber qué pasó y cuándo.
- **El proyecto está pausado:** el plan gratuito pausa proyectos tras una semana sin actividad. Se reactiva desde el panel de Supabase (los datos se conservan). Antes de un examen, entra al sitio unos días antes.
- **Se filtró una llave:** ver `docs/seguridad/` (secretos y rotación).

## Pendiente (decisión del dueño)
- Pasar a Pro (respaldos diarios) o mantener este procedimiento manual.
- Hacer la primera prueba de restauración y marcarla en `docs/verificacion-manual.md` (fila 16).
