/* Punto de entrada: arranca todo y abre la diapositiva guardada en la dirección. */
iniciarTema();
iniciarNavegacion();
iniciarEjercicios();
iniciarInteractivos();
var inicial = numeroEnDireccion();
irA(inicial === null || isNaN(inicial) ? 0 : inicial);
