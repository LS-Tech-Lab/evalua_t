import { useOutletContext } from 'react-router-dom';
import PanelEstudiantes from '../../components/PanelEstudiantes';
import type { Universidad } from '../../lib/tipos';

export default function Estudiantes() {
  const uni = useOutletContext<Universidad>();
  return (
    <>
      <h1>Estudiantes</h1>
      <PanelEstudiantes uni={uni} />
    </>
  );
}
