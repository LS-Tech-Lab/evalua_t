import { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { adminEvalApi } from '../../lib/api';
import MarcoClase from '../../components/MarcoClase';

/** El docente abre cualquier clase de su universidad (publicada o no). No guarda avance. */
export default function VerClaseDocente() {
  const { uid, claseId } = useParams<{ uid: string; claseId: string }>();
  const cargar = useCallback(() => adminEvalApi.clasePase(uid ?? '', claseId ?? ''), [uid, claseId]);
  return <MarcoClase cargar={cargar} volverA={(c) => (c ? `/u/${uid}/cursos/${c}` : `/u/${uid}/cursos`)} vistaDocente />;
}
