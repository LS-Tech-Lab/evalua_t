import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportarError } from '../lib/errores';

type Props = { children: ReactNode };
type Estado = { fallo: boolean };

/**
 * Si una pantalla se rompe, en vez de quedar en blanco se muestra este aviso con un botón para recargar.
 * Dentro de un examen no se pierde nada: las respuestas ya están guardadas en el teléfono y en el servidor.
 */
export default class ErrorPantalla extends Component<Props, Estado> {
  state: Estado = { fallo: false };

  static getDerivedStateFromError(): Estado {
    return { fallo: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Error de pantalla:', error, info.componentStack);
    reportarError('pantalla', error);
  }

  render() {
    if (!this.state.fallo) return this.props.children;
    return (
      <main className="tarjeta-centrada" role="alert">
        <h1>Algo salió mal</h1>
        <p>La pantalla tuvo un problema. Tus respuestas guardadas no se pierden. Recarga la página para continuar.</p>
        <button className="boton primario" type="button" onClick={() => window.location.reload()}>Recargar</button>
      </main>
    );
  }
}
