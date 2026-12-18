// Ingreso del estudiante: cédula + código. Rutas: /login, /me, /logout
// Cookie de sesión HttpOnly; en la base solo se guarda el SHA-256 del token.
// Se despliega con --no-verify-jwt: el estudiante no tiene cuenta de Supabase Auth. La credencial es cédula + código (Argon2id),
// validada aquí mismo en /login; /me y /logout validan la cookie. Límites de intentos: ver docs/seguridad/rate-limiting.md.
import { auditar, clienteAdmin, ErrorHttp, ipDe, json, leerJson, responderError } from '../_shared/comun.ts';
import {
  busquedaCedula, descifrar, hashCodigo, normalizarCedula, normalizarCodigo, sha256Hex, tokenAleatorio,
  validarCodigoPersonalizado, verificacionFalsa, verificarCodigo,
} from '../_shared/seguridad.ts';
import { COOKIE, cookieBorrada, leerCookie } from '../_shared/sesion.ts';

const HORAS = 8;
const MENSAJE_GENERICO = 'Cédula o código incorrectos';
// Las claves normales tienen 8 caracteres o más; la temporal (4 últimos dígitos de la cédula) es más corta.
const LARGO_CLAVE_NORMAL = 8;
const MAX_POR_IP = 60; // intentos por IP cada 10 minutos (un salón entero puede salir por la misma red)
// Tope general SOLO para intentos con cédulas que no existen o no son válidas: quien llama directo a la función puede
// inventar su IP, así que este tope limita el gasto de Argon2 sin dejar fuera a los estudiantes reales (sus intentos no cuentan aquí).
const MAX_DESCONOCIDOS_POR_MIN = 120;

const cookieSesion = (token: string) =>
  `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${HORAS * 3600}`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json(req, {}, 204);
  if (req.method !== 'POST') return json(req, { error: 'Método no permitido' }, 405);

  try {
    // Defensa extra contra peticiones desde otros sitios (igual que en estudiante-examen).
    if (req.headers.get('x-requested-with') !== 'plataforma') throw new ErrorHttp(400, 'Petición no válida');

    const admin = clienteAdmin();
    const ruta = new URL(req.url).pathname.split('/').filter(Boolean).pop();

    // ---------------------------------------------------------------- login
    if (ruta === 'login') {
      const ip = await ipDe(req);
      const cuerpo = await leerJson(req);
      const codigo = normalizarCodigo(cuerpo.codigo);
      const cedula = normalizarCedula(cuerpo.cedula);

      // Límite por IP
      const desde = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const { count } = await admin.from('intento_ingreso').select('id', { count: 'exact', head: true }).eq('ip', ip).gte('creado_en', desde);
      if ((count ?? 0) >= MAX_POR_IP) throw new ErrorHttp(429, 'Demasiados intentos. Espera unos minutos.');
      await admin.from('intento_ingreso').insert({ ip });
      if (Math.random() < 0.02) {
        await admin.from('intento_ingreso').delete().lt('creado_en', new Date(Date.now() - 24 * 3600 * 1000).toISOString());
      }

      const fallo = async () => {
        await verificacionFalsa(codigo || 'x');
        throw new ErrorHttp(401, MENSAJE_GENERICO);
      };
      const falloDesconocido = async () => {
        const hace1min = new Date(Date.now() - 60 * 1000).toISOString();
        const { count: desconocidos } = await admin.from('intento_ingreso').select('id', { count: 'exact', head: true }).eq('ip', 'u:global').gte('creado_en', hace1min);
        if ((desconocidos ?? 0) >= MAX_DESCONOCIDOS_POR_MIN) throw new ErrorHttp(429, 'Demasiados intentos. Espera unos minutos.');
        await admin.from('intento_ingreso').insert({ ip: 'u:global' });
        return await fallo();
      };
      if (!cedula || codigo.length < 4 || codigo.length > 40) return await falloDesconocido();

      const { data: est } = await admin
        .from('estudiante').select('id, bloqueado_hasta').eq('cedula_busqueda', await busquedaCedula(cedula)).maybeSingle();
      if (!est) return await falloDesconocido();
      // Bloqueo por estudiante + red: 5 fallos desde la misma red bloquean solo desde esa red (15 min).
      const { data: redBloqueada } = await admin.rpc('ingreso_bloqueado', { p_estudiante: est.id, p_ip: ip });
      if (redBloqueada) return await fallo();

      const { data: membresias } = await admin
        .from('membresia').select('id, universidad_id').eq('estudiante_id', est.id).eq('estado', 'activa');
      const ids = (membresias ?? []).map((m) => m.id);
      const { data: codigos } = ids.length
        ? await admin.from('codigo_acceso').select('id, membresia_id, universidad_id, hash').in('membresia_id', ids).eq('estado', 'activo')
        : { data: [] as { id: string; membresia_id: string; universidad_id: string; hash: string }[] };

      // Se verifican todos los candidatos (máximo uno por universidad) para no delatar nada por el tiempo.
      const resultados = await Promise.all((codigos ?? []).map(async (c) => ({ c, ok: await verificarCodigo(codigo, c.hash) })));
      const aciertos = resultados.filter((r) => r.ok);
      if ((codigos ?? []).length === 0) await verificacionFalsa(codigo);

      if (aciertos.length !== 1) {
        const bloqueadoHasta = await admin.rpc('registrar_fallo_ingreso', { p_estudiante: est.id, p_ip: ip });
        const bloqueado = Boolean(bloqueadoHasta.data);
        for (const m of membresias ?? []) {
          await auditar(admin, {
            universidad_id: m.universidad_id, actor_tipo: 'estudiante', actor_id: m.id, ip,
            accion: bloqueado ? 'ingreso_bloqueado' : 'ingreso_fallido', entidad: 'membresia', entidad_id: m.id,
          });
        }
        throw new ErrorHttp(401, MENSAJE_GENERICO);
      }

      const { c } = aciertos[0];
      const claveTemporal = codigo.length < LARGO_CLAVE_NORMAL;
      const token = tokenAleatorio();
      const { error } = await admin.rpc('crear_sesion_estudiante', {
        p_membresia: c.membresia_id, p_universidad: c.universidad_id, p_token_hash: await sha256Hex(token),
        p_ip: ip, p_agente: req.headers.get('user-agent') ?? '', p_codigo: c.id, p_horas: HORAS,
        p_debe_cambiar: claveTemporal,
      });
      if (error) throw error;
      return json(req, { ok: true, debe_cambiar_clave: claveTemporal }, 200, { 'Set-Cookie': cookieSesion(token) });
    }

    // ------------------------------------------------------------------- me
    if (ruta === 'me') {
      const token = leerCookie(req);
      if (!token) throw new ErrorHttp(401, 'Sin sesión');
      const { data: ses } = await admin.rpc('validar_sesion_estudiante', { p_token_hash: await sha256Hex(token) });
      const s = Array.isArray(ses) ? ses[0] : ses;
      if (!s) return json(req, { error: 'Sesión vencida' }, 401, { 'Set-Cookie': cookieBorrada });
      // Sesión restringida: no se entrega nada más que el aviso de que debe crear su clave.
      if (s.debe_cambiar_clave) return json(req, { debe_cambiar_clave: true });

      // Todo se filtra por la membresía Y la universidad de la sesión; nunca por parámetros del cliente.
      const [{ data: mem }, { data: uni }, { data: mats }] = await Promise.all([
        admin.from('membresia').select('nombre').eq('id', s.membresia_id).eq('universidad_id', s.universidad_id).single(),
        admin.from('universidad').select('nombre').eq('id', s.universidad_id).single(),
        admin.from('matricula').select('curso_id').eq('membresia_id', s.membresia_id).eq('universidad_id', s.universidad_id).eq('estado', 'activa'),
      ]);
      const cursoIds = (mats ?? []).map((m) => m.curso_id);
      const { data: cursos } = cursoIds.length
        ? await admin.from('curso').select('id, nombre, codigo, periodo').in('id', cursoIds).eq('universidad_id', s.universidad_id).eq('estado', 'activo').order('nombre')
        : { data: [] };
      return json(req, { nombre: mem?.nombre, universidad: uni?.nombre, cursos: cursos ?? [] });
    }

    // -------------------------------------------------- cambiar la clave temporal
    // Solo sirve con una sesión restringida (la que se abre al entrar con la clave temporal).
    if (ruta === 'cambiar-clave') {
      const token = leerCookie(req);
      if (!token) throw new ErrorHttp(401, 'Sin sesión');
      const tokenHash = await sha256Hex(token);
      const { data: ses } = await admin.rpc('validar_sesion_estudiante', { p_token_hash: tokenHash });
      const s = Array.isArray(ses) ? ses[0] : ses;
      if (!s) return json(req, { error: 'Sesión vencida' }, 401, { 'Set-Cookie': cookieBorrada });
      if (!s.debe_cambiar_clave) throw new ErrorHttp(409, 'Tu clave ya fue cambiada.');

      const cuerpo = await leerJson(req);
      const nueva = normalizarCodigo(cuerpo.clave);
      const { data: mem } = await admin.from('membresia').select('estudiante_id').eq('id', s.membresia_id).eq('universidad_id', s.universidad_id).single();
      const { data: est } = await admin.from('estudiante').select('id, cedula_cifrada').eq('id', mem!.estudiante_id).single();
      const aviso = validarCodigoPersonalizado(nueva, await descifrar(est!.cedula_cifrada));
      if (aviso) throw new ErrorHttp(400, aviso);

      // La misma cédula no puede tener la misma clave en dos universidades: el ingreso no sabría a cuál entrar.
      const { data: otras } = await admin.from('membresia').select('id').eq('estudiante_id', est!.id).neq('id', s.membresia_id);
      const ids = (otras ?? []).map((m) => m.id);
      if (ids.length) {
        const { data: cods } = await admin.from('codigo_acceso').select('hash').in('membresia_id', ids).eq('estado', 'activo');
        for (const c of cods ?? []) {
          if (await verificarCodigo(nueva, c.hash)) throw new ErrorHttp(400, 'Esa clave ya la usas en otra universidad. Elige otra.');
        }
      }

      const { error } = await admin.rpc('cambiar_clave_estudiante', {
        p_membresia: s.membresia_id, p_universidad: s.universidad_id, p_token_hash: tokenHash, p_hash: await hashCodigo(nueva),
      });
      if (error) {
        if (error.message?.includes('cambio_no_permitido')) throw new ErrorHttp(409, 'No se pudo cambiar la clave. Vuelve a ingresar.');
        throw error;
      }
      return json(req, { ok: true });
    }

    // --------------------------------------------------------------- logout
    if (ruta === 'logout') {
      const token = leerCookie(req);
      if (token) {
        await admin.from('sesion_estudiante').update({ revocada_en: new Date().toISOString() })
          .eq('token_hash', await sha256Hex(token)).is('revocada_en', null);
      }
      return json(req, { ok: true }, 200, { 'Set-Cookie': cookieBorrada });
    }

    throw new ErrorHttp(404, 'No encontrado');
  } catch (e) {
    return responderError(req, e);
  }
});
