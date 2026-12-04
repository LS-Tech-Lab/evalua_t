// Pase firmado para abrir una clase. El servidor de funciones lo emite (tras comprobar matrícula o rol de
// docente) y la función de Vercel /api/clase lo verifica antes de entregar el HTML. Sin base de datos de por medio.
// El bloque entre «inicio pase» y «fin pase» está copiado tal cual en api/clase.ts (Vercel no importa archivos
// entre funciones de forma fiable): cambiar uno exige cambiar el otro (`npm run test:pase` lo comprueba).
// Formato: base64url(JSON) + "." + base64url(HMAC-SHA256). Vive 4 horas.

// ---- inicio pase
export type Pase = { c: string; u: string; a: string; r: 'e' | 'd'; e: number };

export const VIDA_PASE_S = 4 * 3600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ARCHIVO = /^[a-z0-9][a-z0-9-]{0,60}$/;
const enc = new TextEncoder();

function aB64u(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function deB64u(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return null;
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  try {
    return Uint8Array.from(atob(t + '='.repeat((4 - (t.length % 4)) % 4)), (ch) => ch.charCodeAt(0));
  } catch {
    return null;
  }
}

function llave(secreto: string): Promise<CryptoKey> {
  if (typeof secreto !== 'string' || secreto.length < 32) throw new Error('CLASES_SECRETO falta o es muy corto (mínimo 32 caracteres)');
  return crypto.subtle.importKey('raw', enc.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function firmarPase(secreto: string, p: Omit<Pase, 'e'>, ahoraS = Math.floor(Date.now() / 1000)): Promise<string> {
  const cuerpo = aB64u(enc.encode(JSON.stringify({ c: p.c, u: p.u, a: p.a, r: p.r, e: ahoraS + VIDA_PASE_S })));
  const firma = new Uint8Array(await crypto.subtle.sign('HMAC', await llave(secreto), enc.encode(cuerpo)));
  return `${cuerpo}.${aB64u(firma)}`;
}

/** Devuelve el pase si la firma es válida, no venció y sus datos tienen la forma esperada; si no, null. */
export async function verificarPase(secreto: string, token: unknown, ahoraS = Math.floor(Date.now() / 1000)): Promise<Pase | null> {
  if (typeof token !== 'string' || token.length > 600) return null;
  const partes = token.split('.');
  if (partes.length !== 2) return null;
  const firma = deB64u(partes[1]);
  const crudo = deB64u(partes[0]);
  if (!firma || !crudo) return null;
  // verify compara en tiempo constante
  if (!(await crypto.subtle.verify('HMAC', await llave(secreto), firma, enc.encode(partes[0])))) return null;
  let p: Partial<Pase>;
  try {
    p = JSON.parse(new TextDecoder().decode(crudo));
  } catch {
    return null;
  }
  if (!p || typeof p.c !== 'string' || !UUID.test(p.c) || typeof p.u !== 'string' || !UUID.test(p.u)) return null;
  if (typeof p.a !== 'string' || !ARCHIVO.test(p.a) || (p.r !== 'e' && p.r !== 'd')) return null;
  if (typeof p.e !== 'number' || !Number.isFinite(p.e) || p.e <= ahoraS) return null;
  return { c: p.c, u: p.u, a: p.a, r: p.r, e: p.e };
}
// ---- fin pase
