// Búsqueda de estudios para dar de alta un precio. Un precio puede ser de un
// estudio de laboratorio, de imagen (rayos X, ultrasonido, tomografía,
// resonancia, mastografía...) o de un paquete, así que se busca en los tres
// catálogos y se juntan los resultados.

const POR_CATALOGO = 10;

// Las comas y los paréntesis rompen el filtro `or` de PostgREST, y % y _ son
// comodines de ilike: se quitan del término.
export const limpiarTerminoBusqueda = (termino = "") =>
	String(termino || "")
		.replace(/[,()%_*\\]/g, " ")
		.replace(/\s+/g, " ")
		.trim();

const capitalizar = (texto = "") => {
	const limpio = String(texto || "").trim().toLowerCase();
	return limpio ? limpio.charAt(0).toUpperCase() + limpio.slice(1) : "";
};

export const combinarResultadosEstudios = ({ laboratorio = [], imagen = [], paquetes = [] } = {}) => {
	const vistos = new Set();
	const resultados = [];
	const agregar = (estudio, origen, tipo) => {
		const clave = String(estudio?.clave || "").trim();
		if (!clave) return;
		const llave = `${tipo}:${clave.toUpperCase()}`;
		if (vistos.has(llave)) return;
		vistos.add(llave);
		resultados.push({
			id: `${origen}-${estudio.id ?? clave}`,
			clave,
			descripcion: String(estudio.descripcion || "").trim(),
			origen: origen === "imagen" ? capitalizar(estudio.modalidad) || "Imagen" : origen === "paquete" ? "Paquete" : "Laboratorio",
			tipo,
		});
	};
	(laboratorio || []).forEach((estudio) => agregar(estudio, "laboratorio", "Estudio"));
	(imagen || []).forEach((estudio) => agregar(estudio, "imagen", "Estudio"));
	(paquetes || []).forEach((paquete) => agregar(paquete, "paquete", "Paquete"));
	return resultados;
};

export const buscarEstudiosParaPrecio = async (supabaseClient, termino) => {
	const limpio = limpiarTerminoBusqueda(termino);
	if (limpio.length < 2) return [];
	const filtro = `clave.ilike.%${limpio}%,descripcion.ilike.%${limpio}%`;
	const consultar = (tabla, columnas) =>
		supabaseClient.from(tabla).select(columnas).or(filtro).order("clave").limit(POR_CATALOGO);

	const [laboratorio, imagen, paquetes] = await Promise.all([
		consultar("estudios_lab_catalogo", "id, clave, descripcion, area"),
		consultar("estudios_imagen_catalogo", "id, clave, descripcion, modalidad"),
		consultar("paquetes", "id, clave, descripcion"),
	]);

	// Si un catálogo falla, los otros dos siguen sirviendo.
	return combinarResultadosEstudios({
		laboratorio: laboratorio?.error ? [] : laboratorio?.data,
		imagen: imagen?.error ? [] : imagen?.data,
		paquetes: paquetes?.error ? [] : paquetes?.data,
	});
};
