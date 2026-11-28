// Ida y vuelta: se arma el Excel, se vuelve a leer y la huella tiene que coincidir; si se altera una nota, no.
import assert from 'node:assert/strict';
import { construirExcel, leerExcel } from '../src/lib/excel.ts';
import { huellaDe, ESTADOS_REPORTE } from '../src/lib/sello.ts';

const filas = [
  { nombre: 'Ana A', cedula: 'V01234567', estado: 'calificado', intentos: 1, nota: 18.5, nota_maxima: 20, ultima_actividad: '2026-11-20T15:00:00Z' },
  { nombre: 'Beto = "=SUMA(1)"', cedula: 'V222', estado: 'calificado', intentos: 1, nota: 7, nota_maxima: 20, ultima_actividad: null },
  { nombre: 'Carla Ñ', cedula: 'E333', estado: 'no_presento', intentos: 0, nota: null, nota_maxima: 20, ultima_actividad: null },
];
const paraHuella = (fs: { nombre: string; cedula: string; estado: string; nota: number | null }[]) =>
  fs.map((f) => ({ ...f, estado: ESTADOS_REPORTE[f.estado] ?? f.estado }));

const buf = await construirExcel({
  universidad: 'Universidad A', evaluacion: 'Examen 3', notaMaxima: 20, codigo: 'R-1A2B-3C4D-5E6F',
  generadoEn: new Date('2026-11-28T12:00:00Z'), urlVerificacion: 'https://ejemplo.test/verificar', filas,
  preguntas: [{ orden: 1, enunciado: '¿Qué es?', tipo: 'opcion_multiple', respondieron: 3, pct_correcto: 66.7, promedio: 1.3, puntaje: 2 }],
  tipos: { opcion_multiple: 'Opción múltiple' },
});
assert.ok(buf.byteLength > 3000);

const leido = await leerExcel(buf);
assert.equal(leido.codigo, 'R-1A2B-3C4D-5E6F');
assert.equal(leido.filas.length, 3, 'no debe leer el promedio ni las notas del pie como estudiantes');
assert.equal(await huellaDe(leido.filas), await huellaDe(paraHuella(filas)), 'el archivo debe coincidir con lo sellado');

// Alterado: otra nota.
const ExcelJS = (await import('exceljs')).default;
const wb = new ExcelJS.Workbook();
await wb.xlsx.load(buf);
const hoja = wb.getWorksheet('Reporte')!;
let alterado = false;
hoja.eachRow((r) => { if (!alterado && r.getCell(1).value === 'Beto = "=SUMA(1)"') { r.getCell(5).value = 17; alterado = true; } });
assert.ok(alterado);
const leido2 = await leerExcel((await wb.xlsx.writeBuffer()) as ArrayBuffer);
assert.notEqual(await huellaDe(leido2.filas), await huellaDe(paraHuella(filas)), 'una nota cambiada debe romper la huella');

// Un nombre que parece fórmula queda como texto.
assert.equal(leido.filas[1].nombre, 'Beto = "=SUMA(1)"');
console.log('excel: OK');
