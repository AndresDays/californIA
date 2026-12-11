import { esEstudioImagenCaptura } from "./captura-row-status";

// El químico trabaja el laboratorio: en captura y en entrega de resultados no
// tiene por qué ver —ni tocar— los estudios de imagen de la orden.
const ROLES_SOLO_LABORATORIO = ["quimico", "químico"];

export const esRolSoloLaboratorio = (rol = "") =>
	ROLES_SOLO_LABORATORIO.includes(String(rol || "").trim().toLowerCase());

export const esEstudioLaboratorio = (estudio = {}) => !esEstudioImagenCaptura(estudio);

// Las órdenes conservan su folio y sus datos; lo que se recorta son sus
// partidas. Una orden que sólo trae imagen deja de aparecer, porque para el
// químico no hay nada que capturar ni entregar ahí.
export const filtrarVentasSoloLaboratorio = (ventas = [], rol = "") => {
	if (!esRolSoloLaboratorio(rol)) return ventas;

	return ventas
		.map((venta) => ({
			...venta,
			estudios_venta: (venta?.estudios_venta || []).filter(esEstudioLaboratorio),
		}))
		.filter((venta) => venta.estudios_venta.length > 0);
};

export const filtrarEstudiosSoloLaboratorio = (estudios = [], rol = "") =>
	esRolSoloLaboratorio(rol) ? estudios.filter(esEstudioLaboratorio) : estudios;

// Quién ve el corte de cualquiera: Director - Radiólogo y Administración (y
// Desarrollo, que da soporte). Los demás -recepción, técnicos, químicos- ven
// sólo lo que registraron ellos y en su sucursal: el turno de la mañana y el
// de la tarde entregan cada uno su corte, y una sucursal no revisa la caja de
// otra. Las fechas sí las eligen: pueden consultar su propio histórico.
//
// El alcance se resuelve aquí -y no en cada pantalla- porque de él dependen
// las consultas, la impresión y el archivo exportado, y bastaba olvidar uno
// para que se colara el corte de otra persona.
const ROLES_VEN_CORTES_DE_TODOS = new Set([
	"admin",
	"administrador",
	"radiologo",
	"radiologo_director",
	"desarrollador",
]);

const normalizarRol = (rol = "") =>
	String(rol || "")
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.trim()
		.toLowerCase()
		.replace(/\s*-\s*/g, "_")
		.replace(/\s+/g, "_");

export const puedeVerCortesDeTodos = (rol = "") => ROLES_VEN_CORTES_DE_TODOS.has(normalizarRol(rol));

// Mientras carga la sesión no se sabe quién es: en vez de mostrar todo un
// momento, el filtro no casa con nadie y el reporte sale vacío.
export const SIN_EMPLEADO_IDENTIFICADO = "__sin_empleado__";

// Vendedor y sucursal con los que se consulta el reporte. `fijo` dice que el
// usuario no los puede cambiar: los selects van apagados con su nombre.
export const resolverAlcanceReporte = ({
	rol = "",
	idEmpleado = "",
	idSucursal = "",
	vendedorSeleccionado = "",
	sucursalSeleccionada = "",
} = {}) => {
	if (puedeVerCortesDeTodos(rol)) {
		return { vendedor: vendedorSeleccionado, sucursal: sucursalSeleccionada, fijo: false };
	}
	return {
		vendedor: idEmpleado ? String(idEmpleado) : SIN_EMPLEADO_IDENTIFICADO,
		// Sin sucursal asignada basta el vendedor: sólo ve lo que registró.
		sucursal: idSucursal ? String(idSucursal) : "",
		fijo: true,
	};
};
