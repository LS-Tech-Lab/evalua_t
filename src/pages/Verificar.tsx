import Logo from '../components/Logo';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import BotonTema from '../components/BotonTema';
import { IconoSubir } from '../components/Iconos';
import { ErrorApi, verificarApi } from '../lib/api';
import { huellaDe } from '../lib/sello';
import type { ResultadoVerificacion } from '../lib/tipos';
import { fecha, numero } from '../lib/util';

export default function Verificar() {
  const entradaArchivo = useRef<HTMLInputElement>(null);
  const [params] = useSearchParams();
  const [codigo, setCodigo] = useState(params.get('c') ?? '');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [resultado, setResultado] = useState<ResultadoVerificacion | null>(null);
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');
  const [consultando, setConsultando] = useState(false);

  async function comprobar(e: FormEvent) {
    e.preventDefault();
    setError(''); setAviso(''); setResultado(null);
    setConsultando(true);
    try {
      let cod = codigo.trim();
      let huella: string | undefined;
      if (archivo) {
        // El Excel se lee aquí, en el navegador: el archivo no se sube a ningún lado.
        const datos = await archivo.arrayBuffer();
        const { leerExcelLegado, huellaLegada } = await import('../lib/sello_legado');
        const viejo = await leerExcelLegado(datos);
        if (viejo) {
          // Excel de la Evaluación 3 hecho con el sistema anterior (eval3).
          if (!/^[0-9a-f]{64}$/.test(viejo.sello)) throw new Error('Este archivo de eval3 no trae un sello válido.');
          if (viejo.filas.length === 0) throw new Error('No se encontraron estudiantes en la hoja «Notas» de este archivo.');
          if (cod && cod.toLowerCase() !== viejo.sello) setAviso('El archivo trae otro sello distinto al que escribiste.');
          else cod = viejo.sello;
          huella = await huellaLegada(viejo.filas, viejo.iso);
          setCodigo(cod);
        } else {
          const { leerExcel } = await import('../lib/excel');
          const leido = await leerExcel(datos);
          if (!leido.codigo) throw new Error('Este archivo no trae un sello de la plataforma.');
          if (!cod) cod = leido.codigo;
          else if (cod.replace(/[\s-]/g, '').toUpperCase() !== leido.codigo.replace(/-/g, '')) {
            setAviso(`El archivo trae el sello ${leido.codigo}, no el que escribiste.`);
          }
          if (leido.filas.length === 0) throw new Error('No se encontró la hoja «Reporte» con estudiantes en este archivo.');
          huella = await huellaDe(leido.filas);
          setCodigo(cod);
        }
      }
      if (!cod) throw new Error('Escribe el código o elige el archivo.');
      setResultado(await verificarApi.consultar(cod, huella));
    } catch (er) {
      setError(er instanceof ErrorApi || er instanceof Error ? er.message : 'No se pudo comprobar.');
    } finally {
      setConsultando(false);
    }
  }

  function alElegir(e: ChangeEvent<HTMLInputElement>) {
    setArchivo(e.target.files?.[0] ?? null);
    setResultado(null); setAviso(''); setError('');
  }

  return (
    <main className="tarjeta-centrada ancho-verificar">
      <BotonTema flotante />
      <Logo />
      <h1>Verificar un código</h1>
      <p className="suave">
        Escribe el código de verificación de un examen (<code>XXXXX-XXXXX</code>) o el sello de un reporte en Excel (<code>R-XXXX-XXXX-XXXX</code>). También sirven los códigos y archivos de la Evaluación 3 hechos con el sistema anterior.
        Solo se muestran datos mínimos, sin cédulas.
      </p>

      <form onSubmit={comprobar} noValidate>
        <label htmlFor="codigo-v">Código</label>
        <input id="codigo-v" value={codigo} onChange={(e) => { setCodigo(e.target.value); setResultado(null); }}
          autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="R-1A2B-3C4D-5E6F" />

        <label htmlFor="archivo-v">Archivo Excel del reporte (opcional)</label>
        <input id="archivo-v" ref={entradaArchivo} type="file" accept=".xlsx" hidden onChange={alElegir} />
        <div className="elegir-archivo">
          <button type="button" className="fantasma" onClick={() => entradaArchivo.current?.click()}><IconoSubir /> {archivo ? 'Cambiar archivo' : 'Elegir archivo'}</button>
          <span className="suave" aria-live="polite">{archivo ? archivo.name : 'Ningún archivo elegido'}</span>
        </div>
        <p className="suave">Sirve para comprobar que nadie cambió el contenido de un reporte. El archivo se lee en tu navegador y no se envía.</p>

        <p className="error" role="alert" aria-live="assertive">{error}</p>
        <button type="submit" className="primario" disabled={consultando || (!codigo.trim() && !archivo)}>
          {consultando ? 'Comprobando…' : 'Comprobar'}
        </button>
      </form>

      {aviso && <p className="aviso" role="status">{aviso}</p>}
      {resultado && <Veredicto r={resultado} conArchivo={Boolean(archivo)} />}

      <Link className="boton fantasma" to="/">Ir a ingresar</Link>
    </main>
  );
}

function Veredicto({ r, conArchivo }: { r: ResultadoVerificacion; conArchivo: boolean }) {
  if (!r.valido) {
    return (
      <div className="veredicto mal" role="status">
        <h2>Código no encontrado</h2>
        <span>Revisa que esté bien escrito. Si lo copiaste de un archivo, confirma que sea un original de la plataforma.</span>
      </div>
    );
  }
  if (r.tipo === 'intento') {
    return (
      <div className="veredicto si" role="status">
        <h2>Examen verificado</h2>
        <dl>
          <dt>Estudiante</dt><dd>{r.estudiante}</dd>
          <dt>Evaluación</dt><dd>{r.evaluacion}</dd>
          <dt>Universidad</dt><dd>{r.universidad}</dd>
          <dt>Enviado</dt><dd>{fecha(r.enviado_en)}</dd>
          {r.nota !== null && r.nota_maxima !== null && (<><dt>Nota</dt><dd>{numero(r.nota)} de {numero(r.nota_maxima)}</dd></>)}
        </dl>
        {r.nota === null && <span className="suave">La nota se muestra cuando el profesor publica las notas.</span>}
      </div>
    );
  }
  const modificado = r.coincide === false;
  return (
    <div className={`veredicto ${modificado ? 'mal' : 'si'}`} role="status">
      <h2>{modificado ? 'El archivo NO coincide' : r.coincide ? 'Archivo verificado' : 'Sello válido'}</h2>
      {modificado && <span>El sello existe, pero este archivo tiene datos distintos a los que se generaron. No lo des por bueno.</span>}
      {r.coincide && <span>El contenido del archivo es idéntico al que generó la plataforma.</span>}
      {r.coincide === null && !conArchivo && <span className="suave">Para comprobar que nadie cambió el archivo, elígelo arriba y vuelve a comprobar.</span>}
      <dl>
        <dt>Evaluación</dt><dd>{r.evaluacion}</dd>
        <dt>Universidad</dt><dd>{r.universidad}</dd>
        <dt>Generado</dt><dd>{fecha(r.generado_en)}{r.origen === 'eval3' ? ' (sistema anterior, eval3)' : ''}</dd>
        <dt>Estudiantes</dt><dd>{r.estudiantes}</dd>
        {r.promedio !== null && (<><dt>Promedio</dt><dd>{numero(r.promedio)}</dd></>)}
      </dl>
    </div>
  );
}
