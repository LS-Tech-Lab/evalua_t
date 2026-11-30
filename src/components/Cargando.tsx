// Mientras llegan los datos: un esqueleto gris con la forma de una lista, para que la pantalla no salte.
export default function Cargando({ pantalla = false }: { pantalla?: boolean }) {
  return (
    <div className={pantalla ? 'cargando cargando-pantalla' : 'cargando'} role="status">
      <span className="solo-lectores">Cargando…</span>
      <div className="esqueleto" aria-hidden="true"><i /><i /><i /></div>
    </div>
  );
}
