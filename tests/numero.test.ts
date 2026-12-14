import assert from 'node:assert/strict';
import { avisoNumero } from '../src/lib/numero.ts';

// Sin aviso: números normales y escritura en curso
for (const t of ['', '-', '5', '1250', '1250,5', '1250.5', '-3,25', '0,5', '12,', '12.', '0,50', '123456789012']) assert.equal(avisoNumero(t), null, `«${t}» no debe avisar`);
// Aviso por «parece miles» (tres dígitos tras el separador)
assert.match(avisoNumero('1.250')!, /Se leerá como 1,25:/);
assert.match(avisoNumero('1,250')!, /Se leerá como 1,25:/);
assert.match(avisoNumero('0,125')!, /Se leerá como 0,125:/);
// Aviso por formato ilegible para el servidor
for (const t of ['1.250,00', '1,250.00', '1.250.000', '1,2,3', '--5', '5-', '1234567890123', '1,1234567']) assert.match(avisoNumero(t)!, /No se puede leer/, `«${t}» debe avisar de formato`);
console.log('numero: ok');
