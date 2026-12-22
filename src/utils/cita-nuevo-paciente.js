import { convenioCubreEstudio, reglaConvenioParaEstudio } from "./folios";
const normalizarTexto = (valor = "") =>
	valor
		.toString()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/\s+/g, " ")
		.trim();

// La descripción sirve de respaldo para cruzar la lista de precios con el
// catálogo cuando las claves de una y otro no se capturaron igual.
export const normalizarDescripcionEstudio = (valor = "") => normalizarTexto(valor);

export const resolverEmpresaOperativaCatalogo = (empresaNombre = "") => {
	const texto = normalizarTexto(empresaNombre);
	if (/\bcdi\b|integral|diagnostico por imagen|imagen pvr/.test(texto)) return "CDI";
	if (/\bcdc\b|california/.test(texto)) return "CDC";
	return "";
};

const esTextoVeterinaria = (texto = "") => /veterinari|mascota|\bpets?\b/.test(texto);

// Dentro de veterinaria, un tipo puede nombrar una sola modalidad -"Resonancias
// PET"-: entonces sólo se ofrecen esos estudios (sus descripciones empiezan con
// RM, TAC, RX o US). "Veterinaria" a secas ofrece todos.
const PREFIJO_VETERINARIA = [
	[/resonancia|\brm\b/, "rm"],
	[/tomografia|\btac\b/, "tac"],
	[/radiologia|radiografia|rayos|\brx\b/, "rx"],
	[/ultrasonido|ultrasonografia|\bus\b/, "us"],
];

export const prefijoVeterinariaDesdeTipo = (tipoNombre = "") => {
	const texto = normalizarTexto(tipoNombre);
	if (!esTextoVeterinaria(texto)) return "";
	return PREFIJO_VETERINARIA.find(([patron]) => patron.test(texto))?.[1] || "";
};

const coincidePrefijoVeterinaria = (estudio = {}, prefijo = "") => {
	if (!prefijo) return true;
	const descripcion = normalizarTexto(estudio.descripcion);
	const clave = normalizarTexto(estudio.clave);
	return descripcion.startsWith(`${prefijo} `) || clave.startsWith(`vet-${prefijo}-`);
};

export const resolverModalidadDesdeTipo = (tipoNombre = "") => {
	const texto = normalizarTexto(tipoNombre);
	if (!texto) return "";
	if (/laboratorio|lab/.test(texto)) return "laboratorio";
	// Va antes que las modalidades: "Resonancias PET" o "RM mascotas" son
	// estudios de veterinaria, no la resonancia de personas.
	if (esTextoVeterinaria(texto)) return "veterinaria";
	if (/resonancia|\brm\b/.test(texto)) return "resonancia";
	if (/ultrasonido|ultrasonografia|\bus\b/.test(texto)) return "ultrasonido";
	if (/tomografia|\btac\b/.test(texto)) return "tomografia";
	if (/radiologia|radiografia|rayos|\brx\b/.test(texto)) return "radiografia";
	if (/contrast/.test(texto)) return "estudios_contrastados";
	if (/urgencia/.test(texto)) return "urgencias_otros";
	if (/veterinaria/.test(texto)) return "veterinaria";
	if (/mastografia|mamografia/.test(texto)) return "mastografia";
	if (/otros|otro/.test(texto)) return "otro";
	return "";
};

// Los paquetes son de laboratorio y se ofrecen a todos los clientes, tengan o no
// precio pactado, así que se marcan para que el tarifario del convenio no los
// deje fuera de la búsqueda.
export const construirPaqueteCatalogoUnificado = (paquete) => ({
	...construirEstudioCatalogoUnificado(paquete, "laboratorio"),
	id: `paquete-${paquete.id}`,
	es_paquete: true,
	tipo: "Paquete",
	area: paquete.area || "Paquetes",
});

export const construirEstudioCatalogoUnificado = (estudio, modulo = "laboratorio") => {
	const esImagen = modulo === "imagen";
	return {
		...estudio,
		id: `${modulo}-${estudio.id}`,
		id_catalogo: estudio.id,
		modulo,
		clave: estudio.clave,
		descripcion: estudio.descripcion,
		area: estudio.area || (esImagen ? "Imagen" : ""),
		diasProceso: estudio.dias_proceso || 1,
		id_empresa: esImagen ? estudio.id_empresa || null : null,
		empresa_operativa: esImagen ? estudio.empresa_operativa || "" : "",
		modalidad: esImagen ? estudio.modalidad || "" : "laboratorio",
		requiere_imagen: esImagen,
		requiere_interpretacion: Boolean(estudio.requiere_interpretacion),
		requiere_contraste: Boolean(estudio.requiere_contraste),
	};
};

export const normalizarClaveEstudio = (clave = "") =>
	String(clave ?? "")
		.trim()
		.toUpperCase();

// Clientes como IMSS o ISSSTE sólo tienen precio pactado para una parte del
// catálogo: cuando se conocen sus claves con precio, la búsqueda no ofrece
// estudios que después habría que cotizar a mano.
export const filtrarEstudiosCatalogo = ({
	estudios = [],
	busqueda = "",
	empresaId = "",
	empresaNombre = "",
	tipoNombre = "",
	clavesConPrecio = null,
	reglasConvenio = null,
	exigirTipo = false,
}) => {
	// En la captura de la orden y en la cotización el tipo de estudio va antes
	// que la búsqueda: sin él no se ofrece nada, para que no se cuele un estudio
	// de otro tipo (laboratorio con el tipo en blanco, por ejemplo).
	if (exigirTipo && !normalizarTexto(tipoNombre)) return [];
	const termino = normalizarTexto(busqueda);
	const clavesPermitidas =
		clavesConPrecio instanceof Set
			? clavesConPrecio
			: Array.isArray(clavesConPrecio) && clavesConPrecio.length > 0
				? new Set(clavesConPrecio.map(normalizarClaveEstudio))
				: null;
	const empresaOperativa = resolverEmpresaOperativaCatalogo(empresaNombre);
	const modalidad = resolverModalidadDesdeTipo(tipoNombre);
	const tieneTipoSeleccionado = Boolean(normalizarTexto(tipoNombre));
	const tipoEsLaboratorio = modalidad === "laboratorio";
	const prefijoVeterinaria = prefijoVeterinariaDesdeTipo(tipoNombre);
	// Un cliente que ya tiene precio en algún estudio de veterinaria la maneja:
	// se le ofrece toda, aunque su lista no traiga cada estudio.
	const clienteManejaVeterinaria = Boolean(
		clavesPermitidas?.size &&
			estudios.some(
				(estudio) =>
					estudio.modalidad === "veterinaria" &&
					clavesPermitidas.has(normalizarClaveEstudio(estudio.clave)),
			),
	);

	return estudios.filter((estudio) => {
		// Los paquetes se ofrecen a todos los clientes: no dependen de que el
		// convenio los tenga en su tarifario.
		// La veterinaria tampoco, para quien ya la maneja: lo que falte en su
		// lista se cobra con el precio de particular, así que el cliente de
		// veterinarios no se queda sin las resonancias de mascota por no
		// tenerlas en su tarifario.
		if (
			!estudio.es_paquete &&
			!(clienteManejaVeterinaria && estudio.modalidad === "veterinaria") &&
			clavesPermitidas?.size &&
			!clavesPermitidas.has(normalizarClaveEstudio(estudio.clave))
		) {
			return false;
		}

		// El convenio del paciente sólo cubre ciertas modalidades: lo que no tiene
		// pactado no se ofrece.
		if (reglasConvenio?.length && !convenioCubreEstudio(estudio, reglasConvenio)) {
			return false;
		}

		const coincideBusqueda =
			!termino ||
			normalizarTexto(estudio.descripcion).includes(termino) ||
			normalizarTexto(estudio.clave).includes(termino);
		if (!coincideBusqueda) return false;

		if (estudio.modulo === "imagen") {
			// Con convenio manda la empresa que factura, no la del catálogo: la
			// tomografía de Anamaya es un estudio de CDI que se factura por CDC, y
			// tiene que aparecer con CDC seleccionada.
			const reglaEmpresa = reglasConvenio?.length
				? reglaConvenioParaEstudio(estudio, reglasConvenio)
				: null;

			if (reglaEmpresa) {
				if (empresaOperativa && reglaEmpresa.empresa !== empresaOperativa) return false;
			} else if (empresaId && estudio.id_empresa) {
				if (String(estudio.id_empresa) !== String(empresaId)) return false;
			} else if (empresaOperativa) {
				if (estudio.empresa_operativa !== empresaOperativa) return false;
			}
		}

		if (estudio.modulo === "laboratorio") {
			return !tieneTipoSeleccionado || tipoEsLaboratorio;
		}

		if (modalidad && estudio.modalidad !== modalidad) return false;
		if (modalidad === "veterinaria" && !coincidePrefijoVeterinaria(estudio, prefijoVeterinaria)) {
			return false;
		}

		return true;
	});
};

export const tipoEstudioEsImagen = (tipoNombre = "") => {
	const modalidad = resolverModalidadDesdeTipo(tipoNombre);
	return Boolean(modalidad && modalidad !== "laboratorio");
};

export const resolverCodigoTipoRadiologia = (estudio = {}) => {
	const clave = normalizarTexto(estudio.clave || estudio.clave_estudio || "");
	const modalidad = normalizarTexto(estudio.modalidad || "");
	const texto = normalizarTexto(
		`${estudio.area || ""} ${estudio.descripcion || ""} ${estudio.descripcion_estudio || ""}`,
	);

	if (clave.startsWith("rm-") || modalidad === "resonancia" || /\brm\b|resonancia/.test(texto)) return "MR";
	if (clave.startsWith("tac-") || modalidad === "tomografia" || /\btac\b|tomografia/.test(texto)) return "CT";
	if (clave.startsWith("rx-") || modalidad === "radiografia" || /\brx\b|radiografia|radiologia|rayos/.test(texto)) return "DX";
	if (clave.startsWith("us-") || modalidad === "ultrasonido" || /\bus\b|ultrasonido|ultrasonografia/.test(texto)) return "US";
	if (modalidad === "mastografia" || /mastografia|mamografia/.test(texto)) return "MG";

	throw new Error("Modalidad de radiologia no compatible con DICOM Cloud");
};

export const dividirEstudiosCita = (tipoEstudio = "") =>
	tipoEstudio
		.split(",")
		.map((estudio) => estudio.trim())
		.filter(Boolean);

export const encontrarEstudioCatalogo = (estudioCita, estudiosDisponibles = []) => {
	const estudioNormalizado = normalizarTexto(estudioCita);
	if (!estudioNormalizado) return null;

	return (
		estudiosDisponibles.find((estudio) => {
			const clave = normalizarTexto(estudio.clave);
			const descripcion = normalizarTexto(estudio.descripcion);
			return clave === estudioNormalizado || descripcion === estudioNormalizado;
		}) ||
		estudiosDisponibles.find((estudio) => {
			const descripcion = normalizarTexto(estudio.descripcion);
			return (
				descripcion.includes(estudioNormalizado) ||
				estudioNormalizado.includes(descripcion)
			);
		}) ||
		null
	);
};

export const construirEstudioSeleccionado = ({
	estudioCatalogo,
	precio,
	nombreCliente,
}) => ({
	...estudioCatalogo,
	precio: Number(precio) || 150,
	cantidad: 1,
	diasProceso: estudioCatalogo.diasProceso || estudioCatalogo.dias_proceso || 1,
	cliente: nombreCliente || "Sin cliente",
});
