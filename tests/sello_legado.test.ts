import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import ExcelJS from 'exceljs';
import { canonLegado, huellaLegada, leerExcelLegado, type FilaLegada } from '../src/lib/sello_legado.ts';

// Implementación de referencia: copia literal de la fórmula del verificador original (verificar.html de eval3).
const Z2 = (v: any) => (v == null || v === '' || isNaN(Number(v)) ? '' : Number(v).toFixed(2));
const ZI = (d: Date | null) => (d ? new Date(Math.floor(d.getTime() / 1000) * 1000).toISOString().slice(0, 19) : '');
const zcanon = (r: any) => [r.ci, String(r.nombre).trim().normalize('NFC'), r.estado, Z2(r.nota), Z2(r.vf), Z2(r.mc), Z2(r.rack), Z2(r.tel), Z2(r.niv), String(r.bloq | 0), String(r.peg | 0), r.entrega ? ZI(r.entrega) : '', r.codigo || ''].join('|');
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const zsello = (rows: any[], iso: string) => {
  const rs = rows.slice().sort((a, b) => (a.ci < b.ci ? -1 : a.ci > b.ci ? 1 : 0));
  return sha('EVAL3|v1|' + rs.length + '|' + iso + '\n' + rs.map((r) => sha(zcanon(r))).join('\n'));
};

const filas: FilaLegada[] = [
  { ci: '30000002', nombre: 'Ñandú Pérez', estado: 'Entregó', nota: 12.5, vf: 2, mc: 3.5, rack: 2, tel: 2, niv: 3, bloq: 0, peg: 1, entrega: new Date('2026-11-25T18:50:24.088Z'), codigo: 'AB12CD34' },
  { ci: '30000001', nombre: 'Ana Rojas', estado: 'No presentó', nota: null, vf: null, mc: null, rack: null, tel: null, niv: null, bloq: 0, peg: 0, entrega: null, codigo: '' },
  { ci: '30000003', nombre: 'Luis Gil', estado: 'Entregó', nota: 18, vf: 3, mc: 5, rack: 4, tel: 3, niv: 3, bloq: 2, peg: 0, entrega: new Date('2026-11-25T19:00:05Z'), codigo: 'AB12CD34' },
];
const iso = '2026-11-26T10:27:06Z';

// 1. Mismo resultado que el verificador original.
for (const f of filas) assert.equal(canonLegado(f), zcanon(f));
const h = await huellaLegada(filas, iso);
assert.equal(h, zsello(filas, iso));
assert.match(h, /^[0-9a-f]{64}$/);
assert.equal(await huellaLegada([...filas].reverse(), iso), h);

// 2. Cualquier cambio rompe la huella (nota, fecha del sello, una fila de menos).
assert.notEqual(await huellaLegada(filas.map((f, i) => (i === 0 ? { ...f, nota: 13 } : f)), iso), h);
assert.notEqual(await huellaLegada(filas, '2026-11-26T10:27:07Z'), h);
assert.notEqual(await huellaLegada(filas.slice(1), iso), h);

// 3. Un Excel con el formato de eval3 se lee y da la misma huella.
const wb = new ExcelJS.Workbook();
const ws = wb.addWorksheet('Notas');
ws.getCell('A1').value = 'Evaluación 3';
const enc = ['N.°', 'Cédula', 'Estudiante', 'Estado', 'Nota (/20)', 'V/F (/3)', 'Selección múltiple (/5)', 'Rack y U (/4)', 'Telecomunicaciones (/3)', 'Nivel TIA-942 (/5)', 'Bloqueos', 'Pegar / copiar', 'Entrega (UTC)', 'Código'];
enc.forEach((t, i) => { ws.getRow(4).getCell(i + 1).value = t; });
filas.forEach((f, i) => {
  const r = ws.getRow(5 + i);
  const v = [i + 1, f.ci, f.nombre, f.estado, f.nota, f.vf, f.mc, f.rack, f.tel, f.niv, f.bloq, f.peg, f.entrega, f.codigo];
  v.forEach((x, k) => { r.getCell(k + 1).value = x as any; });
});
const wv = wb.addWorksheet('Verificación');
wv.getRow(1).getCell(1).value = 'Sello (huella SHA-256)'; wv.getRow(1).getCell(2).value = h;
wv.getRow(2).getCell(1).value = 'Sellado el (UTC)'; wv.getRow(2).getCell(2).value = iso;
const buf = await wb.xlsx.writeBuffer();
const leido = await leerExcelLegado(buf as ArrayBuffer);
assert.ok(leido);
assert.equal(leido.sello, h);
assert.equal(leido.iso, iso);
assert.equal(leido.filas.length, 3);
assert.equal(await huellaLegada(leido.filas, leido.iso), h);

// 4. Si alguien cambia una nota en el Excel, la huella calculada ya no es la sellada.
wb.getWorksheet('Notas')!.getRow(5).getCell(5).value = 19;
const alterado = await leerExcelLegado((await wb.xlsx.writeBuffer()) as ArrayBuffer);
assert.notEqual(await huellaLegada(alterado!.filas, alterado!.iso), h);

// 5. Un Excel de la plataforma nueva no es del formato viejo.
const otro = new ExcelJS.Workbook();
otro.addWorksheet('Reporte');
assert.equal(await leerExcelLegado((await otro.xlsx.writeBuffer()) as ArrayBuffer), null);

console.log('sello_legado: todo bien');
