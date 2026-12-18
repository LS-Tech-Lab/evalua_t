#!/usr/bin/env node
// Mantenimiento al rotar CEDULA_KEY: pasa las cédulas guardadas a la clave nueva, por tandas, hasta terminar.
// Guía completa (léela antes): docs/seguridad/rotacion-cedula-key.md
//
// Uso (desde tu equipo; el token NO se escribe en ningún archivo):
//   SUPABASE_URL=https://<proyecto>.supabase.co UNIVERSIDAD_ID=<uuid> DOCENTE_JWT=<token> node scripts/recifrar-cedulas.mjs --simular
//   … mismas variables, sin --simular, para recifrar de verdad.
//
// DOCENTE_JWT es tu sesión de docente (con 2FA, aal2). Se saca con la app abierta y la sesión iniciada, en la consola del navegador:
//   JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.endsWith('-auth-token')))).access_token
// Dura 1 hora. No lo compartas ni lo pegues en el chat.
//
// Termina con código 0 solo si todo quedó bien: 0 ilegibles, 0 conflictos y 0 diferencias de búsqueda (PEPPER).

const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const jwt = process.env.DOCENTE_JWT || '';
const universidad = process.env.UNIVERSIDAD_ID || '';
const apikey = process.env.SUPABASE_ANON_KEY || '';
const simular = process.argv.includes('--simular');
const limite = Number(process.env.TANDA || 50);

if (!url || !jwt || !universidad) {
  console.error('Faltan variables: SUPABASE_URL, DOCENTE_JWT y UNIVERSIDAD_ID. Mira el encabezado de este archivo.');
  process.exit(2);
}

export async function recifrar(llamar) {
  const t = { tandas: 0, revisadas: 0, ya_nuevas: 0, recifradas: 0, por_recifrar: 0, ilegibles: [], busqueda_distinta: 0, conflictos: 0 };
  let desde = null;
  do {
    const r = await llamar({ accion: 'recifrar_cedulas', universidad_id: universidad, simular, limite, desde });
    t.tandas++;
    for (const k of ['revisadas', 'ya_nuevas', 'recifradas', 'por_recifrar', 'busqueda_distinta', 'conflictos']) t[k] += r[k] || 0;
    t.ilegibles.push(...(r.ilegibles || []));
    desde = r.siguiente;
  } while (desde);
  return t;
}

async function llamarFuncion(cuerpo) {
  const res = await fetch(`${url}/functions/v1/admin-estudiantes`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${jwt}`, ...(apikey ? { apikey } : {}), 'x-requested-with': 'plataforma' },
    body: JSON.stringify(cuerpo),
  });
  const datos = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`La función respondió ${res.status}: ${datos.error || 'sin detalle'}`);
  return datos;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const t = await recifrar(llamarFuncion);
    console.log(simular ? 'SIMULACIÓN (no se cambió nada)' : 'RECIFRADO');
    console.log(`Tandas: ${t.tandas} · Revisadas: ${t.revisadas}`);
    console.log(`Ya con la clave nueva: ${t.ya_nuevas}`);
    console.log(simular ? `Faltan por recifrar: ${t.por_recifrar}` : `Recifradas ahora: ${t.recifradas}`);
    console.log(`Ilegibles (ninguna clave las abre): ${t.ilegibles.length}${t.ilegibles.length ? ' → ids: ' + t.ilegibles.join(', ') : ''}`);
    console.log(`Con huella de búsqueda distinta (revisar PEPPER): ${t.busqueda_distinta}`);
    console.log(`Conflictos (cambiaron mientras tanto; repite el comando): ${t.conflictos}`);
    process.exit(t.ilegibles.length || t.busqueda_distinta || t.conflictos ? 1 : 0);
  } catch (e) {
    console.error(String(e.message || e));
    process.exit(1);
  }
}
