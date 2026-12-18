// Cédula en reposo: AES-256-GCM (CEDULA_KEY) y HMAC de búsqueda (PEPPER).
// Vive aparte de seguridad.ts para poder probarse con Node (`npm run test:cedula`): no importa nada de Deno ni de npm:.
//
// Secretos (supabase secrets set ...):
//   CEDULA_KEY           clave AES de 32 bytes en base64 (openssl rand -base64 32). Con ella se CIFRA y se descifra.
//   CEDULA_KEY_ANTERIOR  (opcional) la clave vieja, SOLO mientras dura una rotación: si una cédula no se puede
//                        abrir con la nueva, se intenta con esta. Ver docs/seguridad/rotacion-cedula-key.md.
//   PEPPER               texto aleatorio largo para el HMAC de búsqueda (todavía no se puede rotar).
//
// Formato guardado: `iv.texto` en base64 (no cambia). AES-GCM autentica, así que abrir con una clave equivocada
// siempre falla y nunca devuelve basura: por eso probar una segunda clave es seguro.

const enc = new TextEncoder();
const b64 = {
  a: (u: Uint8Array) => btoa(String.fromCharCode(...u)),
  de: (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)),
};

function leer(nombre: string): string | undefined {
  const v = Deno.env.get(nombre);
  return v && v.trim() ? v.trim() : undefined;
}

function secreto(nombre: string): string {
  const v = leer(nombre);
  if (!v) throw new Error(`Falta el secreto ${nombre}`);
  return v;
}

async function importarClave(nombre: string, valor: string): Promise<CryptoKey> {
  // base64 inválido: mismo mensaje claro que un largo incorrecto
  const raw = (() => { try { return b64.de(valor); } catch { return new Uint8Array(0); } })();
  if (raw.length !== 32) throw new Error(`${nombre} debe ser de 32 bytes en base64`);
  return await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

const claveActual = () => importarClave('CEDULA_KEY', secreto('CEDULA_KEY'));

/** La clave vieja de una rotación en curso, o null si no hay (el caso normal). */
async function claveAnterior(): Promise<CryptoKey | null> {
  const v = leer('CEDULA_KEY_ANTERIOR');
  return v ? await importarClave('CEDULA_KEY_ANTERIOR', v) : null;
}

async function abrir(valor: string, clave: CryptoKey): Promise<string> {
  const [iv, ct] = valor.split('.');
  const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.de(iv) }, clave, b64.de(ct));
  return new TextDecoder().decode(claro);
}

/** Cifra SIEMPRE con la clave actual. */
export async function cifrar(texto: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await claveActual(), enc.encode(texto)));
  return `${b64.a(iv)}.${b64.a(ct)}`;
}

/** Descifra con la clave actual y, solo si falla y existe CEDULA_KEY_ANTERIOR, con la anterior. */
export async function descifrar(valor: string): Promise<string> {
  return (await descifrarConClave(valor)).texto;
}

/** Como `descifrar`, pero dice con cuál clave se pudo abrir (para saber qué filas faltan por recifrar). */
export async function descifrarConClave(valor: string): Promise<{ texto: string; clave: 'actual' | 'anterior' }> {
  try {
    return { texto: await abrir(valor, await claveActual()), clave: 'actual' };
  } catch (e) {
    const vieja = await claveAnterior();
    if (!vieja) throw e;
    try {
      return { texto: await abrir(valor, vieja), clave: 'anterior' };
    } catch {
      throw e; // ninguna de las dos sirve: se informa el error original
    }
  }
}

export type PlanRecifrado =
  | { estado: 'actual'; texto: string } //             ya está con la clave nueva: no hay nada que hacer
  | { estado: 'anterior'; texto: string; nuevo: string } // se abrió con la vieja: `nuevo` ya está cifrado con la nueva y comprobado
  | { estado: 'ilegible' }; //                          ninguna clave la abre

/** Decide qué hacer con una cédula cifrada al rotar. No escribe nada. Nunca devuelve `nuevo` sin comprobar que se abre con la clave actual. */
export async function planRecifrado(valor: string): Promise<PlanRecifrado> {
  let r: { texto: string; clave: 'actual' | 'anterior' };
  try {
    r = await descifrarConClave(valor);
  } catch {
    return { estado: 'ilegible' };
  }
  if (r.clave === 'actual') return { estado: 'actual', texto: r.texto };
  const nuevo = await cifrar(r.texto);
  if ((await abrir(nuevo, await claveActual())) !== r.texto) return { estado: 'ilegible' };
  return { estado: 'anterior', texto: r.texto, nuevo };
}

/** HMAC-SHA256 de la cédula normalizada: permite buscar sin guardar la cédula en claro. */
export async function busquedaCedula(cedula: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secreto('PEPPER')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const firma = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(cedula)));
  return Array.from(firma, (b) => b.toString(16).padStart(2, '0')).join('');
}
