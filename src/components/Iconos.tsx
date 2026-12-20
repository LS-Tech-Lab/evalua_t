import type { ReactNode } from 'react';

function Base({ children }: { children: ReactNode }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export const IconoCalculadora = () => <Base><rect x="5" y="3" width="14" height="18" rx="2.5" /><rect x="8" y="6" width="8" height="3.5" rx="1" /><path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01" strokeWidth="2.4" /></Base>;
export const IconoCerrar = () => <Base><path d="M6 6l12 12M18 6L6 18" /></Base>;
export const IconoCursos = () => <Base><path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2V5z" /><path d="M8 7.5h6" /></Base>;
export const IconoEstudiantes = () => <Base><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19c.5-3 3-5 5.5-5s5 2 5.5 5" /><path d="M16 5.2a3 3 0 0 1 0 5.6" /><path d="M17.5 14.3c2 .5 3.2 2.2 3.5 4.7" /></Base>;
export const IconoBanco = () => <Base><path d="M12 3l9 5-9 5-9-5 9-5z" /><path d="M3 13l9 5 9-5" /></Base>;
export const IconoEvaluaciones = () => <Base><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 4V3h6v1" /><path d="M9 13l2.2 2.2L15.5 11" /></Base>;
export const IconoAuditoria = () => <Base><path d="M6 4h9l3 3v13H6z" /><path d="M14.5 4v3.5H18" /><path d="M9 12h6M9 16h4" /></Base>;
export const IconoSol = () => <Base><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M5.2 18.8l1.4-1.4M17.4 6.6l1.4-1.4" /></Base>;
export const IconoLuna = () => <Base><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" /></Base>;
export const IconoSalir = () => <Base><path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" /><path d="M15 8l4 4-4 4" /><path d="M19 12H9" /></Base>;
export const IconoMarca = () => <Base><path d="M5 12.5l4.5 4.5L19 7.5" /></Base>;
export const IconoReloj = () => <Base><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Base>;
export const IconoCalendario = () => <Base><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></Base>;
export const IconoCampana = () => <Base><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></Base>;
export const IconoSubir = () => <Base><path d="M12 16V5M7.5 9.5L12 5l4.5 4.5" /><path d="M5 19h14" /></Base>;
export const IconoReintento = () => <Base><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5" /><path d="M20 4v4.5h-4.5" /><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5" /><path d="M4 20v-4.5h4.5" /></Base>;
export const IconoVolver = () => <Base><path d="M14.5 6L8.5 12l6 6" /></Base>;
export const IconoArchivo = () => <Base><path d="M7 3.5h6.5L18 8v11.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z" /><path d="M13.5 3.5V8H18" /></Base>;
export const IconoInicio = () => <Base><path d="M4 11l8-6.5 8 6.5" /><path d="M6 9.5V19a1 1 0 0 0 1 1h3.5v-5.5h3V20H17a1 1 0 0 0 1-1V9.5" /></Base>;
export const IconoClase = () => <Base><rect x="3.5" y="4.5" width="17" height="11.5" rx="2" /><path d="M9.5 8.2v4.1l3.6-2.05-3.6-2.05z" /><path d="M8 20h8M12 16v4" /></Base>;
export const IconoPantallaCompleta = () => <Base><path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4" /></Base>;
export const IconoOcultarBarra = () => <Base><path d="M6 15l6-6 6 6" /></Base>;
export const IconoMostrarBarra = () => <Base><path d="M6 9l6 6 6-6" /></Base>;
export const IconoSiguiente = () => <Base><path d="M9.5 6l6 6-6 6" /></Base>;
