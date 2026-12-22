import {
	filtrarEstudiosCatalogo,
	prefijoVeterinariaDesdeTipo,
	resolverModalidadDesdeTipo,
} from "./cita-nuevo-paciente";
import { resolverClavesConPrecioCliente } from "./precios-cliente";
import { filtrarTiposConEstudiosConPrecio } from "./tipos-estudio-convenio";

const imagen = (clave, descripcion, modalidad) => ({
	id: `imagen-${clave}`,
	modulo: "imagen",
	clave,
	descripcion,
	modalidad,
	empresa_operativa: "CDC",
	id_empresa: 1,
});

const catalogo = [
	imagen("VET-RM-CRANEO-SIMPLE", "RM CRANEO SIMPLE", "veterinaria"),
	imagen("VET-RX-TORAX", "RX TORAX", "veterinaria"),
	imagen("RM-CRANEO", "RM CRANEO SIMPLE", "resonancia"),
	imagen("US-ABD", "US ABDOMEN", "ultrasonido"),
];
const tipos = [
	{ id_tipo_estudio: 1, nombre: "Veterinaria" },
	{ id_tipo_estudio: 2, nombre: "Resonancia" },
	{ id_tipo_estudio: 3, nombre: "Ultrasonido" },
	{ id_tipo_estudio: 4, nombre: "Resonancias PET" },
];
const precios = (claves) => ({ claves: new Set(claves.map((c) => c.toUpperCase())), descripciones: new Set() });
const claves = (lista) =>
	filtrarEstudiosCatalogo({ estudios: catalogo, empresaId: "1", empresaNombre: "CDC", ...lista }).map((e) => e.clave);

describe("clientes de porcentaje", () => {
	test("ven todos los tipos y estudios; los demás clientes siguen con su tarifario", () => {
		const tarifario = precios(["US-ABD"]);
		expect(resolverClavesConPrecioCliente(tarifario, catalogo, "10%")).toBeNull();
		const delConvenio = resolverClavesConPrecioCliente(tarifario, catalogo, "TERRONERA");
		expect([...delConvenio]).toEqual(["US-ABD"]);

		const visibles = (clavesConPrecio) =>
			filtrarTiposConEstudiosConPrecio({ tipos, estudios: catalogo, clavesConPrecio, empresaId: "1", empresaNombre: "CDC" }).map((t) => t.nombre);
		expect(visibles(resolverClavesConPrecioCliente(tarifario, catalogo, "20%"))).toEqual(tipos.map((t) => t.nombre));
		expect(visibles(delConvenio)).toEqual(["Ultrasonido"]);
	});
});

describe("veterinaria", () => {
	test("Resonancias PET es veterinaria y sólo ofrece sus resonancias", () => {
		expect(resolverModalidadDesdeTipo("Resonancias PET")).toBe("veterinaria");
		expect(resolverModalidadDesdeTipo("Resonancia")).toBe("resonancia");
		expect(prefijoVeterinariaDesdeTipo("Resonancias PET")).toBe("rm");
		expect(prefijoVeterinariaDesdeTipo("Veterinaria")).toBe("");
		expect(claves({ tipoNombre: "Resonancias PET" })).toEqual(["VET-RM-CRANEO-SIMPLE"]);
		expect(claves({ tipoNombre: "Veterinaria" })).toEqual(["VET-RM-CRANEO-SIMPLE", "VET-RX-TORAX"]);
	});

	test("quien maneja veterinaria ve las resonancias de mascota aunque no estén en su lista", () => {
		const veterinarios = new Set(["VET-RX-TORAX"]);
		expect(claves({ tipoNombre: "Veterinaria", clavesConPrecio: veterinarios })).toEqual([
			"VET-RM-CRANEO-SIMPLE",
			"VET-RX-TORAX",
		]);
		// Un cliente sin veterinaria en su lista no la gana.
		expect(claves({ tipoNombre: "Veterinaria", clavesConPrecio: new Set(["US-ABD"]) })).toEqual([]);
	});
});

describe("ajustes tras revisar en producción", () => {
	const { resolverTiposEstudioConvenio } = jest.requireActual("./tipos-estudio-convenio");
	const empresas = [
		{ id_empresa: 1, nombre: "CENTRAL DIAGNOSTICA CALIFORNIA" },
		{ id_empresa: 2, nombre: "CENTRO INTEGRAL DE DIAGNOSTICO POR IMAGEN" },
	];
	const filas = [
		{ id_empresa: 1, tipos_estudio: { id_tipo_estudio: 1, nombre: "Laboratorio" } },
		{ id_empresa: 1, tipos_estudio: { id_tipo_estudio: 2, nombre: "Resonancia" } },
		{ id_empresa: 2, tipos_estudio: { id_tipo_estudio: 3, nombre: "Tomografia" } },
		{ id_empresa: 2, tipos_estudio: { id_tipo_estudio: 4, nombre: "Ultrasonido" } },
	];

	test("con cliente de porcentaje salen los tipos de todas las empresas", () => {
		const nombres = (todasLasEmpresas) =>
			resolverTiposEstudioConvenio({ filas, empresas, idEmpresaSeleccionada: 1, todasLasEmpresas }).map((t) => t.nombre);
		expect(nombres(false)).toEqual(["Laboratorio", "Resonancia"]);
		expect(nombres(true)).toEqual(["Laboratorio", "Resonancia", "Tomografia", "Ultrasonido"]);
	});

	test("sin filtro de empresa, el cliente de porcentaje ve estudios de CDI con CDC elegida", () => {
		const tac = { ...imagen("TAC-CRANEO", "TAC CRANEO", "tomografia"), id_empresa: 2, empresa_operativa: "CDI" };
		const conEmpresa = filtrarEstudiosCatalogo({ estudios: [tac], empresaId: "1", empresaNombre: "CDC", tipoNombre: "Tomografia" });
		const sinEmpresa = filtrarEstudiosCatalogo({ estudios: [tac], empresaId: "", empresaNombre: "", tipoNombre: "Tomografia" });
		expect(conEmpresa).toHaveLength(0);
		expect(sinEmpresa).toHaveLength(1);
	});

	test("el cliente VETERINARIOS con lista de sólo laboratorio gana toda la veterinaria", () => {
		const lab = { id: "laboratorio-1", modulo: "laboratorio", clave: "BH", descripcion: "BIOMETRIA", modalidad: "laboratorio" };
		const estudios = [lab, ...catalogo];
		const tarifario = precios(["BH"]);
		const clavesVet = resolverClavesConPrecioCliente(tarifario, estudios, "VETERINARIOS");
		expect([...clavesVet].sort()).toEqual(["BH", "VET-RM-CRANEO-SIMPLE", "VET-RX-TORAX"]);
		const visibles = filtrarTiposConEstudiosConPrecio({
			tipos: [{ id_tipo_estudio: 9, nombre: "Laboratorio" }, ...tipos],
			estudios,
			clavesConPrecio: clavesVet,
			empresaId: "1",
			empresaNombre: "CDC",
		}).map((t) => t.nombre);
		expect(visibles).toEqual(["Laboratorio", "Veterinaria", "Resonancias PET"]);
		// Otro cliente con la misma lista sigue sólo con laboratorio.
		expect([...resolverClavesConPrecioCliente(tarifario, estudios, "TERRONERA")]).toEqual(["BH"]);
	});
});
