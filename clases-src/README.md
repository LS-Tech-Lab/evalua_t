# clases-src

Fuente del framework de clases interactivas. De aquí sale `clases/<nombre>.html` (un solo archivo, como exige `api/clase.ts`).

```text
clases-src/
  clases/      <nombre>.data.js   contenido y configuración de cada clase
  temas/       <unidad>.css       colores (tokens) de cada unidad curricular
  estilos/     base, componentes y accesibilidad (comunes)
  runtime/     navegación, tema, accesibilidad, ejercicios y demostraciones (comunes)
  componentes.mjs   convierte los datos en HTML al construir
```

- Construir: `node scripts/construir-clase.mjs [nombre]` (sin nombre: todas).
- Probar: `npm run test:clases`.
- Cómo escribir una clase: `docs/clases/guia-autoria.md`. Diseño: `docs/clases/diseno-framework.md`.

El runtime se une al construir y queda dentro del HTML de cada clase; nada se carga por separado. Orden de unión: `navegacion`, `tema`, `accesibilidad`, `ejercicios`, `interactivos`, `inicio`.
