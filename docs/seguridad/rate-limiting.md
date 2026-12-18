# Límites de intentos y bloqueos

Todo lo de este documento está **implementado**; se comprobó leyendo las migraciones y las funciones (dic 2026). Los números salen del código, no de memoria.

## Resumen

| Mecanismo | Dónde | Límite | Efecto |
|---|---|---|---|
| Tope por IP en el ingreso | `estudiante-auth` → tabla `intento_ingreso` | 60 intentos por IP cada 10 min | 429 «Demasiados intentos» |
| Tope para cédulas inexistentes | `estudiante-auth` → `intento_ingreso` con `ip = 'u:global'` | 120 por minuto, en total | 429 |
| Bloqueo por estudiante + red | SQL `registrar_fallo_ingreso` / `ingreso_bloqueado` (0011, ajustada en 0030) → tabla `ingreso_fallo` | 5 fallos seguidos desde una misma red | Bloquea a ese estudiante **solo desde esa red** por 15 min |
| Bloqueo general del estudiante | las mismas funciones → `estudiante.bloqueado_hasta` | 25 fallos en 15 min desde cualquier red | Bloquea al estudiante 15 min, salvo desde una red donde ya entró bien en los últimos 30 días (0030) |
| Tope en la verificación pública | `verificar-publico` → `intento_ingreso` con prefijo `v:` | 30 consultas por IP cada 10 min | 429 |
| Salidas de la página en el examen | SQL `registrar_salida` (0010, 0011) | 1 salida justificada; la 2ª bloquea el intento | El docente lo desbloquea; el contador no se reinicia |
| IA de preguntas | `ia-preguntas` + SQL `ia_iniciar_trabajo` (0026) | 1 trabajo a la vez, `IA_MAX_POR_DIA`, `IA_TOPE_MENSUAL_USD` | 409 / 429 |
| Tamaño de cuerpo | `_shared/comun.ts` | 300 000 bytes (400 000 en el proxy de Vercel) | 413 |
| Sesión del estudiante | `validar_sesion_estudiante` | Vence a las 8 h o a los 30 min sin actividad | 401 |

## Cómo funciona el ingreso del estudiante

En cada `/login` (`supabase/functions/estudiante-auth/index.ts`), en este orden:

1. Se toma la IP con `ipDe()` (ver «Qué IP se usa»).
2. **Tope por IP:** cuenta filas de `intento_ingreso` de esa IP en los últimos 10 min; si hay 60 o más, 429. Después inserta el intento. Con probabilidad 2 % borra los de más de 24 h (así la tabla no crece).
3. Si la cédula no es válida o no existe: **tope para cédulas inexistentes** (120 por minuto en el cubo `u:global`) y el mismo error genérico de siempre. Este tope protege el gasto de Argon2 cuando alguien inventa IPs llamando directo a la función; no cuenta los intentos de estudiantes reales, así nadie puede dejar fuera a todos.
4. Si existe: `ingreso_bloqueado(estudiante, ip)`. Si está bloqueado, mismo error genérico (no se dice que hay bloqueo).
5. Se verifica el código. Si falla: `registrar_fallo_ingreso(estudiante, ip)` y se anota `ingreso_fallido` o `ingreso_bloqueado` en la auditoría.
6. Si acierta: se crea la sesión. El ingreso correcto limpia la cuenta de esa red (migración 0011).

### Tablas y funciones

| Objeto | Archivo | Para qué |
|---|---|---|
| `intento_ingreso (ip, creado_en)` | `0001`, índice por fecha en `0030` | Contadores por IP (ingreso, `u:global`, `v:` de verificación) |
| `ingreso_fallo (estudiante_id, ip, fallos, total, ultimo_en, bloqueado_hasta)` | `0011` | Fallos por estudiante y red |
| `estudiante.bloqueado_hasta` | `0001` | Bloqueo general |
| `registrar_fallo_ingreso(uuid, text)` | `0011` | Suma el fallo; bloquea a los 5 por red o a los 25 en total |
| `ingreso_bloqueado(uuid, text)` | `0011`, **vigente: `0030`** | ¿Bloqueado desde esta red? |
| `desbloquear_estudiante(...)` | `0002`, `0011` | El docente quita todos los bloqueos (acción `desbloquear` de `admin-estudiantes`) |

Todas están revocadas a `public/anon/authenticated` y concedidas solo a `service_role`; las tablas no tienen políticas para clientes.

## Qué IP se usa

`ipDe()` → `resolverIp()` en `supabase/functions/_shared/ip.ts`:

- **Con `IP_SECRETO` puesto en Supabase:** solo vale la IP que `api/proxy.ts` (Vercel) firmó con HMAC (vigencia 120 s). Una llamada directa a la función cae en un único cubo, `directa`, que no se puede falsear.
- **Sin `IP_SECRETO`:** se confía en `x-forwarded-for` (modo anterior; falseable si se llama directo).

Orden de activación y reversa: `docs/IP_REAL.md`.

## Parámetros configurables

Casi todos son **constantes en el código o la SQL**; cambiarlos exige editar y redesplegar (o una migración nueva).

| Parámetro | Valor | Dónde cambiarlo |
|---|---|---|
| `MAX_POR_IP` (ingreso) | 60 / 10 min | `estudiante-auth/index.ts` |
| `MAX_DESCONOCIDOS_POR_MIN` | 120 / min | `estudiante-auth/index.ts` |
| `MAX_POR_IP` (verificación) | 30 / 10 min | `verificar-publico/index.ts` |
| Fallos por red / duración | 5 / 15 min | `registrar_fallo_ingreso` (nueva migración) |
| Tope general / ventana | 25 / 15 min | `registrar_fallo_ingreso` (nueva migración) |
| Excepción por red conocida | 30 días | `ingreso_bloqueado` (nueva migración) |
| Vida de sesión | 8 h (`HORAS`) / 30 min inactiva | `estudiante-auth` y `validar_sesion_estudiante` |
| Secretos con efecto | `IP_SECRETO`, `IA_MAX_POR_DIA`, `IA_TOPE_MENSUAL_USD` | Secretos de Supabase / Vercel |

## Cómo probarlos

**Automático (SQL):**

```bash
npm run test:sql:ci        # ver docs/testing.md
```

- `supabase/tests/ingreso_red.sql`: 5 fallos bloquean solo desde esa red, otra red y otro estudiante no se afectan, el acierto limpia la red, el tope general de 25, el desbloqueo del docente.
- `supabase/tests/ingreso_general.sql`: la excepción de 30 días (0030).
- `supabase/tests/hito6.sql`: salidas del examen y bloqueo del intento.
- `supabase/tests/ia_preguntas.sql` y `npm run test:ia`: límites de la IA.
- `npm run test:ip`: firma de IP, rechazo de firmas malas y el proxy.

**Manual (solo contra un proyecto de pruebas, con estudiantes de prueba):**

1. 5 ingresos seguidos con un código malo para el mismo estudiante desde la misma red; en el 6.º, **aunque uses el código bueno**, debe seguir dando «Cédula o código incorrectos». Tras 15 min vuelve a funcionar, y desde otra red (por ejemplo, datos del celular) entra normal.
2. Repetir 61 veces el login desde una misma IP: el intento 61 responde 429.
3. `select ip, count(*) from intento_ingreso where creado_en > now() - interval '10 minutes' group by 1;` muestra los cubos.

## Limitaciones conocidas

- **Sin pruebas automáticas** de los topes que viven en las Edge Functions (60/10 min, 120/min, 30/10 min): Deno no está en el CI. Seguimiento: pruebas con `deno test` y un cliente falso.
- **No hay tope global de intentos reales**, a propósito: permitiría a cualquiera bloquear el ingreso de todos (ver `docs/DESPLIEGUE_AUDITORIA.md`).
- **Redes compartidas:** un salón completo sale por la misma IP; por eso el tope por IP es de 60 y el bloqueo es por estudiante + red, no por red.
- **`clase-archivo` y `estudiante-examen`** no tienen tope propio: la primera se protege con un pase firmado y la segunda con sesión. Seguimiento: valorar un tope por sesión.
- **Cédula conocida, clave temporal débil:** hasta el primer ingreso, los 4 últimos dígitos se deducen de la cédula; los topes frenan la fuerza bruta pero no esto. Decisión pendiente del propietario.
- **Limpieza:** `intento_ingreso` se depura cuando alguien hace `/login` (2 % de las veces, lo de más de 24 h) y, además, **cada día** con `depurar_ips_ingreso()` (0037, pg_cron), que también pone en nulo la IP de sesiones de más de 31 días y borra `ingreso_fallo` de más de 7 días que no estén bloqueando. Detalle y plazos en `docs/auditoria.md`.
- **Sin avisos automáticos:** los bloqueos quedan en la auditoría (`ingreso_bloqueado`), pero nadie recibe un mensaje. Se revisan con las consultas de abajo (una vez por semana, o antes de un examen).

## Revisar si alguien está probando claves

Ejecútalas en el editor SQL de Supabase (solo leen). Las IP de la auditoría están recortadas (`a.b.c.0`): sirven para ver «la misma red», no una persona.

```sql
-- 1) Bloqueos y fallos por día (últimos 14 días). Un día con muchos bloqueos merece mirarse.
select date_trunc('day', creado_en at time zone 'America/Caracas')::date as dia,
       count(*) filter (where accion = 'ingreso_fallido')  as fallos,
       count(*) filter (where accion = 'ingreso_bloqueado') as bloqueos
  from public.registro_auditoria
 where accion in ('ingreso_fallido', 'ingreso_bloqueado') and creado_en > now() - interval '14 days'
 group by 1 order by 1 desc;

-- 2) Redes con muchos fallos en las últimas 24 h (10 o más = sospechoso; un salón entero puede dar varios sin mala intención).
select ip as red, count(*) as fallos, count(distinct entidad_id) as membresias_distintas
  from public.registro_auditoria
 where accion in ('ingreso_fallido', 'ingreso_bloqueado') and creado_en > now() - interval '24 hours'
 group by ip having count(*) >= 10 order by fallos desc;

-- 3) Membresías (estudiantes) con más fallos esta semana (alguien probando una sola cédula).
select entidad_id as membresia, count(*) as fallos, count(distinct ip) as redes
  from public.registro_auditoria
 where accion in ('ingreso_fallido', 'ingreso_bloqueado') and creado_en > now() - interval '7 days'
 group by entidad_id having count(*) >= 8 order by fallos desc;
```

Cómo leerlas: muchos fallos de **una sola red sobre muchas membresías (estudiantes) distintas** (consulta 2) sugiere que alguien prueba cédulas; muchos fallos sobre **un solo estudiante desde varias redes** (consulta 3) sugiere que alguien intenta adivinar su código. El bloqueo por estudiante + red ya frena ambos casos; estas consultas solo avisan para que decidas (por ejemplo, regenerar el código de ese estudiante).
