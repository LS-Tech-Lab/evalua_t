/**
 * Aviso para respuestas numéricas. El servidor lee el número así: la coma se cambia por punto y debe quedar
 * «dígitos» o «dígitos.decimales» (hasta 6). No existe separador de miles: «1.250» vale 1,25 y «1.250,5» no se puede leer.
 * Esta función solo AVISA al estudiante; lo que se envía al servidor es exactamente lo que escribió.
 */
export function avisoNumero(texto: string): string | null {
  const t = texto.trim();
  if (t === '' || t === '-' || /[.,]$/.test(t)) return null; // todavía escribiendo
  const normal = t.replace(/,/g, '.');
  if (!/^-?[0-9]{1,12}(\.[0-9]{1,6})?$/.test(normal)) {
    return 'No se puede leer este número. Usa solo dígitos y una coma o un punto para los decimales, sin separador de miles. Ejemplo: 1250,5';
  }
  if (/^-?[0-9]{1,3}[.,][0-9]{3}$/.test(t)) {
    const leido = String(Number(normal)).replace('.', ',');
    return `Se leerá como ${leido}: el punto y la coma separan decimales, no miles. Si querías escribir un número grande, ponlo sin separador.`;
  }
  return null;
}
