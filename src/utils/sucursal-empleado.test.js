import {
	agregarSucursalEmpleadoPayload,
	consultarEmpleadoConSucursal,
	resolverSucursalEmpleado,
} from "./sucursal-empleado";

const sucursales = [
	{ id_sucursal: 1, nombre: "CENTRAL DIAGNOSTICA CALIFORNIA" },
	{ id_sucursal: 2, nombre: "IXTAPA" },
	{ id_sucursal: 3, nombre: "MASCOTA" },
];

describe("sucursal del empleado", () => {
	test("resuelve el id de sucursal desde el nombre guardado en empleado", () => {
		expect(
			resolverSucursalEmpleado(
				{ sucursal: "central diagnostica california" },
				sucursales,
			),
		).toEqual({
			id_sucursal: 1,
			sucursal: "CENTRAL DIAGNOSTICA CALIFORNIA",
		});
	});

	test("conserva el texto cuando no encuentra la sucursal en catalogo", () => {
		expect(resolverSucursalEmpleado({ sucursal: "Sucursal vieja" }, sucursales)).toEqual({
			id_sucursal: null,
			sucursal: "Sucursal vieja",
		});
	});

	test("regresa una sucursal vacia cuando el empleado no existe", () => {
		expect(resolverSucursalEmpleado(null, sucursales)).toEqual({
			id_sucursal: null,
			sucursal: "",
		});
	});

	test("agrega los campos de sucursal a un payload existente", () => {
		expect(
			agregarSucursalEmpleadoPayload(
				{ id_venta: 10, descripcion_estudio: "Biometria" },
				{ id_sucursal: 2, sucursal: "IXTAPA" },
			),
		).toEqual({
			id_venta: 10,
			descripcion_estudio: "Biometria",
			id_sucursal: 2,
			sucursal: "IXTAPA",
		});
	});
});

describe("consultarEmpleadoConSucursal", () => {
	const crearSupabase = (empleado, sucursales) => {
		const consultas = [];
		return {
			consultas,
			from: (tabla) => {
				const cadena = {
					select: (columnas) => {
						consultas.push([tabla, columnas]);
						return cadena;
					},
					eq: () => cadena,
					single: () => Promise.resolve({ data: empleado, error: null }),
					then: (resolver) => Promise.resolve({ data: sucursales, error: null }).then(resolver),
				};
				return cadena;
			},
		};
	};

	// La tabla de empleados no tiene id_sucursal: pedirlo hacía fallar la
	// consulta y la venta se guardaba sin vendedor ni sucursal.
	test("pide sólo columnas que existen y resuelve la sucursal por su nombre", async () => {
		const supabase = crearSupabase(
			{ id_empleado: 7, nombre: "Ana Ruiz", sucursal: "Ixtapa" },
			[{ id_sucursal: 1, nombre: "VALLARTA" }, { id_sucursal: 2, nombre: "IXTAPA" }],
		);

		const { empleado, sucursalEmpleado } = await consultarEmpleadoConSucursal(supabase, "auth-ana");

		expect(empleado.id_empleado).toBe(7);
		expect(sucursalEmpleado).toEqual({ id_sucursal: 2, sucursal: "IXTAPA" });
		const [, columnas] = supabase.consultas.find(([tabla]) => tabla === "empleados");
		expect(columnas.split(",").map((c) => c.trim())).toEqual(["id_empleado", "nombre", "rol", "auth_uuid", "sucursal"]);
	});
});
