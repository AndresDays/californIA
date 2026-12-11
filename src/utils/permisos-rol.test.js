import {
	SIN_EMPLEADO_IDENTIFICADO,
	puedeVerCortesDeTodos,
	resolverAlcanceReporte,
	esEstudioLaboratorio,
	esRolSoloLaboratorio,
	filtrarEstudiosSoloLaboratorio,
	filtrarVentasSoloLaboratorio,
} from "./permisos-rol";

const laboratorio = { clave_estudio: "BH", descripcion_estudio: "BIOMETRIA HEMATICA", area: "Hematologia" };
const cultivo = { clave_estudio: "CULT", descripcion_estudio: "CULTIVO DE ORINA", area: "Microbiologia" };
const ultrasonido = { clave_estudio: "US-RENAL", descripcion_estudio: "U.S. RENAL", area: "Ultrasonidos" };
const resonancia = { clave_estudio: "RM-CRANEO", descripcion_estudio: "RM CRANEO SIMPLE", area: "Resonancia magnetica" };

describe("esRolSoloLaboratorio", () => {
	test.each(["quimico", "Químico", " QUIMICO "])("%s sólo ve laboratorio", (rol) => {
		expect(esRolSoloLaboratorio(rol)).toBe(true);
	});

	test.each(["admin", "recepcionista", "radiologo", "", null, undefined])(
		"%s ve todo",
		(rol) => expect(esRolSoloLaboratorio(rol)).toBe(false),
	);
});

describe("esEstudioLaboratorio", () => {
	test("distingue laboratorio de imagen", () => {
		expect(esEstudioLaboratorio(laboratorio)).toBe(true);
		expect(esEstudioLaboratorio(cultivo)).toBe(true);
		expect(esEstudioLaboratorio(ultrasonido)).toBe(false);
		expect(esEstudioLaboratorio(resonancia)).toBe(false);
	});
});

describe("filtrarVentasSoloLaboratorio", () => {
	const ventas = [
		{ id_venta: 1, folio: "C0001", estudios_venta: [laboratorio, ultrasonido] },
		{ id_venta: 2, folio: "A0001", estudios_venta: [ultrasonido, resonancia] },
		{ id_venta: 3, folio: "C0002", estudios_venta: [cultivo] },
	];

	test("al químico le deja sólo las partidas de laboratorio", () => {
		const filtradas = filtrarVentasSoloLaboratorio(ventas, "quimico");

		expect(filtradas.map((venta) => venta.folio)).toEqual(["C0001", "C0002"]);
		expect(filtradas[0].estudios_venta).toEqual([laboratorio]);
	});

	// Una orden de pura imagen no tiene nada que capturar ni entregar para él.
	test("las órdenes que sólo traen imagen desaparecen de su lista", () => {
		expect(
			filtrarVentasSoloLaboratorio(ventas, "quimico").some((venta) => venta.folio === "A0001"),
		).toBe(false);
	});

	test("los demás roles ven las órdenes completas", () => {
		expect(filtrarVentasSoloLaboratorio(ventas, "recepcionista")).toBe(ventas);
		expect(filtrarVentasSoloLaboratorio(ventas, "admin")[1].estudios_venta).toHaveLength(2);
	});

	test("no muta las ventas originales", () => {
		filtrarVentasSoloLaboratorio(ventas, "quimico");
		expect(ventas[0].estudios_venta).toHaveLength(2);
	});
});

describe("filtrarEstudiosSoloLaboratorio", () => {
	test("recorta la lista de estudios del químico", () => {
		expect(
			filtrarEstudiosSoloLaboratorio([laboratorio, ultrasonido, cultivo], "quimico"),
		).toEqual([laboratorio, cultivo]);
	});

	test("otro rol conserva la lista completa", () => {
		const estudios = [laboratorio, ultrasonido];
		expect(filtrarEstudiosSoloLaboratorio(estudios, "admin")).toBe(estudios);
	});
});

// Sólo Director - Radiólogo y Administración ven el corte de cualquiera.
describe("alcance del reporte de ventas por rol", () => {
	test("dirección, administración y desarrollo ven a todos", () => {
		["radiologo", "Radiólogo Director", "administrador", "admin", "desarrollador"].forEach((rol) =>
			expect(puedeVerCortesDeTodos(rol)).toBe(true),
		);
		["recepcionista", "Recepción", "tecnico_recepcion", "Técnico - Recepción", "quimico", "tecnico", ""].forEach(
			(rol) => expect(puedeVerCortesDeTodos(rol)).toBe(false),
		);
	});

	test("los demás quedan fijos en sus ventas y su sucursal aunque pidan otra", () => {
		expect(
			resolverAlcanceReporte({
				rol: "recepcionista",
				idEmpleado: 7,
				idSucursal: 1,
				vendedorSeleccionado: "3",
				sucursalSeleccionada: "2",
			}),
		).toEqual({ vendedor: "7", sucursal: "1", fijo: true });
	});

	test("dirección conserva lo que eligió", () => {
		expect(
			resolverAlcanceReporte({
				rol: "radiologo",
				idEmpleado: 1,
				idSucursal: 1,
				vendedorSeleccionado: "3",
				sucursalSeleccionada: "2",
			}),
		).toEqual({ vendedor: "3", sucursal: "2", fijo: false });
	});

	// Mientras carga la sesión no se muestra el corte de todos por un momento.
	test("sin empleado identificado no casa con nadie", () => {
		expect(resolverAlcanceReporte({ rol: "recepcionista" })).toEqual({
			vendedor: SIN_EMPLEADO_IDENTIFICADO,
			sucursal: "",
			fijo: true,
		});
	});
});
