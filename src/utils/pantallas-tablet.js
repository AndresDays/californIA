// Lógica de las dos pantallas de pared (tablets): la de recepción, que avisa
// cuando un estudio de imagen ya tiene interpretación y está listo para
// entregar, y la de técnicos, que muestra cuál es el siguiente estudio por
// tomar para que vayan preparando la sala.

import { formatearFechaHoraMexicoLocal } from "./fecha-mexico";

// Cuánto tiempo se queda resaltado en pantalla un aviso nuevo.
export const SEGUNDOS_AVISO_NUEVO = 60;
// Respaldo por si se pierde la conexión en tiempo real: la tablet vuelve a
// consultar cada tanto aunque no llegue ningún evento.
export const SEGUNDOS_RECARGA_RESPALDO = 30;

const MODALIDADES = {
	DX: "Rayos X",
	XR: "Rayos X",
	CR: "Rayos X",
	US: "Ultrasonido",
	CT: "Tomografía",
	MR: "Resonancia",
	MG: "Mastografía",
};

export const etiquetaModalidad = (codigo = "") => {
	const clave = String(codigo || "").trim().toUpperCase();
	return MODALIDADES[clave] || clave || "Estudio";
};

const normalizarSucursal = (valor) =>
	String(valor || "")
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.trim()
		.replace(/\s+/g, " ")
		.toUpperCase();

// La tablet ve lo de su sucursal. Si el estudio o la cuenta de la tablet no
// tienen sucursal, se muestra: es preferible un aviso de más que uno perdido.
export const esDeSucursal = (estudio = {}, sucursalTablet = "") => {
	const deTablet = normalizarSucursal(sucursalTablet);
	const deEstudio = normalizarSucursal(estudio.sucursal);
	return !deTablet || !deEstudio || deTablet === deEstudio;
};

const nombrePaciente = (estudio = {}) =>
	String(estudio.pacientes?.nombre || estudio.nombre_paciente || "").trim() || "Paciente";

const aTarjeta = (estudio = {}) => ({
	id: estudio.id_estudio,
	modalidad: etiquetaModalidad(estudio.tipo_estudio),
	descripcion: String(estudio.descripcion || "").trim(),
	paciente: nombrePaciente(estudio),
	folio: estudio.ventas?.folio || "",
	fechaEstudio: estudio.fecha_estudio || null,
});

// Recepción: estudios interpretados y liberados que todavía no se entregan.
// Llegan ordenados del más reciente al más antiguo.
export const resultadosListosParaEntrega = (estudios = [], sucursalTablet = "") =>
	(estudios || [])
		.filter((estudio) => estudio && estudio.listo_entrega && !estudio.entregado)
		.filter((estudio) => esDeSucursal(estudio, sucursalTablet))
		.map(aTarjeta);

// Inicio del día de hoy en hora de México, con el mismo formato con el que se
// guarda `fecha_estudio` (sin zona horaria).
export const inicioDiaMexico = (fecha = new Date()) =>
	`${formatearFechaHoraMexicoLocal(fecha).slice(0, 10)} 00:00:00`;

const marcaFecha = (valor) => {
	const tiempo = new Date(String(valor || "").replace(" ", "T")).getTime();
	return Number.isFinite(tiempo) ? tiempo : Number.MAX_SAFE_INTEGER;
};

// Técnicos: estudios de hoy que todavía no se toman (sin imagen), en el orden
// en que se registraron. El primero es el siguiente.
export const colaEstudiosPorTomar = (estudios = [], sucursalTablet = "") =>
	(estudios || [])
		.filter((estudio) => estudio && !estudio.storage_path)
		.filter((estudio) => String(estudio.estado || "").toUpperCase() === "POR ASIGNAR")
		.filter((estudio) => esDeSucursal(estudio, sucursalTablet))
		.sort((a, b) => marcaFecha(a.fecha_estudio) - marcaFecha(b.fecha_estudio) || a.id_estudio - b.id_estudio)
		.map(aTarjeta);

// Ids que aparecen en la lista nueva y no estaban en la anterior. En la primera
// carga (`anteriores` nulo) no hay nada "nuevo": lo que ya estaba al encender
// la tablet no debe sonar.
export const idsNuevos = (anteriores, tarjetas = []) => {
	if (!anteriores) return [];
	return tarjetas.map((tarjeta) => tarjeta.id).filter((id) => !anteriores.has(id));
};

export const horaEstudio = (fechaEstudio) => {
	if (!fechaEstudio) return "";
	const fecha = new Date(String(fechaEstudio).replace(" ", "T"));
	if (Number.isNaN(fecha.getTime())) return "";
	return fecha.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
};
