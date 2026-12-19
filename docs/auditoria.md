# Auditoría: qué se registra, cómo consultarla y cómo exportarla

Todo lo de este documento se comprobó contra las migraciones y se probó en un Postgres local (consultas, bloqueo de cambios y la vista propuesta).

## La tabla

`public.registro_auditoria` (migración `0001_hito1_base.sql`):

| Columna | Tipo | Qué guarda |
|---|---|---|
| `id` | bigint, identidad | Orden de inserción |
| `universidad_id` | uuid, puede ser nulo | Universidad del evento. Nulo solo en eventos globales |
| `actor_tipo` | `docente` \| `estudiante` \| `sistema` | Quién lo hizo |
| `actor_id` | uuid | Docente (`auth.users.id`) o membresía del estudiante; nulo si no aplica |
| `accion` | texto | Qué pasó (lista abajo) |
| `entidad`, `entidad_id` | texto, uuid | Sobre qué (`evaluacion`, `membresia`, `entrega`…) |
| `detalle` | jsonb | Datos de la acción (títulos, conteos, motivos, valores anteriores) |
| `ip` | texto | Red desde la que se hizo, **recortada** (IPv4 /24, IPv6 /48; migración 0036). Hoy solo la llenan los eventos de ingreso del estudiante. Pasados 90 días se pone en nulo |
| `creado_en` | timestamptz | Cuándo |

Índice: `(universidad_id, creado_en desc)`, ideal para las consultas por universidad y fecha.

### Es de solo inserción

- Los triggers `auditoria_sin_update` y `auditoria_sin_truncate` (función `auditoria_inmutable`) rechazan `UPDATE`, `DELETE` y `TRUNCATE`, incluso con la clave de servicio. Probado: ambos intentos fallan con «El registro de auditoría no se puede modificar ni borrar».
- **Límite:** la protección son esos triggers. Quien tenga el rol dueño de la base (`postgres`, en el panel de Supabase) podría desactivarlos. Por eso el acceso al panel de Supabase debe estar restringido y con 2FA.
- Las funciones SQL de servidor escriben con `security definer`; las funciones de Edge escriben con `auditar()` (`_shared/comun.ts`).

### Quién puede leerla

- **Docente:** política `auditoria_docente` (`select` solo): únicamente filas cuya `universidad_id` esté entre `mis_universidades()`. No ve eventos con `universidad_id` nulo ni de universidades ajenas.
- **Estudiante:** nada (no toca la base).
- **`service_role` / `postgres`** (funciones y panel SQL de Supabase): **ven todo**; la restricción por universidad la tienes que poner tú en la consulta (ejemplos abajo).
- La app **todavía no tiene una pantalla** de auditoría. Se consulta por SQL o con el cliente de Supabase.

## Qué se audita

Extraído de las migraciones y de las funciones de Edge. Las acciones son texto; esta lista es la vigente a dic 2026.

| Grupo | Acciones | Origen |
|---|---|---|
| Ingreso del estudiante | `ingreso_estudiante`, `ingreso_fallido`, `ingreso_bloqueado`, `cambiar_clave_estudiante`, `desbloquear_estudiante` | `estudiante-auth`, 0002, 0011, 0015 |
| Estudiantes y códigos | `alta_estudiante`, `matricular`, `retirar_matricula`, `regenerar_codigo`, `revocar_codigo`, `renombrar_estudiante`, `borrar_estudiante_total`, `recifrar_cedulas` (solo conteos; al rotar `CEDULA_KEY`) | 0001, 0002, 0016, 0028, 0033, `admin-estudiantes` |
| Cursos y universidades | `crear_universidad`, `borrar_curso_total` y cambios del curso (`insert_curso`, `update_curso`, `delete_curso`) | 0001, 0016, 0028 |
| Banco y evaluaciones | Cambios de preguntas y de preguntas de evaluación (formato `<operación>_<tabla>`); `publicar_evaluacion`, `archivar_evaluacion`, `borrar_evaluacion`, `fijar_habilitados` | 0001, 0003, 0014, 0021 |
| Intentos y exámenes | `iniciar_intento`, `enviar_intento`, `intento_bloqueado`, `desbloquear_intento`, `anular_intento`, `abrir_ahora`, `cerrar_ahora`, `calificar_respuesta` | 0003, 0010 |
| Talleres y notas | `entregar_archivo`, `quitar_archivo_entrega`, `calificar_entrega`, `calificar_rubrica`, `guardar_rubrica`, `anular_calificacion`, `publicar_notas`, `ocultar_notas` | 0005, 0020, 0024, 0034 |
| Mantenimiento | `anonimizar_ips` y `depurar_ips_ingreso` (solo conteos; solo si cambió algo) | 0036, 0037 |
| Reportes | `exportar_reporte` (el reporte lleva la cédula completa), `descargar_entrega`, `sellar_reporte`, `sello_historico_eval3` | `admin-evaluaciones`, 0012, 0013 |
| Clases | `crear_clase`, `borrar_clase`, `reemplazar_clase`, `clase_vivo_crear`, `clase_vivo_editar`, `clase_vivo_cancelar` | 0027, 0031, 0032, 0039 |
| IA | `ia_generar_inicio`, `ia_generar_fin`, `ia_generar_error`, `ia_aceptar`, `ia_descartar` | 0026 |

Para ver las acciones que **realmente** hay en tu base:

```sql
select accion, count(*), min(creado_en)::date as desde, max(creado_en)::date as hasta
from public.registro_auditoria
where universidad_id = '<UNIVERSIDAD_ID>'
group by accion order by count(*) desc;
```

## Consultas de ejemplo

Cambia `<UNIVERSIDAD_ID>` por el UUID de la universidad (`select id, nombre from public.universidad;`). **Siempre filtra por `universidad_id`**, también cuando uses el panel SQL de Supabase, que no aplica RLS.

**Por universidad y fecha (lo más reciente primero):**

```sql
select id, creado_en, actor_tipo, actor_id, accion, entidad, entidad_id, detalle
from public.registro_auditoria
where universidad_id = '<UNIVERSIDAD_ID>'
  and creado_en >= '2026-12-01' and creado_en < '2026-12-18'
order by creado_en desc
limit 200;
```

**Por tipo de acción:**

```sql
select creado_en, actor_id, entidad, entidad_id, detalle
from public.registro_auditoria
where universidad_id = '<UNIVERSIDAD_ID>' and accion = 'anular_intento'
order by creado_en desc;
```

**Por usuario (docente):**

```sql
select creado_en, accion, entidad, entidad_id
from public.registro_auditoria
where universidad_id = '<UNIVERSIDAD_ID>' and actor_tipo = 'docente' and actor_id = '<DOCENTE_ID>'
order by creado_en desc limit 100;
```

**Historia de un objeto (por ejemplo, una evaluación):**

```sql
select creado_en, accion, actor_tipo, detalle
from public.registro_auditoria
where universidad_id = '<UNIVERSIDAD_ID>' and entidad = 'evaluacion' and entidad_id = '<EVALUACION_ID>'
order by creado_en;
```

**Intentos de ingreso fallidos y bloqueos por red, última semana:**

```sql
select ip,
       count(*) filter (where accion = 'ingreso_fallido')  as fallidos,
       count(*) filter (where accion = 'ingreso_bloqueado') as bloqueos,
       max(creado_en) as ultimo
from public.registro_auditoria
where universidad_id = '<UNIVERSIDAD_ID>'
  and accion in ('ingreso_fallido', 'ingreso_bloqueado')
  and creado_en >= now() - interval '7 days'
group by ip order by fallidos desc;
```

**Quién descargó reportes o entregas con datos personales:**

```sql
select creado_en, actor_id, accion, entidad_id, detalle
from public.registro_auditoria
where universidad_id = '<UNIVERSIDAD_ID>' and accion in ('exportar_reporte', 'descargar_entrega')
order by creado_en desc;
```

**Desde la app o con el cliente de Supabase** (sesión del docente con 2FA; la política RLS ya limita a sus universidades):

```ts
const { data, error } = await supabase
  .from('registro_auditoria')
  .select('id, creado_en, accion, entidad, entidad_id, detalle')
  .eq('universidad_id', universidadId)
  .gte('creado_en', '2026-12-01')
  .order('creado_en', { ascending: false })
  .limit(200);
```

## Exportación segura

No existe un botón de exportación. Procedimiento recomendado:

1. **Define para qué y qué necesitas.** Universidad, rango de fechas y acciones concretas. No exportes «todo».
2. **Consulta solo las columnas necesarias.** `detalle` puede traer títulos, motivos y valores anteriores; `ip` es dato personal. Si no hacen falta, no las incluyas.
3. **Exporta a CSV desde tu equipo** (no desde el chat ni por correo). Con `psql` y una conexión a un **respaldo restaurado en un proyecto de pruebas**, o directamente con una cuenta de solo lectura:

   ```bash
   psql "$CONEXION" -c "\copy (
     select id, creado_en, actor_tipo, actor_id, accion, entidad, entidad_id, detalle
     from public.registro_auditoria
     where universidad_id = '<UNIVERSIDAD_ID>'
       and creado_en >= '2026-12-01' and creado_en < '2027-01-01'
     order by id
   ) to 'auditoria_UA_2026-12.csv' csv header"
   ```

   (`$CONEXION` es la cadena de conexión que sacas del panel de Supabase; **no la pegues en ningún archivo del repositorio**.)

4. **Protege el archivo.** Guárdalo cifrado (disco cifrado o ZIP con clave), fuera del repositorio (`.gitignore` ya excluye `respaldo_*.json` y `*.sql.bak`, pero un CSV con otro nombre no está excluido: no lo dejes dentro del proyecto). Compártelo solo con quien lo necesita y bórralo cuando termine su uso.
5. **Deja constancia de la exportación** en la propia auditoría (se puede insertar; no se puede modificar):

   ```sql
   insert into public.registro_auditoria (universidad_id, actor_tipo, accion, entidad, detalle)
   values ('<UNIVERSIDAD_ID>', 'sistema', 'exportar_auditoria', 'registro_auditoria',
           jsonb_build_object('filas', 1234, 'desde', '2026-12-01', 'hasta', '2026-12-31', 'motivo', '<para qué>'));
   ```

6. **Verifica el archivo:** cuenta las filas del CSV y compáralas con `select count(*)` de la misma consulta; guarda ese número y el hash del archivo (`sha256sum`) junto a él.

## Vista del docente sin IP (migración 0035)

Desde la migración 0035 el docente **ya no puede leer la columna `ip`**: se le quitó el permiso de lectura sobre toda la tabla y se le dio solo sobre las demás columnas. Para consultar cómodo existe la vista `auditoria_docente_v` (sin `ip`). Usa `security_invoker = true`, así que aplica las políticas de quien consulta: cada docente ve solo sus universidades, y un usuario sin vínculo ve **0 filas**. La tabla sigue siendo solo de inserción (triggers de 0001). El servidor (`service_role`) y quien administre Supabase siguen viendo la IP.

```sql
select creado_en, accion, entidad, actor_tipo from public.auditoria_docente_v
 where universidad_id = '<UNIVERSIDAD_ID>' order by creado_en desc limit 100;
```

Pruebas: `supabase/tests/auditoria_vista.sql` (aislamiento entre universidades, sin IP, sin escritura, anónimo sin acceso, inmutabilidad). La interfaz web no consulta esta tabla directamente. Requiere PostgreSQL 15 o superior. Nota: la vista **sí** muestra `detalle`, que en los cambios por trigger trae la fila completa (ver más abajo).

## Privacidad y retención

- **Qué datos personales hay:** `actor_id` (identificador, no nombre), `ip` en los eventos de ingreso y `detalle`. Las cédulas **no** se guardan en la auditoría; el borrado total guarda solo **conteos**, sin nombres (`CLAUDE.md`). Aun así, revisa `detalle` antes de compartir una exportación: en los cambios hechos por trigger (cursos, clases, preguntas) guarda **la fila completa**, o el antes y el después. Eso incluye, por ejemplo, las respuestas correctas de una pregunta del banco, y también títulos de evaluaciones y comentarios. Una exportación de auditoría **no es para estudiantes**.
- **Política de retención (decidida en 0036):**
  - **Filas de auditoría:** se conservan **como mínimo 2 años** y hoy **no se borran** (son evidencia y ocupan poco). Si la institución exige más, no se hace nada; si exige menos, se exporta y archiva por período (ver «Exportar») antes de pensar en borrar. Revisar esta decisión cada año.
  - **IP:** nunca se guarda completa. Al insertar se recorta sola (IPv4 `203.0.113.9` → `203.0.113.0`; IPv6 a /48). Además, a los **90 días** se pone en nulo con `select public.anonimizar_ips_auditoria(90);` (corre como `service_role`: desde el editor SQL de Supabase; mínimo 30 días). Desde la migración 0037 corre **sola cada día** (pg_cron, tarea `anonimizar-ips-auditoria`, 03:40 hora de Caracas); solo deja una fila `anonimizar_ips` con el conteo cuando realmente anonimizó algo. Si no hubiera `pg_cron`, se ejecuta a mano de vez en cuando (repetirlo es inofensivo).
  - **Lo único que se permite cambiar** en la tabla es esa IP, de algo a nulo, y solo desde esa función; el trigger rechaza cualquier otro UPDATE y todo DELETE/TRUNCATE (prueba: `supabase/tests/auditoria_ip.sql`).
  - **Tablas de ingreso (0037):** `sesion_estudiante`, `ingreso_fallo` e `intento_ingreso` guardan la IP completa porque los límites de ingreso la necesitan, pero solo el tiempo útil, y `depurar_ips_ingreso()` lo aplica **cada día** (tarea `depurar-ips-ingreso`, 03:30 hora de Caracas):

    | Tabla | Qué se hace | Cuándo | Por qué ese plazo |
    |---|---|---|---|
    | `sesion_estudiante.ip` | se pone en nulo (la sesión sigue) | a los 31 días | la «red conocida» del bloqueo general mira 30 días (0030) |
    | `ingreso_fallo` | se borra la fila (si no está bloqueando ahora) | a los 7 días | el bloqueo dura 15 min |
    | `intento_ingreso` | se borra | a las 24 h | los contadores miran minutos |

    También deja una fila `depurar_ips_ingreso` con conteos (sin IP), solo si cambió algo.
- **Borrados de estudiantes y cursos** (migración 0028): la auditoría de esos eventos sigue existiendo, pero sin nombres.
- **Acceso:** quien administre Supabase puede leer todo. Restringe el panel, usa 2FA y no compartas la clave de servicio.

## Tareas de seguimiento

- Revisar de vez en cuando que las tareas sigan activas: `select jobname, schedule, active from cron.job;` y los últimos resultados en `cron.job_run_details`.
- Una pantalla de auditoría para el docente, o una exportación a CSV con registro automático de la exportación.
- Alertas sobre `ingreso_bloqueado` repetidos (ver `docs/seguridad/rate-limiting.md`).
