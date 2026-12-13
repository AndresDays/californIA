const limpiarSucursal = (valor) =>
	String(valor || "")
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.trim()
		.replace(/\s+/g, " ")
		.toUpperCase();

export const resolverSucursalEmpleado = (empleado = {}, sucursales = []) => {
	const empleadoSeguro = empleado || {};
	const sucursalTexto =
		empleadoSeguro.sucursal || empleadoSeguro.sucursales?.nombre || "";
	const sucursalNormalizada = limpiarSucursal(sucursalTexto);
	const sucursalCatalogo = sucursales.find(
		(sucursal) => limpiarSucursal(sucursal.nombre) === sucursalNormalizada,
	);
	const idSucursal =
		empleadoSeguro.id_sucursal ||
		empleadoSeguro.sucursales?.id_sucursal ||
		sucursalCatalogo?.id_sucursal ||
		null;

	return {
		id_sucursal: idSucursal,
		sucursal: sucursalCatalogo?.nombre || sucursalTexto || "",
	};
};

export const agregarSucursalEmpleadoPayload = (payload, sucursalEmpleado) => ({
	...payload,
	id_sucursal: sucursalEmpleado?.id_sucursal || null,
	sucursal: sucursalEmpleado?.sucursal || "",
});

// El empleado que registra una venta y la sucursal en la que queda. La tabla
// de empleados guarda la sucursal como texto (no tiene id_sucursal): el id se
// resuelve contra el catálogo de sucursales. Pedir una columna que no existe
// hacía fallar la consulta entera, y la venta se guardaba sin vendedor ni
// sucursal.
export const COLUMNAS_EMPLEADO_VENTA = "id_empleado, nombre, rol, auth_uuid, sucursal";

export const consultarEmpleadoConSucursal = async (supabase, authId) => {
	const [{ data: empleado }, { data: sucursales }] = await Promise.all([
		supabase
			.from("empleados")
			.select(COLUMNAS_EMPLEADO_VENTA)
			.eq("auth_uuid", authId)
			.single(),
		supabase.from("sucursales").select("id_sucursal, nombre"),
	]);
	return { empleado, sucursalEmpleado: resolverSucursalEmpleado(empleado, sucursales || []) };
};
