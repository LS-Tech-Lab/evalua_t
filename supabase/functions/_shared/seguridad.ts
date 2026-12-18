// Utilidades de seguridad compartidas: cédula, códigos, cifrado, hashes y tokens.
// Secretos requeridos (supabase secrets set ...): CEDULA_KEY y PEPPER (detalle en cedula.ts).
import { argon2Verify, argon2id } from 'npm:hash-wasm@4.11.0';

const enc = new TextEncoder();

// ---------- Cédula ----------

/** "V-12.345.678", "v12345678" o "12345678" -> "V12345678". Devuelve null si no es válida. */
export function normalizarCedula(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 40) return null;
  let c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^\d+$/.test(c)) c = 'V' + c;
  return /^[VEP]\d{5,12}$/.test(c) ? c : null;
}

/** V12345678 -> V-12••••78 (para listas; la completa solo se ve en el detalle). */
export function enmascararCedula(c: string): string {
  const letra = c[0];
  const nums = c.slice(1);
  if (nums.length <= 4) return `${letra}-${'•'.repeat(nums.length)}`;
  return `${letra}-${nums.slice(0, 2)}${'•'.repeat(nums.length - 4)}${nums.slice(-2)}`;
}

// ---------- Código de acceso ----------

// Sin I, L, O, 0, 1 para evitar confusiones: 31 símbolos, 8 caracteres = unos 40 bits.
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Quita espacios y guiones y pasa a mayúsculas. Es la forma en que se guarda y se compara. */
export function normalizarCodigo(raw: unknown): string {
  return typeof raw === 'string' ? raw.toUpperCase().replace(/[\s-]/g, '') : '';
}

/** Genera un código aleatorio sin sesgo (muestreo por rechazo). */
export function generarCodigo(largo = 8): string {
  const limite = 256 - (256 % ALFABETO.length);
  let salida = '';
  while (salida.length < largo) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    for (const b of bytes) {
      if (b < limite && salida.length < largo) salida += ALFABETO[b % ALFABETO.length];
    }
  }
  return salida;
}

/** Clave temporal: los últimos 4 dígitos de la cédula (V12345678 -> 5678). */
export function ultimosCuatro(cedula: string): string {
  return cedula.replace(/\D/g, '').slice(-4);
}

/** ABCD2345 -> ABCD-2345, solo para mostrar. */
export function formatearCodigo(c: string): string {
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

const COMUNES = new Set(['12345678', '123456789', '1234567890', 'PASSWORD', 'CONTRASENA', 'QWERTY12', 'QWERTYUI', 'ABCD1234', '11111111', '00000000']);

/** Devuelve un mensaje de error si el código que escribió el docente es débil; null si sirve. */
export function validarCodigoPersonalizado(codigo: string, cedula: string): string | null {
  if (codigo.length < 8) return 'El código debe tener al menos 8 caracteres.';
  if (codigo.length > 40) return 'El código es demasiado largo.';
  if (!/^[A-Z0-9]+$/.test(codigo)) return 'El código solo puede tener letras y números.';
  if (codigo === cedula || codigo === cedula.slice(1)) return 'El código no puede ser la cédula.';
  if (COMUNES.has(codigo) || /^(.)\1+$/.test(codigo)) return 'Ese código es demasiado común.';
  return null;
}

// ---------- Hash del código (Argon2id) ----------

export async function hashCodigo(codigo: string): Promise<string> {
  return await argon2id({
    password: codigo,
    salt: crypto.getRandomValues(new Uint8Array(16)),
    parallelism: 1,
    iterations: 3,
    memorySize: 19456, // 19 MiB
    hashLength: 32,
    outputType: 'encoded',
  });
}

export async function verificarCodigo(codigo: string, hash: string): Promise<boolean> {
  try {
    return await argon2Verify({ password: codigo, hash });
  } catch {
    return false;
  }
}

let hashFalso: string | null = null;
/** Gasta el mismo tiempo que una verificación real (para no delatar si la cédula existe). */
export async function verificacionFalsa(codigo: string): Promise<void> {
  hashFalso ??= await hashCodigo('verificacion-falsa-' + crypto.randomUUID());
  await verificarCodigo(codigo, hashFalso);
}

// ---------- Cédula en reposo: AES-GCM + HMAC de búsqueda ----------

const b64 = {
  a: (u: Uint8Array) => btoa(String.fromCharCode(...u)),
  de: (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)),
};

// Cifrado de la cédula (AES-GCM, con soporte de CEDULA_KEY_ANTERIOR para rotar) y HMAC de búsqueda: ver cedula.ts.
export { busquedaCedula, cifrar, descifrar, descifrarConClave, planRecifrado } from './cedula.ts';

// ---------- Tokens de sesión ----------

export function tokenAleatorio(): string {
  return b64.a(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256Hex(texto: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(texto)));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
}
