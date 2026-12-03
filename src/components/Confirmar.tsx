import { useCallback, useRef, useState, type ReactNode } from 'react';

type Opciones = { titulo: string; texto: string; boton: string; peligro?: boolean };

// Reemplaza window.confirm: una ventana propia, con el mismo estilo de la app, que se puede leer y usar con teclado.
// Uso:  const { confirmar, dialogo } = useConfirmar();  ...  if (!(await confirmar({...}))) return;  ...  {dialogo}
export function useConfirmar(): { confirmar: (o: Opciones) => Promise<boolean>; dialogo: ReactNode } {
  const ref = useRef<HTMLDialogElement>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const [op, setOp] = useState<Opciones | null>(null);

  const confirmar = useCallback((o: Opciones) => new Promise<boolean>((resolve) => {
    resolver.current?.(false);
    resolver.current = resolve;
    setOp(o);
    // El diálogo se abre cuando ya está pintado con el texto nuevo.
    setTimeout(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, 0);
  }), []);

  const cerrar = (v: boolean) => {
    ref.current?.close();
    resolver.current?.(v);
    resolver.current = null;
  };

  const dialogo = (
    <dialog ref={ref} className="dialogo" aria-labelledby="conf-titulo" aria-describedby="conf-texto"
      onCancel={(e) => { e.preventDefault(); cerrar(false); }}>
      <h2 id="conf-titulo">{op?.titulo}</h2>
      <p id="conf-texto">{op?.texto}</p>
      <div className="acciones">
        <button type="button" autoFocus onClick={() => cerrar(false)}>Cancelar</button>
        <button type="button" className={op?.peligro ? 'peligro' : 'primario'} onClick={() => cerrar(true)}>{op?.boton}</button>
      </div>
    </dialog>
  );
  return { confirmar, dialogo };
}
