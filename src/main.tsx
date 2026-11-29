import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { DocenteProvider } from './context/Docente';
import EtiquetasTablas from './components/EtiquetasTablas';
import '@fontsource-variable/figtree';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <DocenteProvider>
        <EtiquetasTablas />
        <App />
      </DocenteProvider>
    </BrowserRouter>
  </StrictMode>,
);
