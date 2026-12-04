import { useEffect } from 'react';
import { matchPath, useLocation } from 'react-router-dom';

// Un título distinto por pantalla: se ve en la pestaña, en el historial y lo leen los lectores de pantalla.
const TITULOS: Array<[string, string]> = [
  ['/', 'Ingreso'],
  ['/probar', 'Probar el teléfono'],
  ['/verificar', 'Verificar un código'],
  ['/cambiar-clave', 'Cambiar clave'],
  ['/mis-evaluaciones', 'Mis evaluaciones'],
  ['/rendir/:intentoId', 'Examen'],
  ['/taller/:evaluacionId', 'Taller'],
  ['/resultado/:evaluacionId', 'Resultado'],
  ['/curso/:cursoId', 'Clases del curso'],
  ['/curso/:cursoId/clase/:claseId', 'Clase'],
  ['/docente/ingresar', 'Ingreso del docente'],
  ['/docente', 'Universidades'],
  ['/u/:uid/inicio', 'Inicio'],
  ['/u/:uid/cursos', 'Cursos'],
  ['/u/:uid/cursos/:cid', 'Curso'],
  ['/u/:uid/ver-clase/:claseId', 'Clase'],
  ['/u/:uid/estudiantes', 'Estudiantes'],
  ['/u/:uid/banco', 'Banco de preguntas'],
  ['/u/:uid/evaluaciones', 'Evaluaciones'],
  ['/u/:uid/evaluaciones/:eid', 'Evaluación'],
  ['/u/:uid/evaluaciones/:eid/calificar', 'Calificar'],
  ['/u/:uid/evaluaciones/:eid/entregas', 'Entregas'],
  ['/u/:uid/evaluaciones/:eid/reporte', 'Reporte'],
  ['/u/:uid/evaluaciones/:eid/en-vivo', 'En vivo'],
];

export default function TituloPagina() {
  const { pathname } = useLocation();
  useEffect(() => {
    const hallado = TITULOS.find(([patron]) => matchPath({ path: patron, end: true }, pathname));
    document.title = hallado ? `${hallado[1]} · Evalúa-T` : 'Evalúa-T · Evaluación inteligente';
  }, [pathname]);
  return null;
}
