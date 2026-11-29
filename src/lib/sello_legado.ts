// Verificación de los Excel de la Evaluación 3 hechos con el sistema anterior (eval3).
// Es la misma fórmula del verificador original: no se debe tocar, o los archivos viejos dejarían de coincidir.
// El archivo se lee en el navegador; no se sube a ningún lado.

export type FilaLegada = {
  ci: string; nombre: string; estado: string;
  nota: unknown; vf: unknown; mc: unknown; rack: unknown; tel: unknown; niv: unknown;
  bloq: unknown; peg: unknown; entrega: Date | null; codigo: string;
};

const z2 = (v: unknown): string => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? '' : Number(v).toFixed(2));
const zi = (d: Date | null): string => (d ? new Date(Math.floor(d.getTime() / 1000) * 1000).toISOString().slice(0, 19) : '');
const entero = (v: unknown): string => String(Number(v) | 0);

export function canonLegado(r: FilaLegada): string {
  return [
    r.ci, String(r.nombre).trim().normalize('NFC'), r.estado, z2(r.nota), z2(r.vf), z2(r.mc), z2(r.rack), z2(r.tel), z2(r.niv),
    entero(r.bloq), entero(r.peg), r.entrega ? zi(r.entrega) : '', r.codigo || '',
  ].join('|');
}

async function sha(t: string): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** iso = la fecha «Sellado el (UTC)» tal como está escrita en el archivo (por ejemplo 2026-11-26T10:27:06Z). */
export async function huellaLegada(filas: FilaLegada[], iso: string): Promise<string> {
  const rs = filas.slice().sort((a, b) => (a.ci < b.ci ? -1 : a.ci > b.ci ? 1 : 0));
  const hs: string[] = [];
  for (const r of rs) hs.push(await sha(canonLegado(r)));
  return await sha('EVAL3|v1|' + rs.length + '|' + iso + '\n' + hs.join('\n'));
}

const COLUMNAS = ['Cédula', 'Estudiante', 'Estado', 'Nota (/20)', 'V/F (/3)', 'Selección múltiple (/5)', 'Rack y U (/4)',
  'Telecomunicaciones (/3)', 'Nivel TIA-942 (/5)', 'Bloqueos', 'Pegar / copiar', 'Entrega (UTC)', 'Código'];

/** Devuelve null si el archivo no tiene el formato de eval3 (hojas «Notas» y «Verificación»). */
export async function leerExcelLegado(datos: ArrayBuffer): Promise<{ sello: string; iso: string; filas: FilaLegada[] } | null> {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(datos);
  const ws = wb.getWorksheet('Notas');
  const wv = wb.getWorksheet('Verificación');
  if (!ws || !wv) return null;

  const val = (v: unknown): unknown => {
    if (v === null || v === undefined) return null;
    if (typeof v === 'object' && !(v instanceof Date)) {
      const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] };
      if ('result' in o) return val(o.result);
      if ('text' in o) return o.text;
      if (Array.isArray(o.richText)) return o.richText.map((x) => x.text).join('');
    }
    return v;
  };
  const txt = (v: unknown): string => { const x = val(v); return x === null || x === undefined ? '' : String(x).trim(); };
  const fecha = (v: unknown): Date | null => {
    const x = val(v);
    if (x === null || x === undefined || x === '') return null;
    if (x instanceof Date) return new Date(Math.round(x.getTime() / 1000) * 1000);
    if (typeof x === 'number') return new Date(Math.round((x - 25569) * 86400) * 1000);
    return null;
  };

  let sello = '';
  let iso = '';
  wv.eachRow((r) => {
    const a = txt(r.getCell(1).value);
    if (a === 'Sello (huella SHA-256)') sello = txt(r.getCell(2).value).toLowerCase();
    if (a === 'Sellado el (UTC)') iso = txt(r.getCell(2).value);
  });

  let enc = 0;
  const col: Record<string, number> = {};
  ws.eachRow((r, n) => {
    if (enc) return;
    if (txt(r.getCell(2).value) === 'Cédula') { enc = n; r.eachCell((c, i) => { col[txt(c.value)] = i; }); }
  });
  if (!enc || COLUMNAS.some((k) => !col[k])) return { sello, iso, filas: [] };

  const filas: FilaLegada[] = [];
  for (let n = enc + 1; n <= ws.rowCount; n++) {
    const r = ws.getRow(n);
    const ci = txt(r.getCell(col['Cédula']).value);
    if (!ci) break;
    const g = (k: string) => val(r.getCell(col[k]).value);
    filas.push({
      ci, nombre: txt(g('Estudiante')), estado: txt(g('Estado')), nota: g('Nota (/20)'), vf: g('V/F (/3)'),
      mc: g('Selección múltiple (/5)'), rack: g('Rack y U (/4)'), tel: g('Telecomunicaciones (/3)'), niv: g('Nivel TIA-942 (/5)'),
      bloq: g('Bloqueos'), peg: g('Pegar / copiar'), entrega: fecha(r.getCell(col['Entrega (UTC)']).value), codigo: txt(g('Código')),
    });
  }
  return { sello, iso, filas };
}
