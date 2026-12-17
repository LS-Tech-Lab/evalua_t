// Administración de estudiantes y códigos (solo docente con 2FA y acceso a la universidad).
// Cuerpo: { accion, universidad_id, ... }. Acciones:
//   listar, crear, importar, regenerar_codigo, revocar_codigo, desbloquear, renombrar,
//   retirar_de_curso (lo quita de UNA unidad curricular, sin borrar nada), borrar_total (lo borra de toda la universidad)
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { clienteAdmin, ErrorHttp, esUuid, exigirDocente, json, leerJson, responderError } from '../_shared/comun.ts';
import {
  busquedaCedula, cifrar, descifrar, enmascararCedula, formatearCodigo, generarCodigo, hashCodigo,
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

      // ---------------------------------------------------------- borrado total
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
