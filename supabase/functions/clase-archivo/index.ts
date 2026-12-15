// Entrega el HTML de una clase SUBIDA DESDE EL PANEL (guardada en el bucket privado `clases`).
// Solo la llama la función de Vercel /api/clase, de servidor a servidor, con el mismo pase firmado que ya valida
// matrícula o rol de docente. Aquí se vuelve a verificar la firma (CLASES_SECRETO) y que la clase siga existiendo.
// Se despliega con --no-verify-jwt (la autorización es el pase). Cuerpo: { p: <pase> }. Responde el HTML como texto.
import { clienteAdmin, ErrorHttp, json, leerJson, responderError } from '../_shared/comun.ts';
import { verificarPase } from '../_shared/pase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json(req, {}, 204);
  if (req.method !== 'POST') return json(req, { error: 'Método no permitido' }, 405);

  try {
    const secreto = Deno.env.get('CLASES_SECRETO') ?? '';
    if (secreto.length < 32) throw new ErrorHttp(503, 'Las clases todavía no están activadas.');
    const cuerpo = await leerJson(req);
    const pase = await verificarPase(secreto, cuerpo.p);
    if (!pase) throw new ErrorHttp(403, 'Este enlace ya no sirve.');

    const admin = clienteAdmin();
    // El pase debe corresponder a una clase que existe de verdad en esa universidad.
    const { data: clase } = await admin.from('clase').select('id').eq('id', pase.c).eq('universidad_id', pase.u).eq('archivo', pase.a).maybeSingle();
    if (!clase) throw new ErrorHttp(404, 'No se encontró esta clase.');

    const { data, error } = await admin.storage.from('clases').download(`${pase.u}/${pase.a}.html`);
    if (error || !data) throw new ErrorHttp(404, 'No se encontró el archivo de esta clase.');
    return new Response(await data.text(), {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  } catch (e) {
    return responderError(req, e);
  }
});
