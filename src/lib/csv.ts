// Lectura de CSV simple (coma o punto y coma, comillas, BOM) y generación de CSV.

/** Decodifica bytes de un CSV: UTF-8 si es válido; si no, Windows-1252 (Excel en español guarda así). */
export function decodificarCsv(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export type FilaCsv = { nombre: string; cedula: string; codigo: string };

function dividirLinea(linea: string, sep: string): string[] {
  const celdas: string[] = [];
  let actual = '';
  let comillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (comillas) {
      if (c === '"' && linea[i + 1] === '"') { actual += '"'; i++; }
      else if (c === '"') comillas = false;
      else actual += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { celdas.push(actual); actual = ''; }
    else actual += c;
  }
  celdas.push(actual);
  return celdas.map((s) => s.trim());
}

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Espera encabezados nombre, cedula y (opcional) codigo, en cualquier orden. */
export function parsearCsv(texto: string): { filas: FilaCsv[]; error?: string } {
  const lineas = texto.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lineas.length < 2) return { filas: [], error: 'El archivo debe tener encabezados y al menos una fila.' };

  const sep = (lineas[0].match(/;/g)?.length ?? 0) > (lineas[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const enc = dividirLinea(lineas[0], sep).map(sinTildes);
  const iNombre = enc.findIndex((h) => h === 'nombre' || h === 'nombres' || h === 'nombre completo');
  const iCedula = enc.findIndex((h) => h === 'cedula' || h === 'ci');
  const iCodigo = enc.findIndex((h) => h === 'codigo' || h === 'clave');
  if (iNombre < 0 || iCedula < 0) {
    return { filas: [], error: 'Faltan columnas. Los encabezados deben ser: nombre, cedula y (opcional) codigo.' };
  }

  const filas = lineas.slice(1).map((l) => {
    const c = dividirLinea(l, sep);
    return { nombre: c[iNombre] ?? '', cedula: c[iCedula] ?? '', codigo: iCodigo >= 0 ? (c[iCodigo] ?? '') : '' };
  });
  return { filas };
}

/** Evita que Excel interprete una celda como fórmula (inyección CSV). */
function celda(v: string): string {
  const seguro = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",;\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

export function generarCsv(encabezados: string[], filas: string[][]): string {
  return '﻿' + [encabezados, ...filas].map((f) => f.map(celda).join(',')).join('\r\n') + '\r\n';
}

export function descargar(nombreArchivo: string, contenido: string, tipo = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo;
  a.click();
  URL.revokeObjectURL(url);
}
