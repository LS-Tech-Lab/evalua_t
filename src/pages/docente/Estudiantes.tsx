import { useOutletContext } from 'react-router-dom';
import { Encabezado } from '../../components/Encabezado';
import PanelEstudiantes from '../../components/PanelEstudiantes';
import type { Universidad } from '../../lib/tipos';

export default function Estudiantes() {
  const uni = useOutletContext<Universidad>();
  return (
    <>
      <Encabezado titulo="Estudiantes" sub={`Matrícula y códigos de acceso · ${uni.nombre}`} />
      <PanelEstudiantes uni={uni} />
    </>
  );
}
