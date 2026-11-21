export type Universidad = { id: string; nombre: string; sigla: string };

export type Curso = { id: string; universidad_id: string; nombre: string; codigo: string; periodo: string; estado: string };

export type CursoResumen = { id: string; codigo: string; nombre: string };

export type EstudianteFila = {
  membresia_id: string;
  nombre: string;
  estado: 'activa' | 'suspendida' | 'retirada';
  cedula: string; // ya enmascarada por el servidor
  bloqueado_hasta: string | null;
  codigo_estado: 'activo' | 'revocado' | 'reemplazado' | 'ninguno';
  ultimo_uso: string | null;
  cursos: CursoResumen[];
};

export type ResultadoFila = {
  fila: number;
  nombre?: string;
  cedula?: string;
  estado: 'nuevo' | 'existente' | 'creado' | 'error';
  mensaje?: string;
  codigo?: string;
};
