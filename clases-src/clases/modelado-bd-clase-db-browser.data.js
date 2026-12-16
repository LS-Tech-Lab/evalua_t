// Clase de cierre de Modelado de Bases de Datos: DB Browser con la Papelería.
// Se edita este archivo y se construye con:  node scripts/construir-clase.mjs modelado-bd-clase-db-browser

const SI = 'sí';
const PK = { t: 'sí', c: 'ck' };
const FK = (tabla) => ({ t: tabla, c: 'ck m' });
const VACIO = { t: '(vacío)', c: 'mu' };

export default {
  meta: {
    titulo: 'Clase de cierre: DB Browser con la Papelería',
    descripcion: 'Guía paso a paso para hacer el taller solo: tablas con claves, datos, consultas, ejercicios con respuesta y revisión final.',
    autor: 'Ing. Luis Solorzano',
    fecha: '2026-12-16',
    unidad: 'Modelado de Bases de Datos',
    idioma: 'es',
  },
  tema: { base: 'modelado-bd', ajustes: {}, ajustesOscuro: {} },
  layout: 'slide',
  secciones: [
    { tipo: 'portada', unidad: 'Modelado de Bases de Datos', titulo: 'DB Browser: tablas, datos y consultas', autor: 'Ing. Luis Solorzano',
      texto: 'Clase para hacer a tu ritmo, paso a paso. Usa la flecha → para avanzar.' },

    { tipo: 'diapositiva', rol: 'objetivos', titulo: 'Qué vas a lograr hoy', bloques: [
      { b: 'tarjetas', items: [
        { titulo: '1. Crear tablas', texto: 'Con clave primaria y clave foránea' },
        { titulo: '2. Registrar datos', texto: 'Cada fila es un registro', color: 'd' },
        { titulo: '3. Consultar', texto: 'Con SELECT, WHERE y ORDER BY', color: 'q' },
      ] },
      { b: 'p', t: 'Al final tendrás un archivo `.db` con la Papelería completa. **Ese archivo es tu taller de evaluación.**' },
      { b: 'p', mu: true, t: 'Tiempo estimado: de 60 a 90 minutos. Puedes parar y retomar: la clase recuerda dónde ibas.' },
    ] },

    { tipo: 'diapositiva', titulo: 'Cómo usar esta clase', bloques: [
      { b: 'pasos', items: [
        'Lee cada diapositiva y **hazlo en DB Browser al mismo tiempo**. No basta con mirar.',
        'Los recuadros [[tag v|Debes ver]] te dicen cómo comprobar que vas bien.',
        'Los [[tag|Ejercicio]] son para practicar. No tienen nota y puedes repetirlos.',
        'Si algo falla, ve a la diapositiva **«Si algo falla»** casi al final.',
      ] },
      { b: 'p', mu: true, t: 'Los botones de DB Browser pueden tener otro nombre según tu idioma. Aquí van en español y entre paréntesis en inglés.' },
    ] },

    { tipo: 'diapositiva', rol: 'mapa', titulo: 'El mapa de la clase', bloques: [
      { b: 'tarjetas', items: [
        { titulo: 'A. Conceptos', texto: 'Palabras clave y tipos de dato' },
        { titulo: 'B. Tablas', texto: 'categoria y producto, con sus claves' },
        { titulo: 'C. Datos', texto: 'Registrar y entender los errores', color: 'd' },
        { titulo: 'D. Consultas', texto: 'SELECT, WHERE, ORDER BY', color: 'q' },
        { titulo: 'E. Tu práctica', texto: 'cliente, compra y entrega', color: 'c' },
      ] },
    ] },

    { tipo: 'diapositiva', titulo: 'Cuatro palabras que usaremos hoy', bloques: [
      { b: 'tarjetas', items: [
        { titulo: 'Base de datos', texto: 'Un archivo: `papeleria.db`' },
        { titulo: 'Tabla', texto: 'Una entidad: `producto`' },
        { titulo: 'Campo', texto: 'Un atributo: `precio`' },
        { titulo: 'Registro', texto: 'Una fila: `P01 Cuaderno rayado`', color: 'd' },
      ] },
      { b: 'p', t: 'Dos más: la [[ck k|clave primaria (PK)]] identifica cada fila sin repetirse. La [[ck k|clave foránea (FK)]] apunta a la PK de otra tabla.' },
    ] },

    { tipo: 'diapositiva', titulo: 'Antes de empezar', bloques: [
      { b: 'pasos', items: [
        'Abre **DB Browser for SQLite**. Si no lo tienes, es gratis en `sqlitebrowser.org`.',
        'Crea una carpeta en tu computador, por ejemplo `Modelado BD`. Ahí guardarás todo.',
        'Ten a mano tu apellido y nombre: el archivo final se llamará `Apellido_Nombre.db`.',
      ] },
      { b: 'nota', t: '**Importante:** haz la clase y tu entrega en el mismo archivo. Así lo que practicas ya es tu taller.' },
    ] },

    { tipo: 'diapositiva', titulo: 'Abrir DB Browser y crear `papeleria.db`', bloques: [
      { b: 'pasos', items: [
        'Pulsa **Nueva base de datos** (New Database).',
        'Escribe el nombre `papeleria.db`, elige tu carpeta y guarda.',
        'Se abre sola la ventana para crear una tabla. Por ahora ciérrala con Cancelar.',
      ] },
      { b: 'ver', t: 'la ventana principal con cuatro pestañas y el mensaje de que no hay tablas todavía.' },
    ] },

    { tipo: 'diapositiva', titulo: 'Las cuatro pestañas de DB Browser', bloques: [
      { b: 'p', mu: true, t: 'Toca cada pestaña para saber para qué sirve.' },
      { b: 'pestanas', desc: 'Pestañas de DB Browser', tabs: [
        { titulo: 'Estructura de la base de datos', texto: 'Aquí creas las tablas y ves cómo están hechas: sus campos, claves primarias y foráneas. Aquí empiezas.' },
        { titulo: 'Hoja de datos', texto: 'Aquí registras datos y ves las filas de cada tabla. Elige la tabla arriba.' },
        { titulo: 'Editar pragmas', texto: 'Ajustes de la base. Aquí se activan las Claves foráneas (Foreign Keys) para que la base avise cuando una FK no existe.' },
        { titulo: 'Ejecutar SQL', texto: 'Aquí escribes las consultas (SELECT) y ves el resultado abajo.' },
      ] },
    ] },

    { tipo: 'diapositiva', color: 'tb', titulo: 'Tres tipos de dato bastan', bloques: [
      { b: 'tarjetas', items: [
        { titulo: 'TEXT', texto: 'Letras, cédulas, teléfonos y fechas', ejemplo: 'Cuaderno, V-20000001, 2026-12-03' },
        { titulo: 'INTEGER', texto: 'Números enteros', ejemplo: '1, 12, 300' },
        { titulo: 'REAL', texto: 'Números con decimales', ejemplo: '2.50, 0.30' },
      ] },
      { b: 'p', t: 'La cédula y el teléfono van como TEXT: no se suman y pueden empezar por cero. Los decimales llevan punto, no coma.' },
    ] },

    { tipo: 'ejercicio', titulo: '¿Qué tipo de dato lleva cada campo?', bloques: [
      { b: 'selectores', desc: 'Tipo de dato de cada campo', columnas: ['Campo', 'Tipo'], opciones: ['TEXT', 'INTEGER', 'REAL'],
        filas: [
          { etiqueta: 'nombre del producto', correcta: 'TEXT', aria: 'Tipo de nombre del producto' },
          { etiqueta: 'precio (2.50)', correcta: 'REAL', aria: 'Tipo de precio' },
          { etiqueta: 'cantidad comprada', correcta: 'INTEGER', aria: 'Tipo de cantidad' },
          { etiqueta: 'teléfono (0414-0000001)', correcta: 'TEXT', aria: 'Tipo de teléfono' },
          { etiqueta: 'fecha (2026-12-03)', correcta: 'TEXT', aria: 'Tipo de fecha' },
        ],
        ok: 'Todos correctos. Teléfono y fecha van como TEXT.',
        parcial: '{ok} de {n} correctos. Revisa los marcados en rojo.' },
    ] },

    { tipo: 'diapositiva', color: 'tb', titulo: 'Crear una tabla: categoria', bloques: [
      { b: 'pasos', items: [
        'En **Estructura de la base de datos** pulsa **Crear tabla** (Create Table).',
        'Arriba escribe el nombre: `categoria`.',
        'Con **Añadir** (Add) agrega cada campo, como en la tabla de abajo.',
        'Pulsa **Aceptar** (OK) y luego **Escribir cambios** (Ctrl + S).',
      ] },
      { b: 'tabla', desc: 'Campos de la tabla categoria', cabecera: ['Nombre', 'Tipo', 'NN', 'PK'], mono: [0, 1],
        filas: [['codigo', 'TEXT', '', PK], ['nombre', 'TEXT', SI, '']] },
      { b: 'p', mu: true, t: '[[ck k|PK]] marca la clave primaria. [[k|NN]] (Not Null) obliga a llenar el campo.' },
    ] },

    { tipo: 'diapositiva', color: 'ck', titulo: 'Clave foránea: producto apunta a categoria', bloques: [
      { b: 'tarjetas', items: [
        { titulo: 'categoria', mono: '[[ck|codigo (PK)]]\nnombre' },
        { titulo: 'apunta a', color: 'c', mono: 'producto.codigo_categoria\n→ categoria.codigo' },
        { titulo: 'producto', mono: '[[ck|codigo (PK)]]\nnombre\nprecio\n[[ck|codigo_categoria (FK)]]' },
      ] },
      { b: 'p', t: 'Idea simple: cada producto **pertenece a una categoría**. La FK guarda el código de esa categoría, y la base de datos no deja escribir una que no exista.' },
    ] },

    { tipo: 'ejercicio', titulo: '¿Qué tabla se crea primero?', bloques: [
      { b: 'opcion-multiple',
        opciones: [{ t: 'categoria', ok: true }, { t: 'producto' }],
        acierto: 'Correcto: producto apunta a categoria, así que categoria va primero.',
        error: 'Todavía no. Piensa: ¿cuál de las dos necesita a la otra?' },
    ] },

    { tipo: 'diapositiva', color: 'tb', titulo: 'Crear la tabla producto', bloques: [
      { b: 'tabla', desc: 'Campos de la tabla producto', cabecera: ['Nombre', 'Tipo', 'NN', 'PK', 'FK'], mono: [0, 1],
        filas: [['codigo', 'TEXT', '', PK, ''], ['nombre', 'TEXT', SI, '', ''], ['precio', 'REAL', SI, '', ''], ['codigo_categoria', 'TEXT', '', '', FK('categoria')]] },
      { b: 'p', t: 'En la fila `codigo_categoria`, en la columna **Clave foránea** (Foreign Key) elige la tabla `categoria` y el campo `codigo`. Luego Aceptar y Ctrl + S.' },
      { b: 'ver', t: 'en Estructura las tablas `categoria` y `producto`. Al desplegar producto aparece la FK.' },
    ] },

    { tipo: 'diapositiva', color: 'ck', titulo: 'Número automático: PK con AI', bloques: [
      { b: 'tabla', desc: 'Campo id con clave primaria y autoincremento', cabecera: ['Nombre', 'Tipo', 'PK', 'AI'], mono: [0, 1],
        filas: [['id', 'INTEGER', PK, { t: 'sí', c: 'ck' }]] },
      { b: 'p', t: 'Marcas PK y AI (Autoincrement) en un campo INTEGER. Al registrar dejas el id vacío y el programa pone 1, 2, 3.' },
      { b: 'p', mu: true, t: 'Lo usarás en la tabla compra.' },
    ] },

    { tipo: 'diapositiva', color: 'dt', titulo: 'Registrar datos: primero categoria', bloques: [
      { b: 'pasos', items: [
        'Ve a **Hoja de datos** (Browse Data) y elige la tabla `categoria`.',
        'Pulsa **Nuevo registro** (New Record) y haz doble clic en cada celda para escribir.',
        'Carga estas 3 filas y guarda con Ctrl + S.',
      ] },
      { b: 'tabla', variante: 'd', desc: 'Filas de la tabla categoria', cabecera: ['codigo', 'nombre'],
        filas: [['C01', 'Cuadernos'], ['C02', 'Bolígrafos'], ['C03', 'Papel']] },
      { b: 'p', mu: true, t: 'Escribe los códigos exactos, con mayúscula: C01, no c01.' },
    ] },

    { tipo: 'diapositiva', color: 'dt', titulo: 'Registrar datos: ahora producto', bloques: [
      { b: 'tabla', variante: 'd', desc: 'Filas de la tabla producto', cabecera: ['codigo', 'nombre', 'precio', 'codigo_categoria'],
        filas: [['P01', 'Cuaderno rayado', '2.50', 'C01'], ['P02', 'Cuaderno cuadriculado', '3.00', 'C01'], ['P03', 'Bolígrafo azul', '0.50', 'C02'], ['P04', 'Resma carta', '6.00', 'C03']] },
      { b: 'p', t: 'Primero se cargó categoria porque producto la usa. El orden de los datos es el mismo que el de las tablas.' },
      { b: 'ver', t: 'categoria con 3 filas y producto con 4. Si no, revisa y guarda.' },
    ] },

    { tipo: 'diapositiva', titulo: 'Probemos un error a propósito', bloques: [
      { b: 'p', t: 'Intentaremos registrar `P05 Lápiz 0.30 C09`. La categoría C09 **no existe**.' },
      { b: 'demo-error', boton: 'Ver qué pasa', mensaje: 'FOREIGN KEY constraint failed',
        explicacion: 'La base rechaza el registro porque la categoría C09 no existe. Así protege los datos.' },
      { b: 'p', mu: true, t: 'Puedes probarlo en tu archivo, pero si lo guardas bórralo después: tu producto debe quedar con 4 filas.' },
    ] },

    { tipo: 'diapositiva', titulo: 'Tres mensajes que vas a ver', bloques: [
      { b: 'tarjetas', items: [
        { titulo: 'FOREIGN KEY constraint failed', tituloMono: true, color: 'no', texto: 'El dato al que apuntas no existe. Cárgalo primero.' },
        { titulo: 'UNIQUE constraint failed', tituloMono: true, color: 'no', texto: 'Repetiste una clave primaria. Cambia el código.' },
        { titulo: 'NOT NULL constraint failed', tituloMono: true, color: 'no', texto: 'Dejaste vacío un campo obligatorio.' },
      ] },
      { b: 'p', t: 'Si cierras sin Escribir cambios (Ctrl + S), lo que registraste se pierde.' },
    ] },

    { tipo: 'ejercicio', titulo: 'Sale «UNIQUE constraint failed: producto.codigo». ¿Qué pasó?', bloques: [
      { b: 'opcion-multiple',
        opciones: [{ t: 'Registré un código que ya existe', ok: true }, { t: 'Falta la categoría' }, { t: 'Dejé el nombre vacío' }],
        acierto: 'Correcto: la clave primaria no se puede repetir.',
        error: 'Todavía no. UNIQUE tiene que ver con claves que no se pueden repetir.' },
    ] },

    { tipo: 'ejercicio', titulo: 'Sale «FOREIGN KEY constraint failed» al registrar una compra. ¿Qué haces?', bloques: [
      { b: 'opcion-multiple',
        opciones: [
          { t: 'Reviso que el cliente y el producto ya estén registrados con ese código', ok: true },
          { t: 'Borro toda la base y empiezo de nuevo' },
          { t: 'Cambio el tipo de dato a REAL' },
        ],
        acierto: 'Correcto: casi siempre falta cargar primero el dato al que apuntas.',
        error: 'Todavía no. Piensa en qué significa que la FK apunte a algo que no existe.' },
    ] },

    { tipo: 'diapositiva', titulo: 'Si te equivocas, se arregla', bloques: [
      { b: 'tarjetas', items: [
        { titulo: 'Tabla mal creada', texto: 'En Estructura, clic derecho en la tabla y Modificar tabla (Modify Table). O Eliminar tabla (Delete Table) y la creas de nuevo.' },
        { titulo: 'Fila equivocada', color: 'd', texto: 'En Hoja de datos, doble clic en la celda para corregirla, o selecciona la fila y pulsa Eliminar registro (Delete Record).' },
        { titulo: 'Todo salió mal', color: 'neutro', texto: 'Revertir cambios (Revert Changes) vuelve al último guardado.' },
      ] },
      { b: 'p', t: 'Para eliminar tablas, primero la que apunta (producto) y después la apuntada (categoria). Por eso conviene pulsar Ctrl + S cada vez que algo quede bien.' },
    ] },

    { tipo: 'diapositiva', color: 'cs', titulo: 'Las partes de una consulta', bloques: [
      { b: 'codigo', t: '[[cs k|SELECT]] nombre, precio\n[[cs k|FROM]] [[tb k|producto]]\n[[cs k|WHERE]] precio > 2\n[[cs k|ORDER BY]] precio;' },
      { b: 'tarjetas', items: [
        { titulo: 'SELECT', color: 'q', texto: 'Qué campos. El * significa todos' },
        { titulo: 'FROM', color: 'q', texto: 'De qué tabla' },
        { titulo: 'WHERE', color: 'q', texto: 'Qué filas cumplen' },
        { titulo: 'ORDER BY', color: 'q', texto: 'En qué orden' },
      ] },
      { b: 'p', t: "Los textos van entre comillas simples: `WHERE codigo_categoria = 'C01'`" },
      { b: 'p', mu: true, t: 'Termina con punto y coma. Se ejecuta con el botón de ejecutar o con Ctrl + Enter.' },
    ] },

    { tipo: 'diapositiva', color: 'cs', titulo: 'Dónde se escribe y qué resultado sale', bloques: [
      { b: 'pasos', items: [
        'Ve a la pestaña **Ejecutar SQL** (Execute SQL).',
        'Escribe la consulta en el cuadro de arriba.',
        'Pulsa el botón de ejecutar (triángulo) o Ctrl + Enter. El resultado aparece abajo.',
      ] },
      { b: 'p', mu: true, t: 'Toca una consulta para ver lo que devolvería con los datos de la Papelería.' },
      { b: 'demo-consultas', desc: 'Consultas de ejemplo', vacio: 'Elige una consulta', botones: [
        { etiqueta: 'SELECT *', sql: 'SELECT * FROM producto;', columnas: ['codigo', 'nombre', 'precio', 'codigo_categoria'],
          filas: [['P01', 'Cuaderno rayado', '2.5', 'C01'], ['P02', 'Cuaderno cuadriculado', '3.0', 'C01'], ['P03', 'Bolígrafo azul', '0.5', 'C02'], ['P04', 'Resma carta', '6.0', 'C03']] },
        { etiqueta: 'WHERE', sql: 'SELECT * FROM producto WHERE precio > 2;', columnas: ['codigo', 'nombre', 'precio', 'codigo_categoria'],
          filas: [['P01', 'Cuaderno rayado', '2.5', 'C01'], ['P02', 'Cuaderno cuadriculado', '3.0', 'C01'], ['P04', 'Resma carta', '6.0', 'C03']] },
        { etiqueta: 'ORDER BY', sql: 'SELECT nombre, precio FROM producto ORDER BY precio;', columnas: ['nombre', 'precio'],
          filas: [['Bolígrafo azul', '0.5'], ['Cuaderno rayado', '2.5'], ['Cuaderno cuadriculado', '3.0'], ['Resma carta', '6.0']] },
        { etiqueta: 'WHERE con texto', sql: "SELECT * FROM producto WHERE codigo_categoria = 'C01';", columnas: ['codigo', 'nombre', 'precio', 'codigo_categoria'],
          filas: [['P01', 'Cuaderno rayado', '2.5', 'C01'], ['P02', 'Cuaderno cuadriculado', '3.0', 'C01']] },
      ] },
    ] },

    { tipo: 'ejercicio', titulo: 'Productos con precio mayor a 2, ordenados por precio', bloques: [
      { b: 'opcion-multiple',
        opciones: [
          { t: 'SELECT * FROM producto WHERE precio > 2 ORDER BY precio;', mono: true, ok: true },
          { t: 'SELECT * FROM producto ORDER BY precio WHERE precio > 2;', mono: true },
          { t: 'SELECT * FROM producto WHERE precio = 2 ORDER BY precio;', mono: true },
        ],
        acierto: 'Correcto: primero SELECT y WHERE, al final ORDER BY.',
        error: 'Todavía no. WHERE filtra y ORDER BY va siempre al final.' },
    ] },

    { tipo: 'ejercicio', titulo: 'Escríbela tú', bloques: [
      { b: 'p', t: 'Escribe una consulta que muestre los productos de la categoría `C01`.' },
      { b: 'consulta', aria: 'Tu consulta', placeholder: 'SELECT ...',
        vacio: 'Escribe tu consulta primero.',
        reglas: [
          { debe: '^select ', mensaje: 'Una consulta empieza con SELECT.' },
          { debe: ' from producto( |$)', mensaje: 'Falta FROM producto: ¿de qué tabla sacas los datos?' },
          { debe: ' where ', mensaje: 'Falta WHERE para filtrar la categoría.' },
        ],
        correcta: " where codigo_categoria ?= ?'c01'$",
        ok: 'Correcto. Devuelve Cuaderno rayado y Cuaderno cuadriculado.',
        casi: [{ si: 'codigo_categoria', mensaje: 'Casi. Revisa el texto: va entre comillas simples y es C01.' }],
        casiDefecto: 'Casi. El campo que se compara es codigo_categoria.' },
      { b: 'p', mu: true, t: 'Pista: usa WHERE y el texto entre comillas simples.' },
    ] },

    { tipo: 'practica', color: 'tb', titulo: 'Crea la tabla cliente', bloques: [
      { b: 'tabla', desc: 'Campos de la tabla cliente', cabecera: ['Nombre', 'Tipo', 'NN', 'PK'], mono: [0, 1],
        filas: [['cedula', 'TEXT', '', PK], ['nombre', 'TEXT', SI, ''], ['telefono', 'TEXT', '', '']] },
      { b: 'p', t: 'Luego regístrale estos 3 clientes de prueba. Usa estos datos de ejemplo, no personas reales.' },
      { b: 'tabla', variante: 'd', desc: 'Clientes de prueba', cabecera: ['cedula', 'nombre', 'telefono'],
        filas: [['V-20000001', 'Cliente Uno', '0414-0000001'], ['V-20000002', 'Cliente Dos', '0414-0000002'], ['V-20000003', 'Cliente Tres', '0414-0000003']] },
    ] },

    { tipo: 'practica', color: 'tb', titulo: 'Crea la tabla compra', bloques: [
      { b: 'tabla', desc: 'Campos de la tabla compra', cabecera: ['Nombre', 'Tipo', 'PK', 'AI', 'FK'], mono: [0, 1],
        filas: [['id', 'INTEGER', PK, PK, ''], ['cedula', 'TEXT', '', '', FK('cliente')], ['codigo_producto', 'TEXT', '', '', FK('producto')], ['fecha', 'TEXT', '', '', ''], ['cantidad', 'INTEGER', '', '', '']] },
      { b: 'p', t: 'Esta tabla tiene **dos** claves foráneas: cedula apunta a cliente.cedula y codigo_producto apunta a producto.codigo.' },
      { b: 'ver', t: 'cuatro tablas en Estructura: categoria, producto, cliente y compra.' },
    ] },

    { tipo: 'practica', color: 'dt', titulo: 'Registra 3 compras', bloques: [
      { b: 'p', t: 'Deja el `id` vacío: lo pone el programa. Los clientes y productos ya existen, por eso no habrá error.' },
      { b: 'tabla', variante: 'd', desc: 'Compras de prueba', cabecera: ['id', 'cedula', 'codigo_producto', 'fecha', 'cantidad'],
        filas: [[VACIO, 'V-20000001', 'P01', '2026-12-03', '2'], [VACIO, 'V-20000002', 'P03', '2026-12-03', '10'], [VACIO, 'V-20000003', 'P04', '2026-12-04', '1']] },
      { b: 'p', mu: true, t: 'Guarda con Ctrl + S. Los ids deben salir 1, 2 y 3.' },
    ] },

    { tipo: 'practica', color: 'cs', titulo: 'Escribe tu consulta final', bloques: [
      { b: 'p', t: 'En Ejecutar SQL, escribe una consulta de **productos con precio mayor a 2, ordenados por precio**.' },
      { b: 'ver', t: '3 productos, en este orden:', extra: 'Cuaderno rayado 2.5 · Cuaderno cuadriculado 3.0 · Resma carta 6.0' },
      { b: 'p', mu: true, t: 'Si no sale así, repasa el orden: SELECT, FROM, WHERE y al final ORDER BY.' },
    ] },

    { tipo: 'diapositiva', rol: 'checklist', titulo: 'Antes de entregar, revisa', bloques: [
      { b: 'checklist', intro: 'Marca cada punto cuando lo hayas comprobado en tu archivo.',
        completo: 'Todo comprobado. Ya puedes entregar tu archivo.',
        items: [
          'Estructura: 4 tablas, **categoria, producto, cliente y compra**, cada una con su PK.',
          'FK en producto (a categoria) y en compra (a cliente y a producto).',
          'Hoja de datos: categoria 3 filas, producto 4, cliente 3 y compra 3.',
          'Los ids de compra salieron 1, 2 y 3 solos.',
          'Mi consulta muestra 3 productos: Cuaderno rayado, Cuaderno cuadriculado y Resma carta.',
          'Pulsé **Escribir cambios** (Ctrl + S) y cerré DB Browser.',
        ] },
    ] },

    { tipo: 'diapositiva', color: 'ck', titulo: 'Cómo entregar tu taller', bloques: [
      { b: 'pasos', items: [
        'Pon el nombre `Apellido_Nombre.db` a tu archivo. Ejemplo: `Perez_Ana.db`.',
        'Entra a la plataforma, a **Mis evaluaciones**, y abre el taller de Modelado de Bases de Datos.',
        'Pulsa **Elegir archivo** y selecciona tu `.db`.',
        'Comprueba que aparezca en **Tu entrega** con el mensaje «Archivo entregado».',
      ] },
      { b: 'nota', t: 'Puedes cambiar el archivo mientras el taller esté abierto. Una vez calificado ya no se puede cambiar.' },
      { b: 'p', mu: true, t: 'Solo entrega el archivo `.db`. Cierra DB Browser antes, para que no quede un archivo temporal.' },
    ] },

    { tipo: 'diapositiva', rol: 'si-algo-falla', titulo: 'Si algo falla', bloques: [
      { b: 'tarjetas', items: [
        { titulo: 'No aparece mi tabla', texto: 'Pulsaste Aceptar pero no Escribir cambios. Repite y guarda con Ctrl + S.' },
        { titulo: 'No me deja elegir la FK', texto: 'La tabla a la que apuntas debe existir ya. Crea esa primero.' },
        { titulo: 'No sale el error de FK', color: 'd', texto: 'En Editar pragmas marca Claves foráneas (Foreign Keys) y guarda.' },
        { titulo: 'Mi consulta da error', color: 'q', texto: 'Revisa el punto y coma, las comillas simples y que escribiste bien los nombres.' },
      ] },
      { b: 'p', t: 'Si la plataforma rechaza tu archivo, revisa que termine en `.db` y que pese menos del máximo del taller.' },
    ] },

    { tipo: 'diapositiva', rol: 'cierre', titulo: 'Lo que aprendiste hoy', bloques: [
      { b: 'tarjetas', items: [
        { titulo: 'Tablas', texto: 'Entidad = tabla, atributo = campo, registro = fila.' },
        { titulo: 'Claves', color: 'c', texto: 'La PK identifica. La FK conecta con otra tabla.' },
        { titulo: 'Orden', color: 'd', texto: 'Se crea y se carga primero lo que otros usan.' },
        { titulo: 'Consultas', color: 'q', texto: 'SELECT, FROM, WHERE y ORDER BY.' },
      ] },
      { b: 'p', t: 'Ya tienes todo para entregar tu taller. Éxito.' },
    ] },
  ],
};
