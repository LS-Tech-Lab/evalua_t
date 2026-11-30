import { useEffect, useRef, useState } from 'react';
import { IconoCalculadora, IconoCerrar } from './Iconos';
import { calcular, cerrarParentesis, formatear } from '../lib/calc';

const TECLAS = ['C', '⌫', '(', ')', '7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', ',', '=', '+'];
const NOMBRES: Record<string, string> = {
  '⌫': 'Borrar', C: 'Limpiar', '÷': 'Dividir', '×': 'Multiplicar', '−': 'Restar', '+': 'Sumar', '=': 'Resultado', ',': 'Coma decimal',
};

type Props = {
  /** Si la pregunta actual admite un número, el resultado se puede escribir en su campo. */
  puedeUsar: boolean;
  onUsar: (texto: string) => void;
};

/** Calculadora flotante: el estudiante no necesita salir de la página (salir puede bloquear el examen). */
export default function Calculadora({ puedeUsar, onUsar }: Props) {
  const [abierta, setAbierta] = useState(false);
  const botonRef = useRef<HTMLButtonElement>(null);
  const cerrarRef = useRef<HTMLButtonElement>(null);
  const yaAbrio = useRef(false);
  // El foco acompaña al panel: entra al abrir y vuelve al botón flotante al cerrar (teclado y lectores de pantalla).
  useEffect(() => {
    if (abierta) { yaAbrio.current = true; cerrarRef.current?.focus(); }
    else if (yaAbrio.current) botonRef.current?.focus();
  }, [abierta]);
  const [expr, setExpr] = useState('');
  const [fresco, setFresco] = useState(false);   // justo después de «=»: el próximo dígito empieza de cero
  const [nota, setNota] = useState('');

  let resultado = '';
  if (expr) { try { resultado = '= ' + formatear(calcular(cerrarParentesis(expr))); } catch { resultado = ''; } }

  function tecla(k: string) {
    setNota('');
    if (k === 'C') { setExpr(''); setFresco(false); return; }
    if (k === '⌫') { setExpr((e) => e.slice(0, -1)); setFresco(false); return; }
    if (k === '=') {
      try { setExpr(formatear(calcular(cerrarParentesis(expr)), 8)); setFresco(true); }
      catch { setNota('Revisa la operación'); }
      return;
    }
    const digito = /^[0-9,]$/.test(k);
    setExpr((e) => {
      const base = fresco && (digito || k === '(') ? '' : e;
      return base.length < 60 ? base + k : base;
    });
    setFresco(false);
  }

  function usar() {
    try {
      onUsar(formatear(calcular(cerrarParentesis(expr)), 4));
      setAbierta(false);
    } catch { setNota('Primero escribe una operación válida'); }
  }

  return (
    <>
      <button ref={botonRef} type="button" className={`calc-flotante ${abierta ? 'abierta' : ''}`} onClick={() => setAbierta((a) => !a)}
        aria-label={abierta ? 'Cerrar calculadora' : 'Abrir calculadora'} aria-expanded={abierta}>
        {abierta ? <IconoCerrar /> : <IconoCalculadora />}
      </button>
      {abierta && (
        <div className="calc-panel" role="dialog" aria-label="Calculadora">
          <div className="calc-visor">
            <div className="calc-expr">{expr || '0'}</div>
            <div className="calc-res">{resultado || ' '}</div>
          </div>
          <div className="calc-teclas">
            {TECLAS.map((k) => (
              <button key={k} type="button" onClick={() => tecla(k)} aria-label={NOMBRES[k] ?? k}
                className={`${/[+−×÷C⌫()]/.test(k) ? 'op' : ''} ${k === '=' ? 'igual' : ''}`}>{k}</button>
            ))}
          </div>
          <p className="error" role="alert">{nota}</p>
          <div className="acciones">
            <button type="button" className="primario" onClick={usar} disabled={!puedeUsar || !expr}
              title={puedeUsar ? undefined : 'Esta pregunta no se responde con un número'}>Usar en el campo</button>
            <button ref={cerrarRef} type="button" onClick={() => setAbierta(false)}>Cerrar</button>
          </div>
        </div>
      )}
    </>
  );
}
