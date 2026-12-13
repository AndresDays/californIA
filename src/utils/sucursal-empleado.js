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

// El empleado que registra una venta y la sucursal en la que queda. Se pide su
// id_sucursal -la sucursal asignada- y no sólo el nombre en texto: con el
// puro nombre, una ficha con el texto vacío o escrito distinto al catálogo
// guardaba la venta sin sucursal, y no aparecía en el reporte de quien la
// registró.
export const consultarEmpleadoConSucursal = async (supabase, authId) => {
	const [{ data: empleado }, { data: sucursales }] = await Promise.all([
		supabase
			.from("empleados")
			.select("id_empleado, nombre, rol, auth_uuid, id_sucursal, sucursal")
			.eq("auth_uuid", authId)
			.single(),
		supabase.from("sucursales").select("id_sucursal, nombre"),
	]);
	return { empleado, sucursalEmpleado: resolverSucursalEmpleado(empleado, sucursales || []) };
};
