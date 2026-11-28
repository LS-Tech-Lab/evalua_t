import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useDocente } from './context/Docente';
import { configurado } from './lib/supabase';
import IngresoEstudiante from './pages/estudiante/IngresoEstudiante';
import MisEvaluaciones from './pages/estudiante/MisEvaluaciones';
import DocenteIngresar from './pages/docente/DocenteIngresar';
import Universidades from './pages/docente/Universidades';
import LayoutUniversidad from './pages/docente/LayoutUniversidad';
import Cursos from './pages/docente/Cursos';
import CursoDetalle from './pages/docente/CursoDetalle';
import Estudiantes from './pages/docente/Estudiantes';
import BancoPreguntas from './pages/docente/BancoPreguntas';
import Evaluaciones from './pages/docente/Evaluaciones';
import EvaluacionDetalle from './pages/docente/EvaluacionDetalle';
import CalificarEvaluacion from './pages/docente/CalificarEvaluacion';
import ProbarTelefono from './pages/estudiante/ProbarTelefono';
import RendirExamen from './pages/estudiante/RendirExamen';
import TallerEntrega from './pages/estudiante/TallerEntrega';
import ResultadoDetalle from './pages/estudiante/ResultadoDetalle';
import EntregasTaller from './pages/docente/EntregasTaller';
import PanelEnVivo from './pages/docente/PanelEnVivo';
import ReporteEvaluacion from './pages/docente/ReporteEvaluacion';
import Verificar from './pages/Verificar';

function RutaDocente({ children }: { children: ReactNode }) {
  const { cargando, autorizado } = useDocente();
  if (cargando) return <p className="centrado" role="status">Cargando…</p>;
  if (!autorizado) return <Navigate to="/docente/ingresar" replace />;
  return <>{children}</>;
}

export default function App() {
  if (!configurado) {
    return (
      <main className="tarjeta-centrada">
        <h1>Falta configurar</h1>
        <p>Copia <code>.env.example</code> a <code>.env.local</code> y completa <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code>.</p>
      </main>
    );
  }

  return (
    <Routes>
      {/* Estudiante: pantalla neutra, no muestra ninguna universidad hasta validar el código */}
      <Route path="/" element={<IngresoEstudiante />} />
      <Route path="/probar" element={<ProbarTelefono />} />
      {/* Pública: cualquiera puede comprobar un código de intento o un sello de reporte */}
      <Route path="/verificar" element={<Verificar />} />
      <Route path="/mis-evaluaciones" element={<MisEvaluaciones />} />
      <Route path="/rendir/:intentoId" element={<RendirExamen />} />
      <Route path="/taller/:evaluacionId" element={<TallerEntrega />} />
      <Route path="/resultado/:evaluacionId" element={<ResultadoDetalle />} />

      {/* Docente: la universidad activa va siempre en la URL */}
      <Route path="/docente/ingresar" element={<DocenteIngresar />} />
      <Route path="/docente" element={<RutaDocente><Universidades /></RutaDocente>} />
      <Route path="/u/:uid" element={<RutaDocente><LayoutUniversidad /></RutaDocente>}>
        <Route index element={<Navigate to="cursos" replace />} />
        <Route path="cursos" element={<Cursos />} />
        <Route path="cursos/:cid" element={<CursoDetalle />} />
        <Route path="estudiantes" element={<Estudiantes />} />
        <Route path="banco" element={<BancoPreguntas />} />
        <Route path="evaluaciones" element={<Evaluaciones />} />
        <Route path="evaluaciones/:eid" element={<EvaluacionDetalle />} />
        <Route path="evaluaciones/:eid/calificar" element={<CalificarEvaluacion />} />
        <Route path="evaluaciones/:eid/entregas" element={<EntregasTaller />} />
        <Route path="evaluaciones/:eid/reporte" element={<ReporteEvaluacion />} />
        <Route path="evaluaciones/:eid/en-vivo" element={<PanelEnVivo />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
