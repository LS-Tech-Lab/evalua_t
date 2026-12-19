import assert from 'node:assert/strict';
import { filasCsvIntegridad, ENCABEZADOS_CSV, resumirIntegridad, severidad, textoEvento } from '../src/lib/integridad.ts';
import type { FilaPanel } from '../src/lib/tipos.ts';

const fila = (p: Partial<FilaPanel>): FilaPanel => ({
  membresia_id: 'm', nombre: 'Ana', estado: 'en_curso', intento_id: 'i', numero: 1, salidas: 0, bloqueado: false, pendiente_justificacion: false,
  respondidas: 3, total: 10, iniciado_en: null, vence_en: null, enviado_en: null, nota: null, ultima_actividad: null, anulados: 0, ...p,
});

// Severidad: sigue las reglas del examen (1 salida se justifica, la 2ª bloquea)
assert.equal(severidad({ salidas: 0, bloqueado: false, pendiente_justificacion: false }), 'ninguna');
assert.equal(severidad({ salidas: 1, bloqueado: false, pendiente_justificacion: false }), 'baja');
assert.equal(severidad({ salidas: 1, bloqueado: false, pendiente_justificacion: true }), 'media');
assert.equal(severidad({ salidas: 2, bloqueado: false, pendiente_justificacion: false }), 'alta');
assert.equal(severidad({ salidas: 1, bloqueado: true, pendiente_justificacion: false }), 'alta');
assert.equal(severidad({ salidas: 5, bloqueado: false, pendiente_justificacion: true }), 'alta', 'muchas salidas pesan más que esperar justificación');

// Resumen: solo cuenta a quien inició; los reinicios no suben la severidad
const filas = [
  fila({ nombre: 'A' }), fila({ nombre: 'B', salidas: 1 }), fila({ nombre: 'C', salidas: 2, bloqueado: true }),
  fila({ nombre: 'D', intento_id: null, estado: 'sin_iniciar' }), fila({ nombre: 'E', anulados: 3 }),
];
const r = resumirIntegridad(filas);
assert.equal(r.total, 4);
assert.equal(r.conEventos, 2);
assert.deepEqual(r.porSeveridad, { ninguna: 2, baja: 1, media: 0, alta: 1 });
assert.equal(r.salidas, 3);
assert.deepEqual(resumirIntegridad([]).porSeveridad, { ninguna: 0, baja: 0, media: 0, alta: 0 });

// Línea de tiempo
assert.equal(textoEvento({ tipo: 'salida', detalle: { n: 2 } }), 'Salió de la página: n.º 2');
assert.equal(textoEvento({ tipo: 'justificacion', detalle: { texto: '  se cayó el wifi ' } }), 'Justificó la salida: se cayó el wifi');
assert.equal(textoEvento({ tipo: 'bloqueo', detalle: {} }), 'Se bloqueó el examen');
assert.equal(textoEvento({ tipo: 'anulacion', detalle: { motivo: 'prueba' } }), 'Intento reiniciado por el docente: prueba');
assert.equal(textoEvento({ tipo: 'inicio', detalle: {} } as never), 'Empezó el examen');
assert.equal(textoEvento({ tipo: 'pegado', detalle: {} } as never), 'Intentó pegar texto');
assert.equal(textoEvento({ tipo: 'algo_nuevo', detalle: {} } as never), 'Evento: algo_nuevo', 'un tipo desconocido no rompe');
assert.equal(textoEvento({ tipo: 'justificacion', detalle: { texto: 'x'.repeat(900) } }).length, 'Justificó la salida: '.length + 300, 'recorta textos largos');
assert.equal(textoEvento({ tipo: 'justificacion', detalle: undefined as never }), 'Justificó la salida', 'sin detalle no falla');

// CSV: mismas columnas que los encabezados, sin cédula, y quien no inició no tiene severidad
const csv = filasCsvIntegridad(filas);
assert.ok(csv.every((x) => x.length === ENCABEZADOS_CSV.length));
assert.equal(csv[2][2], 'Alta');
assert.equal(csv[3][2], '—');
assert.equal(csv[3][6], '');
assert.ok(!ENCABEZADOS_CSV.some((h) => /c[eé]dula/i.test(h)));

console.log('integridad: ok');
