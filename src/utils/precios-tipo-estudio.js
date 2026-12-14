// De qué tipo es el estudio de cada precio. La tabla precios_estudios no lo
// guarda -su columna `tipo` sólo dice "Estudio" o "Paquete"-, así que se
// resuelve cruzando la clave con los catálogos: el de imagen dice la
// modalidad, el de laboratorio y el de paquetes dicen que es de laboratorio.
// Lo que no está en ningún catálogo se reconoce por el prefijo de la clave o
// por cómo se escribe la descripción.

export const TIPOS_ESTUDIO_PRECIO = [
	"Laboratorio",
	"Paquete",
	"Ultrasonido",
	"Tomografía",
	"Resonancia",
	"Rayos X",
	"Mastografía",
	"Densitometría",
	"Estudios contrastados",
	"Urgencias y otros",
	"Veterinaria",
	"Otros",
];

const POR_MODALIDAD = {
	ultrasonido: "Ultrasonido",
	tomografia: "Tomografía",
	resonancia: "Resonancia",
	radiografia: "Rayos X",
	mastografia: "Mastografía",
	estudios_contrastados: "Estudios contrastados",
	urgencias_otros: "Urgencias y otros",
	veterinaria: "Veterinaria",
	otro: "Otros",
};

const POR_PREFIJO = [
	["VET-", "Veterinaria"],
	["RM-", "Resonancia"],
	["TAC-", "Tomografía"],
	["US-", "Ultrasonido"],
	["RX-", "Rayos X"],
	["EC-", "Estudios contrastados"],
	["UO-", "Urgencias y otros"],
];

const normalizar = (texto = "") =>
	String(texto ?? "")
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toUpperCase()
		.trim();

export const normalizarClavePrecio = (clave = "") => normalizar(clave);

// Mastografía y densitometría vienen en el catálogo de imagen como "otro": su
// nombre es lo que las distingue.
const porDescripcion = (descripcion) => {
	const texto = normalizar(descripcion);
	if (/MASTOGRAF|MAMOGRAF/.test(texto)) return "Mastografía";
	if (/DENSITOMETR/.test(texto)) return "Densitometría";
	// "Palabra" aquí es lo que no va pegado a otra letra: "U.S. RENAL" lleva
	// puntos y \b no los toma como borde.
	const palabra = (patron) => new RegExp(`(^|[^A-Z])(${patron})(?![A-Z])`).test(texto);
	if (palabra("RM|RESONANCIA")) return "Resonancia";
	if (palabra("TAC|TOMOGRAFIA")) return "Tomografía";
	if (palabra("U\\.\\s?S\\.|USG|ULTRASONIDO")) return "Ultrasonido";
	if (palabra("RX|RADIOGRAFIA")) return "Rayos X";
	return null;
};

// `catalogos`: { imagen: Map(clave -> modalidad), laboratorio: Set(clave),
// paquetes: Set(clave) }, con las claves ya normalizadas.
export const tipoEstudioDePrecio = (precio = {}, catalogos = {}) => {
	const clave = normalizarClavePrecio(precio.clave);
	const modalidad = catalogos.imagen?.get(clave);
	if (modalidad) {
		const porNombre = porDescripcion(precio.descripcion);
		if (porNombre === "Mastografía" || porNombre === "Densitometría") return porNombre;
		return POR_MODALIDAD[modalidad] || "Otros";
	}
	if (normalizar(precio.tipo) === "PAQUETE" || catalogos.paquetes?.has(clave)) return "Paquete";
	if (catalogos.laboratorio?.has(clave)) return "Laboratorio";
	const prefijo = POR_PREFIJO.find(([inicio]) => clave.startsWith(inicio));
	if (prefijo) return prefijo[1];
	return porDescripcion(precio.descripcion) || "Otros";
};

// Para buscar sin que estorben acentos ni mayúsculas.
export const coincideBusquedaPrecio = (precio = {}, termino = "") => {
	const buscado = normalizar(termino);
	if (!buscado) return true;
	return [precio.clave, precio.descripcion, precio.cliente].some((campo) =>
		normalizar(campo).includes(buscado),
	);
};

// Filtra y ordena: por convenio, luego por tipo de estudio en el orden de la
// lista y luego por descripción. Antes salían por orden de alta y las primeras
// páginas eran todas de laboratorio, que fue lo primero que se cargó.
export const filtrarPreciosCatalogo = (precios = [], { convenio = "", tipoEstudio = "", busqueda = "" } = {}) =>
	precios
		.filter(
			(precio) =>
				(!convenio || precio.cliente === convenio) &&
				(!tipoEstudio || precio.tipoEstudio === tipoEstudio) &&
				coincideBusquedaPrecio(precio, busqueda),
		)
		.sort(
			(uno, otro) =>
				String(uno.cliente || "").localeCompare(String(otro.cliente || ""), "es") ||
				TIPOS_ESTUDIO_PRECIO.indexOf(uno.tipoEstudio) - TIPOS_ESTUDIO_PRECIO.indexOf(otro.tipoEstudio) ||
				String(uno.descripcion || "").localeCompare(String(otro.descripcion || ""), "es"),
		);
