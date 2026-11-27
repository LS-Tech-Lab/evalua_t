# Plan: traer la Evaluación 3 (repo `eval3`) a `plataforma_educativa`

> Copia del plan entregado el 26/11/2026. Avance: reglas de la plantilla y migración `0009` ya integradas (27/11). El respaldo con cédulas **no** va en el repositorio.
Fecha: 26/11/2026 · Estado: respaldo verificado, notas reproducidas en la plataforma, faltan las funciones nuevas y los datos históricos.

## Lo ya verificado
- **Respaldo completo** de la base `eval3` (11 estudiantes, 10 intentos, 25 eventos, banco de respuestas, sello). Cinco sumas de verificación coinciden con la base (ver `sumas_de_verificacion.txt`).
- **Las 24 preguntas** (13 V/F y 11 de selección múltiple) de la plantilla de la plataforma eran idénticas al examen real: enunciados, opciones y claves.
- **Reglas que diferían** y ya se corrigieron: V/F 6 de 0,5; servidores 6 a 12; disponibilidades; pesos del nivel (2/1/1/1); paneles de parcheo «1 o más» (nueva migración `0007`).
- **Equivalencia:** con la plantilla corregida, la plataforma califica las 10 pruebas reales con **notas idénticas, 10 de 10** (`resultado_equivalencia.txt`).

## Prioridad 1 · Hoy, sin programar
1. **Haz privado el repositorio `plataforma_educativa`** (Settings → General → Danger Zone → Change visibility). Es público y `plantillas/eval3.json` trae marcadas las respuestas correctas de las 24 preguntas: cualquiera puede verlas, y el mismo banco se reutiliza.
2. **Guarda este paquete en dos lugares privados** (por ejemplo disco y un servicio en la nube de la universidad). Contiene cédulas, nombres y notas: no lo subas a GitHub.
3. **Guarda la huella** `e326fb9e…f896` y el Excel sellado descargado desde el panel de `eval3`.
4. **No ejecutes el `teardown_eval3.sql` todavía.** Es el último paso.
5. Añade un `.gitignore` al repositorio de la plataforma (hoy no tiene) para no subir `.env.local` ni `node_modules`.

## Prioridad 2 · Dejar la plataforma al nivel del examen aplicado
En el proyecto Supabase de la plataforma (`eoaezfwbsofxqccckkmd`, según `vercel.json`):
1. Ejecutar `0007_modo_minimo_numerica.sql` en el SQL Editor (o aplicar `parche_plataforma_educativa.patch` con `git am` y ejecutar el archivo).
2. Importar `plantilla_eval3_corregida.json` (Evaluaciones → Importar plantilla). Quitar el tiempo límite si se quiere sin cronómetro.
3. Probar con dos cuentas de estudiante de prueba y comparar notas con `resultado_equivalencia.txt`.

## Prioridad 3 · Funciones de `eval3` que la plataforma aún no tiene
En este orden, cada una con pruebas en una base local antes de entregar:
1. **Bloqueo al salir de la página** y desbloqueo por el docente, con bloqueo en el servidor al volver a entrar con un intento en curso, y **panel en vivo** (estados, bloqueados primero).
2. **Reinicio de un intento** por el docente, sin borrar: el intento queda anulado y auditado (la plataforma ya tiene auditoría de solo inserción).
3. **Sello de verificación** del Excel y página pública de verificación, con la misma huella que ya usa `eval3`, y **Excel `.xlsx` con formato** (hoy la plataforma exporta CSV).
4. **Calculadora integrada** en la pantalla del examen (se copia del `index.html`).
5. **Ajuste del ingreso del estudiante:** hoy, cinco códigos errados bloquean al estudiante unos minutos y un compañero podría usarlo para dejarlo fuera; conviene que el bloqueo no impida entrar con el código correcto.

## Prioridad 4 · Datos históricos (que no se pierda nada)
Cuando la plataforma tenga los 11 estudiantes importados desde su CSV (la plataforma cifra la cédula, por eso no se puede copiar directo):
1. Script de importación, emparejando por nombre, que crea los intentos reales con sus **variantes, respuestas, horas de inicio y entrega, bloqueos y código de comprobante**, y comprueba que la nota recalculada sea la original.
2. **Migrar el sello `e326fb9e…`** al registro de la plataforma, para que el Excel ya descargado siga verificándose desde la nueva dirección.
3. Los eventos (25) y la configuración se guardan como archivo histórico del examen.

## Prioridad 5 · Corte y limpieza
Solo cuando 1 a 4 estén verificados:
1. Comprobar que el Excel sellado se valida en la página nueva.
2. Apagar GitHub Pages del repositorio `eval3` (o archivarlo).
3. Ejecutar `teardown_eval3.sql`. Conserva solo los sellos; el «borrado total» del final se ejecuta cuando los sellos ya estén en la plataforma.
4. Borrar el respaldo con cédulas cuando venza el período de conservación que corresponda.

## Pendiente de decisión
- **Acceso a la base de la plataforma.** Mi conexión a Supabase solo ve los proyectos de SIGMA y de `lstrade`, no el de la plataforma. Para ejecutar y probar yo las migraciones allí, conecta ese proyecto; si no, te entrego cada SQL listo para pegar.
