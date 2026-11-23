import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { DocenteProvider } from './context/Docente';
import '@fontsource-variable/plus-jakarta-sans';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <DocenteProvider>
        <App />
      </DocenteProvider>
    </BrowserRouter>
  </StrictMode>,
);
