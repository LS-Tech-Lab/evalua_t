import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useDocente } from './context/Docente';
import { configurado } from './lib/supabase';
import IngresoEstudiante from './pages/estudiante/IngresoEstudiante';
import Cargando from './components/Cargando';
import TituloPagina from './components/TituloPagina';
import SaltarAlContenido from './components/SaltarAlContenido';

// Cada pantalla se descarga solo cuando se necesita: el estudiante no baja el código del docente.
const CambiarClave = lazy(() => import('./pages/estudiante/CambiarClave'));
const MisEvaluaciones = lazy(() => import('./pages/estudiante/MisEvaluaciones'));
const DocenteIngresar = lazy(() => import('./pages/docente/DocenteIngresar'));
const Universidades = lazy(() => import('./pages/docente/Universidades'));
const LayoutUniversidad = lazy(() => import('./pages/docente/LayoutUniversidad'));
const Inicio = lazy(() => import('./pages/docente/Inicio'));
const Cursos = lazy(() => import('./pages/docente/Cursos'));
const CursoDetalle = lazy(() => import('./pages/docente/CursoDetalle'));
const AnaliticaCurso = lazy(() => import('./pages/docente/AnaliticaCurso'));
const GenerarPreguntas = lazy(() => import('./pages/docente/GenerarPreguntas'));
const Estudiantes = lazy(() => import('./pages/docente/Estudiantes'));
const BancoPreguntas = lazy(() => import('./pages/docente/BancoPreguntas'));
const Evaluaciones = lazy(() => import('./pages/docente/Evaluaciones'));
const EvaluacionDetalle = lazy(() => import('./pages/docente/EvaluacionDetalle'));
const CalificarEvaluacion = lazy(() => import('./pages/docente/CalificarEvaluacion'));
const ProbarTelefono = lazy(() => import('./pages/estudiante/ProbarTelefono'));
const RendirExamen = lazy(() => import('./pages/estudiante/RendirExamen'));
const TallerEntrega = lazy(() => import('./pages/estudiante/TallerEntrega'));
const ResultadoDetalle = lazy(() => import('./pages/estudiante/ResultadoDetalle'));
const CursoClases = lazy(() => import('./pages/estudiante/CursoClases'));
const Practica = lazy(() => import('./pages/estudiante/Practica'));
const PracticaSesion = lazy(() => import('./pages/estudiante/PracticaSesion'));
const VerClase = lazy(() => import('./pages/estudiante/VerClase'));
const VerClaseDocente = lazy(() => import('./pages/docente/VerClaseDocente'));
const EntregasTaller = lazy(() => import('./pages/docente/EntregasTaller'));
const PanelEnVivo = lazy(() => import('./pages/docente/PanelEnVivo'));
const ReporteEvaluacion = lazy(() => import('./pages/docente/ReporteEvaluacion'));
const IntegridadEvaluacion = lazy(() => import('./pages/docente/IntegridadEvaluacion'));
const Auditoria = lazy(() => import('./pages/docente/Auditoria'));
const VistaPreviaExamen = lazy(() => import('./pages/docente/VistaPreviaExamen'));
const Verificar = lazy(() => import('./pages/Verificar'));

function RutaDocente({ children }: { children: ReactNode }) {
  const { cargando, autorizado } = useDocente();
  if (cargando) return <Cargando pantalla />;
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
    <Suspense fallback={<Cargando pantalla />}>
    <SaltarAlContenido />
    <TituloPagina />
    <Routes>
      {/* Estudiante: pantalla neutra, no muestra ninguna universidad hasta validar el código */}
      <Route path="/" element={<IngresoEstudiante />} />
      <Route path="/probar" element={<ProbarTelefono />} />
      {/* Pública: cualquiera puede comprobar un código de intento o un sello de reporte */}
      <Route path="/verificar" element={<Verificar />} />
      <Route path="/cambiar-clave" element={<CambiarClave />} />
      <Route path="/mis-evaluaciones" element={<MisEvaluaciones />} />
      <Route path="/rendir/:intentoId" element={<RendirExamen />} />
      <Route path="/taller/:evaluacionId" element={<TallerEntrega />} />
      <Route path="/resultado/:evaluacionId" element={<ResultadoDetalle />} />
      <Route path="/curso/:cursoId" element={<CursoClases />} />
      <Route path="/curso/:cursoId/clase/:claseId" element={<VerClase />} />
      <Route path="/curso/:cursoId/practica" element={<Practica />} />
      <Route path="/practica/:sesionId" element={<PracticaSesion />} />

      {/* Docente: la universidad activa va siempre en la URL */}
      <Route path="/docente/ingresar" element={<DocenteIngresar />} />
      <Route path="/docente" element={<RutaDocente><Universidades /></RutaDocente>} />
      {/* La clase ocupa toda la pantalla: va fuera del menú de la universidad */}
      <Route path="/u/:uid/ver-clase/:claseId" element={<RutaDocente><VerClaseDocente /></RutaDocente>} />
      <Route path="/u/:uid" element={<RutaDocente><LayoutUniversidad /></RutaDocente>}>
        <Route index element={<Navigate to="inicio" replace />} />
        <Route path="inicio" element={<Inicio />} />
        <Route path="cursos" element={<Cursos />} />
        <Route path="cursos/:cid" element={<CursoDetalle />} />
        <Route path="cursos/:cid/analitica" element={<AnaliticaCurso />} />
        <Route path="estudiantes" element={<Estudiantes />} />
        <Route path="banco" element={<BancoPreguntas />} />
        <Route path="banco/generar" element={<GenerarPreguntas />} />
        <Route path="evaluaciones" element={<Evaluaciones />} />
        <Route path="evaluaciones/:eid" element={<EvaluacionDetalle />} />
        <Route path="evaluaciones/:eid/calificar" element={<CalificarEvaluacion />} />
        <Route path="evaluaciones/:eid/entregas" element={<EntregasTaller />} />
        <Route path="evaluaciones/:eid/reporte" element={<ReporteEvaluacion />} />
        <Route path="evaluaciones/:eid/en-vivo" element={<PanelEnVivo />} />
        <Route path="evaluaciones/:eid/integridad" element={<IntegridadEvaluacion />} />
        <Route path="auditoria" element={<Auditoria />} />
        <Route path="evaluaciones/:eid/vista-previa" element={<VistaPreviaExamen />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}
