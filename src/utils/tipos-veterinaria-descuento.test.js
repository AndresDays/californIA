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
