// IP real del visitante, firmada por el proxy de Vercel (api/proxy.ts) con un secreto compartido (IP_SECRETO).
// Sin esto, quien llame directo a la URL de Supabase podría inventar su IP con `x-forwarded-for` y saltarse
// el límite por IP del ingreso. El bloque entre «inicio ip» y «fin ip» es idéntico en api/proxy.ts (lo vigila tests/ip.test.ts).

// ---- inicio ip
export const CAB_IP = 'x-ip-cliente';
export const CAB_FIRMA = 'x-ip-firma';
/** Tolerancia entre el reloj de Vercel y el de Supabase, en segundos. */
export const VENTANA_IP_S = 120;
const encIp = new TextEncoder();

function b64uIp(b: ArrayBuffer): string {
  let s = '';
  for (const x of new Uint8Array(b)) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function llaveIp(secreto: string): Promise<CryptoKey> {
  if (typeof secreto !== 'string' || secreto.length < 32) throw new Error('IP_SECRETO falta o es muy corto (mínimo 32 caracteres)');
  return crypto.subtle.importKey('raw', encIp.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

async function marcaIp(secreto: string, ip: string, ts: number): Promise<string> {
  return b64uIp(await crypto.subtle.sign('HMAC', await llaveIp(secreto), encIp.encode(`ip1|${ts}|${ip}`)));
}

/** Devuelve «<segundos>.<firma>» para mandar en la cabecera x-ip-firma. */
export async function firmarIp(secreto: string, ip: string, ahoraS = Math.floor(Date.now() / 1000)): Promise<string> {
  return `${ahoraS}.${await marcaIp(secreto, ip, ahoraS)}`;
}

function igualesIp(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function verificarIp(secreto: string, ip: unknown, firma: unknown, ahoraS = Math.floor(Date.now() / 1000)): Promise<boolean> {
  if (typeof ip !== 'string' || typeof firma !== 'string' || !ip || ip.length > 64) return false;
  const m = /^(\d{1,12})\.([A-Za-z0-9_-]{43})$/.exec(firma);
  if (!m) return false;
  const ts = Number(m[1]);
  if (Math.abs(ahoraS - ts) > VENTANA_IP_S) return false;
  return igualesIp(await marcaIp(secreto, ip, ts), m[2]);
}
// ---- fin ip

const IP_VALIDA = /^[0-9a-fA-F:.]{3,45}$/;

/**
 * Decide qué IP se usa para los límites.
 *  · Sin IP_SECRETO (todavía no activado): comportamiento de siempre, primer valor de x-forwarded-for.
 *  · Con IP_SECRETO: solo vale la IP que trae firma correcta del proxy. Una llamada directa (sin firma o con firma mala)
 *    cae en un solo cubo, «directa», que no se puede falsear: el tráfico normal siempre pasa por el proxy.
 */
export async function resolverIp(cabeceras: Headers, secreto: string | undefined, ahoraS = Math.floor(Date.now() / 1000)): Promise<string> {
  if (!secreto) {
    return (
      (cabeceras.get('x-forwarded-for') ?? '').split(',')[0].trim() ||
      cabeceras.get('x-real-ip') ||
      cabeceras.get('cf-connecting-ip') ||
      'desconocida'
    );
  }
  const ip = cabeceras.get(CAB_IP);
  try {
    if (ip && IP_VALIDA.test(ip) && (await verificarIp(secreto, ip, cabeceras.get(CAB_FIRMA), ahoraS))) return ip;
  } catch {
    // secreto mal puesto (muy corto): se trata como llamada directa
  }
  return 'directa';
}
