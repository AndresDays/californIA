// Una tablet de pared queda "fija" en su pantalla: si se reinicia o se vuelve
// a iniciar sesión, la app instalada (PWA) abre directo esa pantalla en lugar
// del inicio. Se libera con el botón "Salir" de la propia pantalla.

const CLAVE = "californIA:pantalla-fija";
export const PANTALLAS_PARED = ["/pantalla-recepcion", "/pantalla-tecnicos"];

const almacen = () => {
	try {
		return globalThis.localStorage || null;
	} catch {
		return null;
	}
};

export const guardarPantallaFija = (ruta) => {
	if (!PANTALLAS_PARED.includes(ruta)) return;
	try {
		almacen()?.setItem(CLAVE, ruta);
	} catch {
		// Sin almacenamiento la pantalla funciona igual; sólo no se recuerda.
	}
};

export const obtenerPantallaFija = () => {
	try {
		const ruta = almacen()?.getItem(CLAVE) || "";
		return PANTALLAS_PARED.includes(ruta) ? ruta : "";
	} catch {
		return "";
	}
};

export const olvidarPantallaFija = () => {
	try {
		almacen()?.removeItem(CLAVE);
	} catch {
		// Nada que limpiar.
	}
};
