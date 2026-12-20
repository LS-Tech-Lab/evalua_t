import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { DocenteProvider } from './context/Docente';
import { AvisosProvider } from './components/Avisos';
import EtiquetasTablas from './components/EtiquetasTablas';
import ErrorPantalla from './components/ErrorPantalla';
import '@fontsource-variable/figtree';
import '@fontsource-variable/montserrat';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import { instalarReporteErrores } from './lib/errores';

instalarReporteErrores();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <DocenteProvider>
        <AvisosProvider>
          <EtiquetasTablas />
          <ErrorPantalla>
            <App />
          </ErrorPantalla>
        </AvisosProvider>
      </DocenteProvider>
    </BrowserRouter>
  </StrictMode>,
);
