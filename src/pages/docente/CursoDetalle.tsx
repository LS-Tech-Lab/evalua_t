import { useEffect, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { Encabezado } from '../../components/Encabezado';
import PanelEstudiantes from '../../components/PanelEstudiantes';
import { supabase } from '../../lib/supabase';
import type { Curso, Universidad } from '../../lib/tipos';
import Cargando from '../../components/Cargando';

export default function CursoDetalle() {
  const uni = useOutletContext<Universidad>();
  const { cid } = useParams<{ cid: string }>();
  const [curso, setCurso] = useState<Curso | null | undefined>(undefined);

  useEffect(() => {
    // Se busca por id Y por universidad: un curso de la otra universidad nunca aparece.
    supabase.from('curso').select('*').eq('id', cid ?? '').eq('universidad_id', uni.id).maybeSingle()
      .then(({ data }) => setCurso((data as Curso | null) ?? null));
  }, [cid, uni.id]);

  if (curso === undefined) return <Cargando />;
  if (curso === null) return <><h1>Curso no encontrado</h1><p>No existe en {uni.nombre}.</p><Link to="../cursos">Volver a cursos</Link></>;

  return (
    <>
      <Encabezado migas={[{ texto: 'Cursos', a: '../cursos' }, { texto: curso.nombre }]} titulo={curso.nombre} sub={`${curso.codigo} · ${curso.periodo}`} />
      <h2>Estudiantes</h2>
      <PanelEstudiantes uni={uni} cursoId={curso.id} cursoCodigo={curso.codigo} />
    </>
  );
}
