import { useEffect, useRef, useState } from 'react';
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
  ['/curso/:cursoId', 'Clases de la unidad curricular'],
  ['/curso/:cursoId/clase/:claseId', 'Clase'],
  ['/curso/:cursoId/practica', 'Practicar'],
  ['/practica/:sesionId', 'Práctica'],
  ['/docente/ingresar', 'Ingreso del docente'],
  ['/docente', 'Universidades'],
  ['/u/:uid/inicio', 'Inicio'],
  ['/u/:uid/cursos', 'Unidades curriculares'],
  ['/u/:uid/cursos/:cid', 'Unidad curricular'],
  ['/u/:uid/cursos/:cid/analitica', 'Analítica de la unidad curricular'],
  ['/u/:uid/ver-clase/:claseId', 'Clase'],
  ['/u/:uid/estudiantes', 'Estudiantes'],
  ['/u/:uid/banco/generar', 'Generar preguntas con IA'],
  ['/u/:uid/banco', 'Banco de preguntas'],
  ['/u/:uid/evaluaciones', 'Evaluaciones'],
  ['/u/:uid/evaluaciones/:eid', 'Evaluación'],
  ['/u/:uid/evaluaciones/:eid/calificar', 'Calificar'],
  ['/u/:uid/evaluaciones/:eid/entregas', 'Entregas'],
  ['/u/:uid/evaluaciones/:eid/reporte', 'Reporte'],
  ['/u/:uid/evaluaciones/:eid/en-vivo', 'En vivo'],
];

/**
 * Pone el título de la pestaña y, al cambiar de pantalla, lo anuncia a los lectores de pantalla
 * (en una app de una sola página el navegador no avisa que «se cargó otra página»).
 */
export default function TituloPagina() {
  const { pathname } = useLocation();
  const [anuncio, setAnuncio] = useState('');
  const primera = useRef(true);
  useEffect(() => {
    const hallado = TITULOS.find(([patron]) => matchPath({ path: patron, end: true }, pathname));
    document.title = hallado ? `${hallado[1]} · Evalúa-T` : 'Evalúa-T · Evaluación inteligente';
    // La carga inicial ya la lee el navegador; solo se anuncian los cambios posteriores.
    if (primera.current) { primera.current = false; return; }
    setAnuncio(hallado ? hallado[1] : '');
  }, [pathname]);
  return <div className="solo-lectores" role="status" aria-live="polite">{anuncio}</div>;
}
