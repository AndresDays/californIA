import {
	colaEstudiosPorTomar,
	esDeSucursal,
	etiquetaModalidad,
	idsNuevos,
	inicioDiaMexico,
	resultadosListosParaEntrega,
} from "./pantallas-tablet";

describe("pantallas-tablet", () => {
	test("traduce el código de modalidad a un nombre legible", () => {
		expect(etiquetaModalidad("US")).toBe("Ultrasonido");
		expect(etiquetaModalidad("dx")).toBe("Rayos X");
		expect(etiquetaModalidad("MR")).toBe("Resonancia");
		expect(etiquetaModalidad("ZZ")).toBe("ZZ");
		expect(etiquetaModalidad("")).toBe("Estudio");
	});

	test("filtra por sucursal sólo cuando ambos lados la tienen", () => {
		expect(esDeSucursal({ sucursal: "Matríz" }, "MATRIZ")).toBe(true);
		expect(esDeSucursal({ sucursal: "Norte" }, "Matriz")).toBe(false);
		expect(esDeSucursal({ sucursal: "" }, "Matriz")).toBe(true);
		expect(esDeSucursal({ sucursal: "Norte" }, "")).toBe(true);
	});

	test("recepción ve sólo lo listo y no entregado", () => {
		const tarjetas = resultadosListosParaEntrega([
			{ id_estudio: 1, tipo_estudio: "US", listo_entrega: true, entregado: false, pacientes: { nombre: "Ana" }, ventas: { folio: "A-1" } },
			{ id_estudio: 2, tipo_estudio: "DX", listo_entrega: true, entregado: true },
			{ id_estudio: 3, tipo_estudio: "CT", listo_entrega: false, entregado: false },
		]);
		expect(tarjetas).toEqual([
			expect.objectContaining({ id: 1, modalidad: "Ultrasonido", paciente: "Ana", folio: "A-1" }),
		]);
	});

	test("la cola de técnicos va en orden de registro y deja fuera lo ya tomado", () => {
		const cola = colaEstudiosPorTomar([
			{ id_estudio: 5, tipo_estudio: "DX", estado: "POR ASIGNAR", fecha_estudio: "2026-12-14 10:30:00" },
			{ id_estudio: 4, tipo_estudio: "US", estado: "POR ASIGNAR", fecha_estudio: "2026-12-14 09:15:00" },
			{ id_estudio: 6, tipo_estudio: "CT", estado: "POR ASIGNAR", storage_path: "x/y", fecha_estudio: "2026-12-14 08:00:00" },
			{ id_estudio: 7, tipo_estudio: "MR", estado: "COMPLETADO", fecha_estudio: "2026-12-14 08:00:00" },
		]);
		expect(cola.map((tarjeta) => tarjeta.id)).toEqual([4, 5]);
		expect(cola[0].modalidad).toBe("Ultrasonido");
	});

	test("la primera carga no marca nada como nuevo", () => {
		expect(idsNuevos(null, [{ id: 1 }])).toEqual([]);
		expect(idsNuevos(new Set([1]), [{ id: 1 }, { id: 2 }])).toEqual([2]);
	});

	test("el inicio del día usa la fecha de México", () => {
		expect(inicioDiaMexico(new Date("2026-12-15T03:00:00Z"))).toBe("2026-12-14 00:00:00");
	});
});

describe("acceso a las pantallas de tablet", () => {
	const { puedeAccederRuta } = jest.requireActual("./role-permissions");
	test("recepción entra a su pantalla y el técnico a la suya", () => {
		expect(puedeAccederRuta("recepcionista", "/pantalla-recepcion")).toBe(true);
		expect(puedeAccederRuta("tecnico_radiologia", "/pantalla-tecnicos")).toBe(true);
		expect(puedeAccederRuta("tecnico_recepcion", "/pantalla-recepcion")).toBe(true);
		expect(puedeAccederRuta("tecnico_recepcion", "/pantalla-tecnicos")).toBe(true);
	});
});

describe("pantalla fija de la tablet", () => {
	const { guardarPantallaFija, obtenerPantallaFija, olvidarPantallaFija } = jest.requireActual("./pantalla-fija");
	afterEach(() => olvidarPantallaFija());
	test("recuerda sólo pantallas de pared y se libera al salir", () => {
		guardarPantallaFija("/reporte-ventas");
		expect(obtenerPantallaFija()).toBe("");
		guardarPantallaFija("/pantalla-tecnicos");
		expect(obtenerPantallaFija()).toBe("/pantalla-tecnicos");
		olvidarPantallaFija();
		expect(obtenerPantallaFija()).toBe("");
	});
});

describe("menú de pantallas por rol", () => {
	const { filtrarMenuPorRol } = jest.requireActual("./role-permissions");
	const { sidebarItems } = jest.requireActual("../components/sidebar-menu");
	const submenuPantallas = (rol) =>
		filtrarMenuPorRol(sidebarItems, rol)
			.find((item) => item.id === "pantallas")
			?.submenu.map((sub) => sub.id) || null;
	test("cada rol ve la pantalla que le toca", () => {
		expect(submenuPantallas("admin")).toEqual(["pantalla-recepcion", "pantalla-tecnicos"]);
		expect(submenuPantallas("recepcionista")).toEqual(["pantalla-recepcion"]);
		expect(submenuPantallas("tecnico_radiologia")).toEqual(["pantalla-tecnicos"]);
		expect(submenuPantallas("tecnico_recepcion")).toEqual(["pantalla-recepcion", "pantalla-tecnicos"]);
		expect(submenuPantallas("quimico")).toBeNull();
		expect(submenuPantallas("visitadora")).toBeNull();
	});
});
