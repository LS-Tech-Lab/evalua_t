// Excel del reporte: formato para leer y para imprimir, más una hoja «Verificación» con el sello.
// exceljs es pesado: se carga solo cuando el docente descarga el Excel o alguien comprueba un archivo.
import type { FilaSello } from './sello.ts';
import { ESTADOS_REPORTE } from './sello.ts';

export const HOJA_REPORTE = 'Reporte';
export const HOJA_VERIFICACION = 'Verificación';
const FILA_ENCABEZADO = 9;
const ENCABEZADOS = ['Estudiante', 'Cédula', 'Estado', 'Intentos', 'Nota', 'Nota máxima', 'Última actividad'];
const RE_CODIGO = /R-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}/;

export type FilaExcel = {
  nombre: string; cedula: string; estado: string; intentos: number; nota: number | null; nota_maxima: number; ultima_actividad: string | null;
};
export type StatPregunta = { orden: number; enunciado: string; tipo: string; respondieron: number; pct_correcto: number | null; promedio: number | null; puntaje: number };

export type DatosExcel = {
  universidad: string;
  evaluacion: string;
  notaMaxima: number;
  codigo: string;
  generadoEn: Date;
  urlVerificacion: string;
  filas: FilaExcel[];
  preguntas?: StatPregunta[];
  tipos?: Record<string, string>;
};

const AZUL = 'FF1F3A4D';
const GRIS = 'FFF2F4F6';
const BORDE = { style: 'thin' as const, color: { argb: 'FFC9D1D8' } };

export async function construirExcel(d: DatosExcel): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Plataforma de evaluaciones';
  wb.created = d.generadoEn;
  wb.title = `${d.evaluacion} — ${d.universidad}`;

  // ------------------------------------------------------------ Reporte
  const ws = wb.addWorksheet(HOJA_REPORTE, {
    views: [{ state: 'frozen', ySplit: FILA_ENCABEZADO }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  ws.columns = [{ width: 34 }, { width: 16 }, { width: 16 }, { width: 10 }, { width: 10 }, { width: 13 }, { width: 22 }];

  ws.mergeCells('A1:G1');
  ws.getCell('A1').value = d.evaluacion;
  ws.getCell('A1').font = { size: 16, bold: true, color: { argb: AZUL } };
  ws.getRow(1).height = 26;
  const meta: [string, string | Date][] = [
    ['Universidad', d.universidad],
    ['Generado', d.generadoEn],
    ['Sello', d.codigo],
    ['Verificar en', d.urlVerificacion],
  ];
  meta.forEach(([k, v], i) => {
    const r = 3 + i;
    ws.getCell(`A${r}`).value = k;
    ws.getCell(`A${r}`).font = { bold: true, color: { argb: 'FF5B6770' } };
    ws.mergeCells(`B${r}:G${r}`);
    const c = ws.getCell(`B${r}`);
    c.value = v;
    c.alignment = { horizontal: 'left' };
    if (v instanceof Date) c.numFmt = 'dd/mm/yyyy hh:mm';
    if (k === 'Sello') c.font = { name: 'Consolas', bold: true };
  });

  const h = ws.getRow(FILA_ENCABEZADO);
  ENCABEZADOS.forEach((t, i) => {
    const c = h.getCell(i + 1);
    c.value = t;
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } };
    c.alignment = { vertical: 'middle', horizontal: i >= 3 && i <= 5 ? 'center' : 'left' };
    c.border = { bottom: BORDE };
  });
  h.height = 22;

  d.filas.forEach((f, i) => {
    const r = ws.getRow(FILA_ENCABEZADO + 1 + i);
    r.getCell(1).value = f.nombre;
    r.getCell(2).value = f.cedula; // texto: no pierde ceros ni se vuelve fórmula
    r.getCell(2).numFmt = '@';
    r.getCell(3).value = ESTADOS_REPORTE[f.estado] ?? f.estado;
    r.getCell(4).value = f.intentos;
    if (f.nota !== null) r.getCell(5).value = f.nota;
    r.getCell(5).numFmt = '0.00';
    r.getCell(6).value = f.nota_maxima;
    r.getCell(6).numFmt = '0.00';
    r.getCell(7).value = f.ultima_actividad ? new Date(f.ultima_actividad) : null;
    r.getCell(7).numFmt = 'dd/mm/yyyy hh:mm';
    for (const k of [4, 5, 6]) r.getCell(k).alignment = { horizontal: 'center' };
    for (let k = 1; k <= 7; k++) {
      r.getCell(k).border = { bottom: BORDE };
      if (i % 2 === 1) r.getCell(k).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GRIS } };
    }
    if (f.nota !== null && f.nota < f.nota_maxima / 2) r.getCell(5).font = { bold: true, color: { argb: 'FFB3261E' } };
  });

  const primera = FILA_ENCABEZADO + 1;
  const ultima = FILA_ENCABEZADO + Math.max(d.filas.length, 1);
  const pie = ultima + 2;
  const notas = d.filas.filter((f) => f.nota !== null).map((f) => f.nota as number);
  const prom = notas.length ? notas.reduce((a, b) => a + b, 0) / notas.length : null;
  ws.getCell(`A${pie}`).value = 'Promedio';
  ws.getCell(`A${pie}`).font = { bold: true };
  ws.getCell(`E${pie}`).value = prom === null ? 'sin notas' : { formula: `AVERAGE(E${primera}:E${ultima})`, result: prom };
  ws.getCell(`E${pie}`).numFmt = '0.00';
  ws.getCell(`E${pie}`).font = { bold: true };
  ws.getCell(`E${pie}`).alignment = { horizontal: 'center' };
  ws.getCell(`A${pie + 1}`).value = 'Con la mitad o más';
  ws.getCell(`A${pie + 1}`).font = { bold: true };
  ws.getCell(`E${pie + 1}`).value = `${notas.filter((n) => n >= d.notaMaxima / 2).length} de ${notas.length}`;
  ws.getCell(`E${pie + 1}`).alignment = { horizontal: 'center' };

  // ------------------------------------------------------------ Por pregunta (solo exámenes)
  if (d.preguntas && d.preguntas.length) {
    const wp = wb.addWorksheet('Por pregunta', { views: [{ state: 'frozen', ySplit: 1 }] });
    wp.columns = [{ width: 6 }, { width: 70 }, { width: 22 }, { width: 14 }, { width: 14 }, { width: 18 }];
    ['#', 'Pregunta', 'Tipo', 'Respondieron', '% de aciertos', 'Promedio (pts)'].forEach((t, i) => {
      const c = wp.getRow(1).getCell(i + 1);
      c.value = t;
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } };
    });
    d.preguntas.forEach((q, i) => {
      const r = wp.getRow(2 + i);
      r.getCell(1).value = q.orden;
      r.getCell(2).value = q.enunciado;
      r.getCell(2).alignment = { wrapText: true, vertical: 'top' };
      r.getCell(3).value = d.tipos?.[q.tipo] ?? q.tipo;
      r.getCell(4).value = q.respondieron;
      if (q.pct_correcto !== null) { r.getCell(5).value = q.pct_correcto / 100; r.getCell(5).numFmt = '0.0%'; }
      if (q.promedio !== null) { r.getCell(6).value = `${Math.round(q.promedio * 100) / 100} / ${q.puntaje}`; }
    });
  }

  // ------------------------------------------------------------ Verificación
  const wv = wb.addWorksheet(HOJA_VERIFICACION);
  wv.columns = [{ width: 18 }, { width: 80 }];
  wv.getCell('A1').value = 'Verificación del reporte';
  wv.getCell('A1').font = { size: 14, bold: true, color: { argb: AZUL } };
  wv.getCell('A3').value = 'Sello';
  wv.getCell('B3').value = d.codigo;
  wv.getCell('B3').font = { name: 'Consolas', bold: true, size: 13 };
  wv.getCell('A4').value = 'Dirección';
  wv.getCell('B4').value = d.urlVerificacion;
  wv.getCell('A6').value = 'Cómo verificar';
  wv.getCell('B6').value = `Abra la dirección de arriba, escriba el sello y elija este archivo. La página confirma si el contenido de la hoja «${HOJA_REPORTE}» (nombres, cédulas, estados y notas) es el mismo que se generó en la plataforma. Cambiar cualquier nota o nombre hace que la verificación falle.`;
  wv.getCell('B6').alignment = { wrapText: true, vertical: 'top' };
  wv.getRow(6).height = 64;
  for (const r of [3, 4, 6]) wv.getCell(`A${r}`).font = { bold: true, color: { argb: 'FF5B6770' } };

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

/** Lee un Excel generado por la plataforma: devuelve el sello que declara y las filas de la hoja «Reporte». */
export async function leerExcel(datos: ArrayBuffer): Promise<{ codigo: string | null; filas: FilaSello[] }> {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(datos);

  const texto = (v: unknown): string => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'object') {
      const o = v as { text?: unknown; richText?: { text: string }[]; result?: unknown };
      if (Array.isArray(o.richText)) return o.richText.map((t) => t.text).join('');
      if (o.text !== undefined) return String(o.text);
      if (o.result !== undefined) return String(o.result);
      return '';
    }
    return String(v);
  };

  let codigo: string | null = null;
  const ver = wb.getWorksheet(HOJA_VERIFICACION);
  const rep = wb.getWorksheet(HOJA_REPORTE);
  for (const hoja of [ver, rep]) {
    if (!hoja || codigo) continue;
    hoja.eachRow({ includeEmpty: false }, (row, n) => {
      if (n > 12 || codigo) return;
      row.eachCell((c) => { const m = texto(c.value).match(RE_CODIGO); if (m && !codigo) codigo = m[0]; });
    });
  }
  if (!rep) return { codigo, filas: [] };

  // Se buscan las columnas por su nombre, no por su posición.
  let filaEnc = 0;
  const col: Record<string, number> = {};
  rep.eachRow({ includeEmpty: false }, (row, n) => {
    if (filaEnc) return;
    if (texto(row.getCell(1).value).trim() === 'Estudiante') {
      filaEnc = n;
      row.eachCell((c, k) => { col[texto(c.value).trim()] = k; });
    }
  });
  if (!filaEnc || !col['Cédula'] || !col['Estado'] || !col['Nota']) return { codigo, filas: [] };

  const filas: FilaSello[] = [];
  for (let n = filaEnc + 1; n <= rep.rowCount; n++) {
    const row = rep.getRow(n);
    const nombre = texto(row.getCell(col['Estudiante']).value).trim();
    const cedula = texto(row.getCell(col['Cédula']).value).trim();
    if (!nombre && !cedula) break; // fin de la tabla (después vienen el promedio y otras notas)
    const bruto = row.getCell(col['Nota']).value;
    const crudo = typeof bruto === 'object' && bruto !== null ? (bruto as { result?: unknown }).result : bruto;
    filas.push({
      nombre, cedula, estado: texto(row.getCell(col['Estado']).value).trim(),
      nota: crudo === null || crudo === undefined || crudo === '' ? null : Number(crudo),
    });
  }
  return { codigo, filas };
}
