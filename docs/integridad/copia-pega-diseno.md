# Bloqueo de copiar y pegar (I02) y configuración por examen: IMPLEMENTADO (lote 2b, migración 0040)

**Estado:** implementado en el lote 2b con rutas nuevas `integridad` y `evento` en `estudiante-examen` (sin reemplazar la función que arma el intento). Apagado por defecto; el docente lo enciende por examen, en borrador, en «Configuración». Pruebas: `supabase/tests/copia_pega.sql` y `tests/manual/copia-pega-navegador.cjs`. Falla abierta: si la consulta de configuración falla, no se bloquea nada. Lo de abajo es el diseño original.

Queda para un lote propio (2b) porque toca la configuración del examen, la base y dos funciones. Se implementa solo con tu visto bueno y se aplica en producción solo con «aplica».

## Por qué no se hizo junto con el reporte
- Hay un disparador en `evaluacion` (0003 y 0005) que limita qué campos se pueden cambiar según el estado: una columna nueva debe entrar en esa lista.
- La configuración tiene que llegar al estudiante: la función SQL que arma el intento (0003, `aleatorio_preguntas` etc.) o una ruta nueva en `estudiante-examen`.
- Hay que guardar eventos nuevos (`copia`, `pegado`, `corte`) y la tabla `evento_intento` limita sus tipos por un `check` (se cambió igual en 0013).

## Propuesta mínima (todo apagado por defecto)
1. **Migración 0040 (aditiva; la 0039 ya la usa «reemplazar clase»):**
   - `evaluacion.bloquear_copia_pega boolean not null default false`; sumarla a la lista de campos del disparador para que solo se edite en borrador.
   - Ampliar el `check` de `evento_intento.tipo` con `copia`, `pegado`, `corte`.
   - `registrar_evento_integridad(p_membresia, p_universidad, p_intento, p_tipo)`: valida que el intento sea del estudiante y esté en curso, topa a 200 eventos por intento y guarda. Solo `service_role`.
   - `integridad_intento(p_membresia, p_universidad, p_intento)`: devuelve `{ bloquear_copia_pega }`.
2. **`estudiante-examen`:** rutas `integridad` y `evento` (la cookie decide quién es; el cliente nunca manda identidad).
3. **Pantalla del estudiante:** si está activo, bloquea `copy`, `cut`, `paste` en los campos del examen (no en el ingreso ni en la calculadora), avisa antes de empezar «en este examen no se puede copiar ni pegar» y manda el evento. Si falla la consulta de configuración, NO bloquea (falla abierto, para no dejar a nadie sin poder escribir).
4. **Docente:** interruptor en el resumen del examen (solo en borrador) y los eventos aparecen en la línea de tiempo del reporte.

## Rollback
```sql
alter table public.evaluacion drop column bloquear_copia_pega;
-- restaurar el check de evento_intento.tipo a la lista de 0013
drop function public.registrar_evento_integridad(uuid, uuid, uuid, text);
drop function public.integridad_intento(uuid, uuid, uuid);
```
Los eventos ya guardados con tipos nuevos habría que borrarlos antes de restaurar el `check`, pero la tabla es de solo inserción: el rollback real sería dejar el `check` ampliado.

## Límites honestos
Bloquear pegar en el navegador no impide copiar desde otro dispositivo ni escribir a mano lo que se lee. Es una barrera suave y su valor principal es el aviso y el registro.

## Pendiente de decidir
¿Quieres este bloqueo? Si sí, ¿para todos los exámenes nuevos apagado por defecto (propuesto) o preguntar al crear cada examen?
