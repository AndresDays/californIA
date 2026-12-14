import {
	buscarEstudiosParaPrecio,
	combinarResultadosEstudios,
	limpiarTerminoBusqueda,
} from "./busqueda-estudios-precio";

const crearSupabase = (porTabla) => {
	const tablas = [];
	return {
		tablas,
		from: (tabla) => {
			tablas.push(tabla);
			const builder = {
				select: () => builder,
				or: () => builder,
				order: () => builder,
				limit: () => Promise.resolve(porTabla[tabla] || { data: [], error: null }),
			};
			return builder;
		},
	};
};

describe("busqueda-estudios-precio", () => {
	test("busca en laboratorio, imagen y paquetes", async () => {
		const supabase = crearSupabase({
			estudios_lab_catalogo: { data: [{ id: 1, clave: "BH", descripcion: "Biometría hemática" }], error: null },
			estudios_imagen_catalogo: { data: [{ id: 2, clave: "US-ABD", descripcion: "Ultrasonido abdominal", modalidad: "ULTRASONIDO" }], error: null },
			paquetes: { data: [{ id: 3, clave: "PTIR", descripcion: "Perfil tiroideo" }], error: null },
		});
		const resultados = await buscarEstudiosParaPrecio(supabase, "ab");
		expect(supabase.tablas).toEqual(["estudios_lab_catalogo", "estudios_imagen_catalogo", "paquetes"]);
		expect(resultados).toEqual([
			expect.objectContaining({ clave: "BH", origen: "Laboratorio", tipo: "Estudio" }),
			expect.objectContaining({ clave: "US-ABD", origen: "Ultrasonido", tipo: "Estudio" }),
			expect.objectContaining({ clave: "PTIR", origen: "Paquete", tipo: "Paquete" }),
		]);
	});

	test("si un catálogo falla, los demás siguen", async () => {
		const supabase = crearSupabase({
			estudios_lab_catalogo: { data: null, error: { message: "x" } },
			estudios_imagen_catalogo: { data: [{ id: 2, clave: "RX-TX", descripcion: "Tórax", modalidad: "Radiografia" }], error: null },
		});
		const resultados = await buscarEstudiosParaPrecio(supabase, "torax");
		expect(resultados.map((r) => r.clave)).toEqual(["RX-TX"]);
	});

	test("no busca con menos de dos letras y limpia caracteres del filtro", async () => {
		expect(await buscarEstudiosParaPrecio(crearSupabase({}), "a")).toEqual([]);
		expect(limpiarTerminoBusqueda("tórax, (pa)%")).toBe("tórax pa");
	});

	test("no repite la misma clave del mismo tipo", () => {
		const resultados = combinarResultadosEstudios({
			laboratorio: [{ id: 1, clave: "bh", descripcion: "A" }, { id: 2, clave: "BH", descripcion: "B" }],
		});
		expect(resultados).toHaveLength(1);
	});
});
