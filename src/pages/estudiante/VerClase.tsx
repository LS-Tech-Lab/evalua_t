import { useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ErrorApi, clasesApi } from '../../lib/api';
import MarcoClase from '../../components/MarcoClase';

/** El estudiante abre una clase de su curso: el servidor decide si puede verla (matrícula activa y clase publicada). */
export default function VerClase() {
  const { cursoId, claseId } = useParams<{ cursoId: string; claseId: string }>();
  const navegar = useNavigate();
  const cargar = useCallback(
    () => clasesApi.pase(claseId ?? '').catch((e: unknown) => {
      if (e instanceof ErrorApi && e.estado === 401) navegar('/', { replace: true });
      throw e;
    }),
    [claseId, navegar],
  );
  return <MarcoClase cargar={cargar} volverA={(c) => `/curso/${c ?? cursoId}`} guardar={clasesApi.avance} />;
}
