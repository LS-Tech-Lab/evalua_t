// La IA sugiere la nota de UNA respuesta de desarrollo (solo docente con 2FA). Se despliega CON verificación de JWT.
// Cuerpo: { universidad_id, respuesta_id }. No guarda ninguna nota: eso lo hace el docente con calificar_respuesta.
// Al proveedor solo van la pregunta, los criterios, el puntaje máximo y la respuesta (sin nombre ni cédula).
// Secretos: los de ia-preguntas, más IA_MAX_SUGERENCIAS_DIA (100 por defecto).
import { clienteAdmin, ErrorHttp, esUuid, exigirDocente, json, leerJson, responderError } from '../_shared/comun.ts';
import { configDesdeEntorno, ErrorIA, sugerirNota } from '../_shared/ia.ts';

const ERRORES_BASE: Record<string, [number, string]> = {
  ia_respuesta_vacia: [400, 'La respuesta está en blanco: no hay nada que corregir.'],
  ia_sin_criterios: [400, 'Guarda primero los criterios de corrección de esta pregunta.'],
  ia_en_curso: [409, 'Ya se está corrigiendo esta respuesta. Espera un momento.'],
  ia_limite_diario: [429, 'Llegaste al límite de sugerencias de hoy. Intenta mañana.'],
  ia_tope_mensual: [429, 'Llegaste al tope de gasto de IA de este mes.'],
  datos_invalidos: [400, 'Esa respuesta no se puede corregir con IA.'],
};
const ESTADO_IA: Record<string, number> = { sin_clave: 503, config: 503, proveedor_limite: 429, proveedor_error: 502, respuesta_invalida: 502, contenido_bloqueado: 422 };

const numeroEnv = (k: string, defecto: number) => {
  const v = Deno.env.get(k);
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isFinite(n) && n >= 0 ? n : defecto;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json(req, {}, 204);
  if (req.method !== 'POST') return json(req, { error: 'Método no permitido' }, 405);

  try {
    const admin = clienteAdmin();
    const cuerpo = await leerJson(req);
    const { docenteId, universidadId } = await exigirDocente(req, admin, cuerpo.universidad_id);
    if (!esUuid(cuerpo.respuesta_id)) throw new ErrorHttp(400, 'Falta la respuesta');

    let cfg;
    try { cfg = configDesdeEntorno((k) => Deno.env.get(k)); } catch (e) { if (e instanceof ErrorIA) throw new ErrorHttp(503, 'La IA no está configurada en el servidor.'); throw e; }
    if (cfg.proveedor !== 'simulado' && !cfg.clave) throw new ErrorHttp(503, 'La IA no está configurada en el servidor.');

    const { data, error } = await admin.rpc('ia_iniciar_sugerencia', {
      p_universidad: universidadId, p_docente: docenteId, p_respuesta: cuerpo.respuesta_id, p_proveedor: cfg.proveedor, p_modelo: cfg.modelo,
      p_tope_mensual: numeroEnv('IA_TOPE_MENSUAL_USD', 5), p_max_dia: Math.max(1, Math.floor(numeroEnv('IA_MAX_SUGERENCIAS_DIA', 100))),
    });
    if (error) {
      const k = Object.keys(ERRORES_BASE).find((x) => error.message?.includes(x));
      if (k) throw new ErrorHttp(ERRORES_BASE[k][0], ERRORES_BASE[k][1], k);
      throw new Error(error.message);
    }

    const terminar = (resultado: unknown, mensaje: string | null, entrada: number, salida: number, costo: number) =>
      admin.rpc('ia_terminar_sugerencia', { p_universidad: universidadId, p_id: data.id, p_resultado: resultado, p_error: mensaje, p_tokens_entrada: entrada, p_tokens_salida: salida, p_costo: costo });
    try {
      const vars = (data.vars ?? {}) as Record<string, number>;
      const enunciado = String(data.enunciado).replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]).replace('.', ',') : m));
      const r = await sugerirNota(cfg, { enunciado, criterios: data.criterios, respuesta: data.respuesta, maximo: Number(data.maximo) });
      const { error: e2 } = await terminar(r.sugerencia, null, r.tokensEntrada, r.tokensSalida, r.costoUsd);
      if (e2) throw new Error(e2.message);
      return json(req, { sugerencia: r.sugerencia, costo_usd: r.costoUsd });
    } catch (e) {
      const t = e as { tokens?: { entrada: number; salida: number }; costoUsd?: number };
      await terminar(null, e instanceof ErrorIA ? e.message : 'Error interno al procesar la respuesta.', t.tokens?.entrada ?? 0, t.tokens?.salida ?? 0, t.costoUsd ?? 0);
      if (e instanceof ErrorIA) throw new ErrorHttp(ESTADO_IA[e.codigo] ?? 502, e.message, e.codigo);
      throw e;
    }
  } catch (e) {
    return responderError(req, e);
  }
});
