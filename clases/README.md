# Clases interactivas

HTML de una sola pieza que los estudiantes abren dentro de su curso (diapositivas con ejercicios y prácticas). Las entrega `api/clase.ts` con un pase firmado y las muestra la plataforma con su marco (título, avance, pantalla completa).

## Clases actuales

| Archivo | Unidad |
|---|---|
| `ingenieria-social.html` | Seguridad Informática |
| `modelado-bd-clase-db-browser.html` | Modelado de Bases de Datos |
| `modelado-bd-clases-5-y-6.html` | Modelado de Bases de Datos |
| `modelos-de-proceso-y-requerimientos.html` | Sistemas I |
| `tia-942-centro-de-computo.html` | Gerencia de Cómputo (TIA-942) |

Estado detallado: `docs/clases/inventario.md`.

## Relación con Evalúa-T

La clase es material de estudio. La entrega se hace como taller en la plataforma (por ejemplo, el archivo `.db` de la práctica de DB Browser). Las clases no se conectan a la plataforma ni guardan notas.

## Cómo abrir una clase

- **Estudiante o docente:** en el curso, sección «Clases».
- **Prueba local:** abrir el `.html` en el navegador. Dentro de la plataforma el recuadro es más restrictivo (sin conexiones y sin `localStorage`), así que la prueba final se hace allí.

## Reglas que debe cumplir una clase

- Un solo archivo HTML, con estilos, scripts y datos adentro.
- Guarda la diapositiva actual en la dirección como `#N`.
- Sin `fetch`, CDN ni fuentes externas.
- Funciona con las flechas del teclado y se ve bien a 360 px.

## Agregar o cambiar una clase

- **Nueva:** desde el panel del curso con «+ Agregar clase», o por el repositorio con `node scripts/preparar-clase.mjs "Mi clase.html" nombre-de-la-clase`. Pasos completos en `docs/CLASES.md`.
- **Existente:** editar el `.html` y subirlo a `main`.

## Pruebas

```
npm run test:preparar   # preparación de archivos de clase
npm run test:pase       # pase firmado y función de Vercel
```

## En preparación

Un formato unificado (mismo comportamiento, un tema por unidad). Ver `docs/clases/diseno-framework.md`.
