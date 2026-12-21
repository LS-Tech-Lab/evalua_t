// Administración de estudiantes y códigos (solo docente con 2FA y acceso a la universidad).
// Cuerpo: { accion, universidad_id, ... }. Acciones:
//   listar, crear, importar, regenerar_codigo, revocar_codigo, desbloquear, renombrar,
//   exportar_ficha (JSON con lo que esta universidad guarda de UN estudiante; cédula solo enmascarada),
//   retirar_de_curso (lo quita de UNA unidad curricular, sin borrar nada), borrar_total (lo borra de toda la universidad),
//   recifrar_cedulas (mantenimiento al rotar CEDULA_KEY: ver docs/seguridad/rotacion-cedula-key.md)
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { auditar, clienteAdmin, ErrorHttp, esUuid, exigirDocente, json, leerJson, responderError } from '../_shared/comun.ts';
import {
  busquedaCedula, cifrar, descifrar, enmascararCedula, planRecifrado, formatearCodigo, generarCodigo, hashCodigo,
  normalizarCedula, normalizarCodigo, ultimosCuatro, validarCodigoPersonalizado, verificarCodigo,
} from '../_shared/seguridad.ts';

// El hash Argon2 es costoso: se procesan pocas filas por petición; el navegador envía por tandas.
const MAX_FILAS_POR_PETICION = 10;

type Fila = { nombre?: unknown; cedula?: unknown; codigo?: unknown };
type Preparada = { nombre: string; cedula: string; codigoPersonalizado: string | null };

const MSG_CLAVE_REPETIDA = 'Esta cédula ya usa esa clave en otra universidad. Usa un código normal para esta.';

function texto(v: unknown, min: number, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/\s+/g, ' ');
  return t.length >= min && t.length <= max ? t : null;
}

function prepararFila(f: Fila, claveCedula = false): Preparada | string {
  const nombre = texto(f.nombre, 2, 160);
  if (!nombre) return 'Nombre inválido (2 a 160 caracteres)';
  const cedula = normalizarCedula(f.cedula);
  if (!cedula) return 'Cédula inválida';
  let codigoPersonalizado: string | null = null;
  const crudo = typeof f.codigo === 'string' ? f.codigo.trim() : '';
  if (claveCedula) {
    codigoPersonalizado = ultimosCuatro(cedula); // modo temporal: se omite la validación de código fuerte
  } else if (crudo) {
    codigoPersonalizado = normalizarCodigo(crudo);
    const err = validarCodigoPersonalizado(codigoPersonalizado, cedula);
    if (err) return err;
  }
  return { nombre, cedula, codigoPersonalizado };
}

/** ¿Algún otro código activo de esta cédula (en cualquier universidad) coincide con este? */
async function codigoOcupadoPorCedula(admin: SupabaseClient, busqueda: string, codigo: string, excluirMembresia?: string): Promise<boolean> {
  const { data: est } = await admin.from('estudiante').select('id').eq('cedula_busqueda', busqueda).maybeSingle();
  if (!est) return false;
  const { data: mems } = await admin.from('membresia').select('id').eq('estudiante_id', est.id);
  const ids = (mems ?? []).map((m) => m.id).filter((id) => id !== excluirMembresia);
  if (!ids.length) return false;
  const { data: cods } = await admin.from('codigo_acceso').select('hash').in('membresia_id', ids).eq('estado', 'activo');
  for (const c of cods ?? []) if (await verificarCodigo(codigo, c.hash)) return true;
  return false;
}

/** Devuelve el código a usar (personalizado o generado) garantizando que no se repita para esa cédula. */
async function elegirCodigo(admin: SupabaseClient, busqueda: string, personalizado: string | null, excluirMembresia?: string): Promise<string> {
  if (personalizado) {
    if (await codigoOcupadoPorCedula(admin, busqueda, personalizado, excluirMembresia)) {
      throw new ErrorHttp(400, 'Ese código no está disponible, elige otro.');
    }
    return personalizado;
  }
  for (let i = 0; i < 5; i++) {
    const c = generarCodigo();
    if (!(await codigoOcupadoPorCedula(admin, busqueda, c, excluirMembresia))) return c;
  }
  throw new Error('No se pudo generar un código libre');
}

async function exigirCurso(admin: SupabaseClient, universidadId: string, cursoId: unknown): Promise<string> {
  if (!esUuid(cursoId)) throw new ErrorHttp(400, 'Falta la unidad curricular');
  const { data } = await admin.from('curso').select('id').eq('id', cursoId).eq('universidad_id', universidadId).maybeSingle();
  if (!data) throw new ErrorHttp(404, 'Unidad curricular no encontrada');
  return cursoId;
}

async function exigirMembresia(admin: SupabaseClient, universidadId: string, membresiaId: unknown): Promise<string> {
  if (!esUuid(membresiaId)) throw new ErrorHttp(400, 'Falta el estudiante');
  const { data } = await admin.from('membresia').select('id').eq('id', membresiaId).eq('universidad_id', universidadId).maybeSingle();
  if (!data) throw new ErrorHttp(404, 'Estudiante no encontrado');
  return membresiaId;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json(req, {}, 204);
  if (req.method !== 'POST') return json(req, { error: 'Método no permitido' }, 405);

  try {
    const admin = clienteAdmin();
    const cuerpo = await leerJson(req);
    const { docenteId, universidadId } = await exigirDocente(req, admin, cuerpo.universidad_id);

    switch (cuerpo.accion) {
      // ------------------------------------------------------------ listar
      case 'listar': {
        const curso = cuerpo.curso_id ? await exigirCurso(admin, universidadId, cuerpo.curso_id) : null;
        const { data, error } = await admin.rpc('admin_listar_estudiantes', { p_universidad: universidadId, p_curso: curso });
        if (error) throw error;
        const filas = await Promise.all((data ?? []).map(async (r: Record<string, unknown>) => ({
          membresia_id: r.membresia_id,
          nombre: r.nombre,
          estado: r.estado,
          cedula: enmascararCedula(await descifrar(r.cedula_cifrada as string)),
          bloqueado_hasta: r.bloqueado_hasta,
          codigo_estado: r.codigo_estado,
          ultimo_uso: r.ultimo_uso,
          cursos: r.cursos,
        })));
        return json(req, { estudiantes: filas });
      }

      // ------------------------------------------------------------- crear
      case 'crear':
      case 'importar': {
        const cursoId = await exigirCurso(admin, universidadId, cuerpo.curso_id);
        const filasEntrada: Fila[] = cuerpo.accion === 'crear'
          ? [{ nombre: cuerpo.nombre, cedula: cuerpo.cedula, codigo: cuerpo.codigo }]
          : (Array.isArray(cuerpo.filas) ? cuerpo.filas : []);
        if (!filasEntrada.length) throw new ErrorHttp(400, 'No hay filas');
        if (filasEntrada.length > MAX_FILAS_POR_PETICION) throw new ErrorHttp(400, `Máximo ${MAX_FILAS_POR_PETICION} filas por petición`);
        const confirmar = cuerpo.accion === 'crear' || cuerpo.confirmar === true;
        const claveCedula = cuerpo.clave_cedula === true;

        const vistos = new Set<string>();
        const salida: Record<string, unknown>[] = [];

        for (let i = 0; i < filasEntrada.length; i++) {
          const p = prepararFila(filasEntrada[i] ?? {}, claveCedula);
          if (typeof p === 'string') { salida.push({ fila: i, estado: 'error', mensaje: p }); continue; }
          const base = { fila: i, nombre: p.nombre, cedula: enmascararCedula(p.cedula) };
          if (vistos.has(p.cedula)) { salida.push({ ...base, estado: 'error', mensaje: 'Cédula repetida en el archivo' }); continue; }
          vistos.add(p.cedula);

          const busqueda = await busquedaCedula(p.cedula);
          const existente = await admin.rpc('buscar_membresia', { p_universidad: universidadId, p_cedula_busqueda: busqueda });
          const membresiaId = existente.data as string | null;

          if (membresiaId) {
            const { data: ya } = await admin.from('matricula').select('id').eq('curso_id', cursoId).eq('membresia_id', membresiaId).eq('universidad_id', universidadId).eq('estado', 'activa').maybeSingle();
            if (ya) { salida.push({ ...base, estado: 'error', mensaje: 'Ya está matriculado en esta unidad curricular' }); continue; }
            if (confirmar) {
              const { error } = await admin.rpc('matricular_membresia', { p_universidad: universidadId, p_curso: cursoId, p_membresia: membresiaId, p_actor: docenteId });
              if (error) throw error;
            }
            salida.push({ ...base, estado: 'existente', mensaje: 'Ya existía en esta universidad; se matricula en la unidad curricular (conserva su código)' });
            continue;
          }

          if (!confirmar) { salida.push({ ...base, estado: 'nuevo' }); continue; }

          try {
            const codigo = await elegirCodigo(admin, busqueda, p.codigoPersonalizado);
            const { error } = await admin.rpc('alta_membresia', {
              p_universidad: universidadId, p_curso: cursoId, p_nombre: p.nombre,
              p_cedula_cifrada: await cifrar(p.cedula), p_cedula_busqueda: busqueda,
              p_codigo_hash: await hashCodigo(codigo), p_actor: docenteId,
            });
            if (error) throw error;
            salida.push({ ...base, estado: 'creado', codigo: formatearCodigo(codigo) }); // se muestra UNA vez
          } catch (e) {
            if (e instanceof ErrorHttp) salida.push({ ...base, estado: 'error', mensaje: claveCedula ? MSG_CLAVE_REPETIDA : e.message });
            else throw e;
          }
        }
        return json(req, { filas: salida });
      }

      // ------------------------------------------------- regenerar / revocar
      case 'regenerar_codigo': {
        const membresiaId = await exigirMembresia(admin, universidadId, cuerpo.membresia_id);
        const { data: mem } = await admin.from('membresia').select('estudiante_id').eq('id', membresiaId).eq('universidad_id', universidadId).single();
        const { data: est } = await admin.from('estudiante').select('cedula_cifrada, cedula_busqueda').eq('id', mem!.estudiante_id).single();

        let personalizado: string | null = null;
        if (cuerpo.clave_cedula === true) {
          personalizado = ultimosCuatro(await descifrar(est!.cedula_cifrada));
        } else if (typeof cuerpo.codigo === 'string' && cuerpo.codigo.trim()) {
          personalizado = normalizarCodigo(cuerpo.codigo);
          const err = validarCodigoPersonalizado(personalizado, await descifrar(est!.cedula_cifrada));
          if (err) throw new ErrorHttp(400, err);
        }
        let codigo: string;
        try { codigo = await elegirCodigo(admin, est!.cedula_busqueda, personalizado, membresiaId); }
        catch (e) {
          if (cuerpo.clave_cedula === true && e instanceof ErrorHttp) throw new ErrorHttp(400, MSG_CLAVE_REPETIDA);
          throw e;
        }
        const { error } = await admin.rpc('regenerar_codigo', {
          p_universidad: universidadId, p_membresia: membresiaId, p_hash: await hashCodigo(codigo), p_actor: docenteId,
        });
        if (error) throw error;
        return json(req, { codigo: formatearCodigo(codigo) });
      }

      case 'revocar_codigo': {
        const membresiaId = await exigirMembresia(admin, universidadId, cuerpo.membresia_id);
        const { error } = await admin.rpc('revocar_codigo', { p_universidad: universidadId, p_membresia: membresiaId, p_actor: docenteId });
        if (error) throw error;
        return json(req, { ok: true });
      }

      case 'desbloquear': {
        const membresiaId = await exigirMembresia(admin, universidadId, cuerpo.membresia_id);
        const { error } = await admin.rpc('desbloquear_estudiante', { p_universidad: universidadId, p_membresia: membresiaId, p_actor: docenteId });
        if (error) throw error;
        return json(req, { ok: true });
      }

      // ---------------------------------------------------------- renombrar
      // Corrige el nombre del estudiante en esta universidad. La cédula no se puede cambiar desde aquí.
      case 'renombrar': {
        const membresiaId = await exigirMembresia(admin, universidadId, cuerpo.membresia_id);
        const nombre = texto(cuerpo.nombre, 2, 160);
        if (!nombre) throw new ErrorHttp(400, 'Nombre inválido (2 a 160 caracteres)');
        const { error } = await admin.rpc('renombrar_membresia', {
          p_universidad: universidadId, p_membresia: membresiaId, p_nombre: nombre, p_actor: docenteId,
        });
        if (error) throw error;
        return json(req, { ok: true, nombre });
      }

      // ------------------------------------------------------------ retirar de una unidad curricular
      // Solo marca la matrícula como «retirada»: no borra notas, entregas ni su código, y se puede revertir matriculándolo de nuevo.
      case 'retirar_de_curso': {
        const cursoId = await exigirCurso(admin, universidadId, cuerpo.curso_id);
        const membresiaId = await exigirMembresia(admin, universidadId, cuerpo.membresia_id);
        const { error } = await admin.rpc('retirar_de_curso', { p_universidad: universidadId, p_curso: cursoId, p_membresia: membresiaId, p_actor: docenteId });
        if (error) {
          if (error.message?.includes('no_disponible')) throw new ErrorHttp(404, 'Ese estudiante ya no está matriculado en esta unidad curricular.');
          throw error;
        }
        return json(req, { ok: true });
      }

      // ---------------------------------------------------------- exportar ficha
      // Devuelve lo que esta universidad guarda sobre un estudiante (matrículas, intentos, entregas). La cédula sale
      // enmascarada, y nunca salen códigos, IP, respuestas ni claves. Queda en la auditoría (0043).
      case 'exportar_ficha': {
        const membresiaId = await exigirMembresia(admin, universidadId, cuerpo.membresia_id);
        const { data, error } = await admin.rpc('exportar_ficha_estudiante', { p_universidad: universidadId, p_membresia: membresiaId, p_actor: docenteId });
        if (error) {
          if (error.message?.includes('no_disponible')) throw new ErrorHttp(404, 'Estudiante no encontrado');
          throw error;
        }
        const { data: m } = await admin.from('membresia').select('estudiante_id').eq('id', membresiaId).eq('universidad_id', universidadId).maybeSingle();
        const { data: est } = m ? await admin.from('estudiante').select('cedula_cifrada').eq('id', m.estudiante_id).maybeSingle() : { data: null };
        const cedula = est?.cedula_cifrada ? enmascararCedula(await descifrar(est.cedula_cifrada as string)) : null;
        const ficha = data as { estudiante: Record<string, unknown> };
        ficha.estudiante = { ...ficha.estudiante, cedula };
        return json(req, { ficha });
      }

      // ---------------------------------------------------------- borrado total
      // Mantenimiento al rotar CEDULA_KEY. Revisa las cédulas por tandas (ordenadas por id) y pasa a la clave nueva las que
      // solo se abren con CEDULA_KEY_ANTERIOR. Es idempotente: repetirlo no daña nada. Con `simular: true` solo cuenta.
      // Nunca devuelve cédulas: solo conteos y los id de las filas ilegibles. `siguiente` es el `desde` de la próxima tanda (null = terminó).
      // `estudiante` es una tabla global (sin universidad_id): la acción revisa a todos, no solo a los de esta universidad.
      case 'recifrar_cedulas': {
        const simular = cuerpo.simular === true;
        const limite = Math.min(Math.max(Math.trunc(Number(cuerpo.limite)) || 50, 1), 200);
        if (cuerpo.desde != null && !esUuid(cuerpo.desde)) throw new ErrorHttp(400, 'Parámetro «desde» inválido');
        let consulta = admin.from('estudiante').select('id, cedula_cifrada, cedula_busqueda').order('id', { ascending: true }).limit(limite);
        if (cuerpo.desde) consulta = consulta.gt('id', cuerpo.desde);
        const { data: filas, error: errFilas } = await consulta;
        if (errFilas) throw errFilas;

        const r = { revisadas: 0, ya_nuevas: 0, recifradas: 0, por_recifrar: 0, ilegibles: [] as string[], busqueda_distinta: 0, conflictos: 0 };
        for (const f of filas ?? []) {
          r.revisadas++;
          const plan = await planRecifrado(f.cedula_cifrada as string);
          if (plan.estado === 'ilegible') { r.ilegibles.push(f.id as string); continue; }
          // ¿El PEPPER actual da la misma huella de búsqueda? Si no, nadie podría entrar: se avisa, no se toca.
          if ((await busquedaCedula(plan.texto)) !== f.cedula_busqueda) r.busqueda_distinta++;
          if (plan.estado === 'actual') { r.ya_nuevas++; continue; }
          if (simular) { r.por_recifrar++; continue; }
          // Solo escribe si la fila no cambió mientras tanto (si cambió, cuenta como conflicto y se repite la tanda).
          const { data: act, error: errAct } = await admin.from('estudiante')
            .update({ cedula_cifrada: plan.nuevo }).eq('id', f.id).eq('cedula_cifrada', f.cedula_cifrada).select('id');
          if (errAct) throw errAct;
          if (act && act.length) r.recifradas++; else r.conflictos++;
        }
        const ultimo = filas && filas.length === limite ? (filas[filas.length - 1].id as string) : null;
        await auditar(admin, {
          universidad_id: universidadId, actor_tipo: 'docente', actor_id: docenteId, accion: 'recifrar_cedulas', entidad: 'estudiante',
          detalle: { simulacion: simular, revisadas: r.revisadas, ya_nuevas: r.ya_nuevas, recifradas: r.recifradas, por_recifrar: r.por_recifrar,
                     ilegibles: r.ilegibles.length, busqueda_distinta: r.busqueda_distinta, conflictos: r.conflictos },
        });
        return json(req, { simulacion: simular, ...r, siguiente: ultimo });
      }

      // Sin `ejecutar` solo cuenta lo que se borraría. Con `ejecutar` exige escribir el nombre del estudiante.
      // Con notas publicadas pide ademas `forzar`; con reportes sellados nunca se borra.
      case 'borrar_total': {
        const membresiaId = await exigirMembresia(admin, universidadId, cuerpo.membresia_id);
        const ejecutar = cuerpo.ejecutar === true;
        const { data, error } = await admin.rpc('borrar_estudiante_total', {
          p_universidad: universidadId, p_membresia: membresiaId, p_actor: docenteId,
          p_confirmar: typeof cuerpo.confirmar === 'string' ? cuerpo.confirmar : '', p_ejecutar: ejecutar,
          p_forzar: cuerpo.forzar === true,
        });
        if (error) {
          const m = error.message ?? '';
          if (m.includes('con_sello')) throw new ErrorHttp(409, 'No se puede borrar: sus notas están en un reporte sellado.');
          if (m.includes('notas_publicadas')) throw new ErrorHttp(409, 'Tiene notas publicadas: marca la casilla para borrarlo igualmente.');
          if (m.includes('confirmacion')) throw new ErrorHttp(400, 'El nombre escrito no coincide.');
          if (m.includes('no_disponible')) throw new ErrorHttp(404, 'Estudiante no encontrado');
          throw error;
        }
        const { rutas, ...resumen } = (data ?? {}) as Record<string, unknown> & { rutas?: string[] };
        if (ejecutar && Array.isArray(rutas) && rutas.length) {
          const { error: e2 } = await admin.storage.from('entregas').remove(rutas);
          if (e2) console.error('borrar_total: no se pudieron quitar archivos', e2.message);
        }
        return json(req, resumen);
      }

      default:
        throw new ErrorHttp(400, 'Acción desconocida');
    }
  } catch (e) {
    return responderError(req, e);
  }
});
