// Preguntas con IA a partir de un PDF (solo docente con 2FA y acceso a la universidad). Se despliega CON verificación de JWT.
// Cuerpo: { accion, universidad_id, ... }
//   subir   { curso_id }  -> enlace de subida firmado para un PDF (bucket privado fuentes_ia, máx. 10 MB, sirve una vez)
//   generar { curso_id, ruta, archivo_nombre, tipo, cantidad, tema? }
//           -> lee el PDF, lo manda al proveedor de IA, guarda borradores (pregunta_ia) y BORRA el PDF.
// Los borradores no entran al banco hasta que el docente los acepta (funciones ia_aceptar / ia_editar / ia_descartar, directo con su JWT).
// Secretos: IA_PROVEEDOR (gemini | openai | simulado), IA_MODELO, GEMINI_API_KEY u OPENAI_API_KEY,
//           IA_TOPE_MENSUAL_USD (5 por defecto, por docente), IA_MAX_POR_DIA (10 por defecto), IA_PRECIO_ENTRADA / IA_PRECIO_SALIDA (opcionales).
import { clienteAdmin, ErrorHttp, esUuid, exigirDocente, json, leerJson, responderError } from '../_shared/comun.ts';
import { configDesdeEntorno, ErrorIA, generarPreguntas, MAX_PDF_BYTES, MAX_PREGUNTAS, type TipoGeneracion } from '../_shared/ia.ts';

const BUCKET = 'fuentes_ia';
const TIPOS: TipoGeneracion[] = ['opcion_multiple', 'verdadero_falso', 'respuesta_corta', 'mixto'];

const ERRORES_BASE: Record<string, [number, string]> = {
  ia_en_curso: [409, 'Ya tienes una generación en curso. Espera a que termine.'],
  ia_limite_diario: [429, 'Llegaste al límite de generaciones de hoy. Intenta mañana.'],
  ia_tope_mensual: [429, 'Llegaste al tope de gasto de IA de este mes.'],
  datos_invalidos: [400, 'Datos inválidos (revisa la unidad curricular, el tipo y la cantidad).'],
};
function traducirBase(e: { message?: string } | null): never {
  const k = Object.keys(ERRORES_BASE).find((x) => e?.message?.includes(x));
  if (k) throw new ErrorHttp(ERRORES_BASE[k][0], ERRORES_BASE[k][1], k);
  throw new Error(e?.message ?? 'Error desconocido');
}
const ESTADO_IA: Record<string, number> = { sin_clave: 503, config: 503, proveedor_limite: 429, proveedor_error: 502, respuesta_invalida: 502, contenido_bloqueado: 422 };

const numeroEnv = (k: string, defecto: number) => {
  const n = Number(Deno.env.get(k));
  return Number.isFinite(n) && n >= 0 && Deno.env.get(k) !== '' && Deno.env.get(k) !== undefined ? n : defecto;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json(req, {}, 204);
  if (req.method !== 'POST') return json(req, { error: 'Método no permitido' }, 405);

  try {
    const admin = clienteAdmin();
    const cuerpo = await leerJson(req);
    const { docenteId, universidadId } = await exigirDocente(req, admin, cuerpo.universidad_id);
    if (!esUuid(cuerpo.curso_id)) throw new ErrorHttp(400, 'Falta la unidad curricular');
    const cursoId = cuerpo.curso_id;
    const { data: curso } = await admin.from('curso').select('id').eq('id', cursoId).eq('universidad_id', universidadId).eq('estado', 'activo').maybeSingle();
    if (!curso) throw new ErrorHttp(404, 'Unidad curricular no encontrada');

    switch (cuerpo.accion) {
      case 'subir': {
        // Configuración mínima antes de dejar subir nada: si la IA no está lista, mejor avisar ya.
        try { configDesdeEntorno((k) => Deno.env.get(k)); } catch (e) { if (e instanceof ErrorIA) throw new ErrorHttp(503, 'La IA no está configurada en el servidor.'); throw e; }
        const ruta = `${universidadId}/${docenteId}/${crypto.randomUUID()}.pdf`;
        const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(ruta);
        if (error || !data) throw new Error(error?.message ?? 'No se pudo preparar la subida');
        return json(req, { ruta, token: data.token, max_bytes: MAX_PDF_BYTES });
      }

      case 'generar': {
        const tipo = cuerpo.tipo as TipoGeneracion;
        const cantidad = Number(cuerpo.cantidad);
        const ruta = String(cuerpo.ruta ?? '');
        const nombre = typeof cuerpo.archivo_nombre === 'string' ? cuerpo.archivo_nombre.trim().slice(0, 200) : '';
        const tema = typeof cuerpo.tema === 'string' && cuerpo.tema.trim() ? cuerpo.tema.trim().slice(0, 80) : null;
        if (!TIPOS.includes(tipo)) throw new ErrorHttp(400, 'Tipo de pregunta inválido');
        if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_PREGUNTAS) throw new ErrorHttp(400, `La cantidad debe ser de 1 a ${MAX_PREGUNTAS}`);
        if (!nombre) throw new ErrorHttp(400, 'Falta el nombre del archivo');
        // Solo se acepta un archivo subido por este mismo docente a esta misma universidad.
        if (!ruta.startsWith(`${universidadId}/${docenteId}/`) || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.pdf$/i.test(ruta)) {
          throw new ErrorHttp(400, 'Archivo inválido');
        }

        let cfg;
        try { cfg = configDesdeEntorno((k) => Deno.env.get(k)); } catch (e) { if (e instanceof ErrorIA) throw new ErrorHttp(503, 'La IA no está configurada en el servidor.'); throw e; }

        try {
          const { data: blob, error: eDesc } = await admin.storage.from(BUCKET).download(ruta);
          if (eDesc || !blob) throw new ErrorHttp(404, 'No se encontró el PDF. Súbelo de nuevo.');
          const pdf = new Uint8Array(await blob.arrayBuffer());
          if (pdf.length === 0 || pdf.length > MAX_PDF_BYTES) throw new ErrorHttp(413, 'El PDF debe pesar menos de 10 MB.');
          if (String.fromCharCode(...pdf.subarray(0, 5)) !== '%PDF-') throw new ErrorHttp(400, 'El archivo no es un PDF válido.');

          const { data: trabajoId, error: eIni } = await admin.rpc('ia_iniciar_trabajo', {
            p_universidad: universidadId, p_docente: docenteId, p_curso: cursoId, p_archivo_nombre: nombre, p_tipo: tipo, p_cantidad: cantidad, p_tema: tema,
            p_proveedor: cfg.proveedor, p_modelo: cfg.modelo,
            p_tope_mensual: numeroEnv('IA_TOPE_MENSUAL_USD', 5), p_max_dia: Math.max(1, Math.floor(numeroEnv('IA_MAX_POR_DIA', 10))),
          });
          if (eIni) traducirBase(eIni);

          try {
            const r = await generarPreguntas(cfg, pdf, { tipo, cantidad, tema, archivoNombre: nombre });
            if (r.preguntas.length === 0) {
              // El proveedor respondió pero nada sirvió: se cierra con error (y se cobra lo gastado).
              await admin.rpc('ia_fallar_trabajo', { p_universidad: universidadId, p_trabajo: trabajoId, p_mensaje: 'La IA no pudo armar preguntas válidas con este documento.', p_tokens_entrada: r.tokensEntrada, p_tokens_salida: r.tokensSalida, p_costo: r.costoUsd });
              throw new ErrorHttp(422, 'La IA no pudo armar preguntas válidas con este documento. Prueba con otro PDF o con menos preguntas.');
            }
            const { data: res, error: eGuardar } = await admin.rpc('ia_guardar_resultado', {
              p_universidad: universidadId, p_trabajo: trabajoId, p_preguntas: r.preguntas, p_rechazadas: r.rechazadas,
              p_tokens_entrada: r.tokensEntrada, p_tokens_salida: r.tokensSalida, p_costo: r.costoUsd,
            });
            if (eGuardar) throw eGuardar;
            return json(req, { trabajo_id: trabajoId, generadas: res?.generadas ?? 0, rechazadas: res?.rechazadas ?? 0, costo_usd: r.costoUsd });
          } catch (e) {
            if (e instanceof ErrorHttp) throw e;
            // Cierra el trabajo para que no bloquee al docente y registra lo gastado, si el proveedor ya cobró.
            const t = (e as { tokens?: { entrada: number; salida: number }; costoUsd?: number }) ?? {};
            const msg = e instanceof ErrorIA ? e.message : 'Error interno al procesar la respuesta.';
            await admin.rpc('ia_fallar_trabajo', { p_universidad: universidadId, p_trabajo: trabajoId, p_mensaje: msg, p_tokens_entrada: t.tokens?.entrada ?? 0, p_tokens_salida: t.tokens?.salida ?? 0, p_costo: t.costoUsd ?? 0 });
            if (e instanceof ErrorIA) throw new ErrorHttp(ESTADO_IA[e.codigo] ?? 502, e.message, e.codigo);
            throw e;
          }
        } finally {
          // El PDF no se conserva: se borra pase lo que pase.
          await admin.storage.from(BUCKET).remove([ruta]).catch(() => {});
        }
      }

      default:
        throw new ErrorHttp(400, 'Acción desconocida');
    }
  } catch (e) {
    return responderError(req, e);
  }
});
