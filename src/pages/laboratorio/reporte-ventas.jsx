import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import calendarioIcono from "../../assets/calendarioIcono.png";
import metricasIcono from "../../assets/metricasIcono.png";
import PageLayout from "../../components/page-layout.jsx";
import ModalNotificacion from "../../components/ModalNotificacion";
import ModalMotivoCancelacion from "../../components/modal-motivo-cancelacion";
import { useAuth } from "../../context/auth-context";
import { supabase } from "../../lib/supabase-client";
import { registrarAbonoVenta } from "../../utils/abono-venta";
import { cancelarVenta } from "../../utils/cancelacion-venta";
import { invalidarConsultasDeVentas } from "../../utils/invalidar-consultas-ventas";
import {
	esPagoConTarjeta,
	normalizarCodigoAprobacion,
	normalizarUltimos4,
} from "../../utils/pago-tarjeta";
import { useEmpleadoActual } from "../../hooks/use-empleado-actual";
import {
	useCatalogosReporte,
	usePagosCancelados,
	useReporteVentas,
	useVentasCanceladas,
} from "../../hooks/use-reporte-ventas";
import { clientesParaFiltro } from "../../utils/clientes-seleccionables";
import { useBusquedaPersistente } from "../../hooks/use-busqueda-persistente";
import { useFechaPersistente } from "../../hooks/use-fecha-persistente";
import { resolverAlcanceReporte } from "../../utils/permisos-rol";
import {
	agruparEstudiosVendidos,
	agruparVentasPorDia,
	agruparVentasPorVendedor,
	calcularMetricasVentas,
	calcularResumenCorteVentas,
	calcularSaldoVentaReporte,
	filtrarVentasReporte,
	formatoMonedaReporte,
	obtenerIdSucursalVenta,
	SERIES_FOLIO,
	SIN_SUCURSAL_REPORTE,
} from "../../utils/reporte-ventas";
import { exportarExcel, exportarPDF } from "../../utils/exportar-tabla";
import { FORMA_PAGO_MIXTO, FORMAS_PAGO } from "../../utils/pagos-mixtos";
import { construirDocumentoReporteVentas } from "../../utils/reporte-ventas-print";
import {
	COLUMNAS_TABLA_VENTAS,
	copiarTextoAlPortapapeles,
	filaTablaVenta,
	tablaVentasComoTexto,
} from "../../utils/tabla-reporte-ventas";
import "./reporte-ventas.css";

const hoyMexico = () =>
	new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });

const inicioMesMexico = () => {
	const fecha = new Date(`${hoyMexico()}T00:00:00`);
	fecha.setDate(1);
	return fecha.toISOString().split("T")[0];
};


// En Chrome el calendario de un campo de fecha sólo se abría picando la
// flechita del extremo: picar el ícono o el texto no hacía nada y parecía que
// el filtro no servía. Ahora se abre al picar en cualquier parte del recuadro.
const abrirCalendarioFecha = (event) => {
	const campo = event.currentTarget.querySelector('input[type="date"]');
	if (!campo || campo.disabled) return;
	try {
		campo.showPicker?.();
	} catch {
		campo.focus();
	}
};

const ReporteVentas = () => {
	const [fechaInicial, setFechaInicial] = useFechaPersistente("reporte-ventas:inicio", inicioMesMexico());
	const [fechaFinal, setFechaFinal] = useFechaPersistente("reporte-ventas:fin", hoyMexico());
	const [sucursalSeleccionada, setSucursalSeleccionada] = useState("");
	const [vendedorSeleccionado, setVendedorSeleccionado] = useState("");
	const [formaPagoSeleccionada, setFormaPagoSeleccionada] = useState("");
	const [areaSeleccionada, setAreaSeleccionada] = useState("");
	const [buscarEstudio, setBuscarEstudio] = useBusquedaPersistente("reporte-ventas:estudio");
	const [empresaSeleccionada, setEmpresaSeleccionada] = useState("");
	const [doctorSeleccionado, setDoctorSeleccionado] = useState("");
	// La empresa que factura y la serie del folio: son dos cortes distintos de lo
	// mismo, porque CDC factura tanto su imagen (serie B) como su laboratorio (C).
	const [empresaFacturaSeleccionada, setEmpresaFacturaSeleccionada] = useState("");
	const [serieSeleccionada, setSerieSeleccionada] = useState("");
	const [periodoGrafica, setPeriodoGrafica] = useState("mes");
	const [tipoReporte, setTipoReporte] = useState("general");
	// La gráfica y los rankings arrancan plegados: lo que se consulta a diario es
	// el resumen y la tabla, y así la pantalla abre limpia. Se recuerdan abiertos
	// mientras dure la sesión de la página.
	const [seccionesAbiertas, setSeccionesAbiertas] = useState({ grafica: false, rankings: false });
	const alternarSeccion = (seccion) =>
		setSeccionesAbiertas((actuales) => ({ ...actuales, [seccion]: !actuales[seccion] }));
	const [ventaDetalle, setVentaDetalle] = useState(null);
	const [montoAbono, setMontoAbono] = useState("");
	const [formaPagoAbono, setFormaPagoAbono] = useState("efectivo");
	const [ultimos4Abono, setUltimos4Abono] = useState("");
	const [codigoAprobacionAbono, setCodigoAprobacionAbono] = useState("");
	const [cobrandoAdeudo, setCobrandoAdeudo] = useState(false);
	const [modalCancelacionAbierto, setModalCancelacionAbierto] = useState(false);
	const [notificacion, setNotificacion] = useState({ isOpen: false, mensaje: "", tipo: "exito" });
	const { empleadoData, formatRol, getPrimerNombre } = useEmpleadoActual();
	const { user } = useAuth();
	const queryClient = useQueryClient();

	const desde = fechaInicial;
	const hasta = fechaFinal;
	// Sólo Director - Radiólogo y Administración ven el corte de cualquiera; los
	// demás ven lo que registraron ellos en su sucursal, con las fechas que
	// quieran. La regla vive en permisos-rol para que la consulta, la
	// impresión y el archivo exportado no se puedan separar.
	const {
		vendedor: vendedorReporte,
		sucursal: sucursalReporte,
		fijo: alcanceFijo,
	} = resolverAlcanceReporte({
		rol: empleadoData?.rol,
		idEmpleado: empleadoData?.id_empleado,
		idSucursal: empleadoData?.id_sucursal,
		vendedorSeleccionado,
		sucursalSeleccionada,
	});

	const {
		data: ventas = [],
		isLoading: cargando,
		error: errorQuery,
		refetch: refrescarVentas,
	} = useReporteVentas({ fechaInicial: desde, fechaFinal: hasta });

	const { data: ventasCanceladas = [] } = useVentasCanceladas({ fechaInicial: desde, fechaFinal: hasta });
	const { data: pagosCancelados = 0 } = usePagosCancelados({ fechaInicial: desde, fechaFinal: hasta });
	const { data: catalogos } = useCatalogosReporte();
	const sucursales = catalogos?.sucursales ?? [];
	const vendedores = catalogos?.vendedores ?? [];
	const clientesActivos = catalogos?.clientes ?? [];
	const doctores   = catalogos?.doctores   ?? [];
	const areas      = catalogos?.areas      ?? [];
	const empresas   = catalogos?.empresas   ?? [];

	const errorReporte = errorQuery?.message ?? "";

	// El filtro ofrece los convenios vigentes, más cualquiera que aparezca en las
	// ventas del rango aunque esté dado de baja. Sin eso, las ventas de un
	// convenio dado de baja se verían en la tabla pero no se podrían filtrar,
	// que es justo lo que se quiso evitar cuando se decidió no borrarlos.
	const clientes = useMemo(
		() => clientesParaFiltro(clientesActivos, ventas),
		[clientesActivos, ventas],
	);

	// Las ventas guardadas antes de que el reporte trajera la relación con
	// doctores sólo tienen el id, así que se resuelve con el catálogo.
	const doctorPorId = useMemo(
		() => new Map(doctores.map((doctor) => [String(doctor.id_doctor), doctor.nombre])),
		[doctores],
	);

	const nombreDoctorVenta = (venta) =>
		venta?.doctores?.nombre || doctorPorId.get(String(venta?.id_doctor || "")) || "-";

	const empresaPorId = useMemo(
		() => new Map(empresas.map((empresa) => [String(empresa.id_empresa), empresa.nombre])),
		[empresas],
	);

	const nombreEmpresaVenta = (venta) =>
		venta?.empresas?.nombre || empresaPorId.get(String(venta?.id_empresa || "")) || "-";

	const ventasFiltradas = useMemo(
		() =>
			filtrarVentasReporte(ventas, {
				sucursal: sucursalReporte,
				incluirSinSucursal: alcanceFijo,
				vendedor: vendedorReporte,
				formaPago: formaPagoSeleccionada,
				area: areaSeleccionada,
				cliente: empresaSeleccionada,
				doctor: doctorSeleccionado,
				estudio: buscarEstudio,
				empresaFactura: empresaFacturaSeleccionada,
				serie: serieSeleccionada,
				nombreEmpresaVenta,
			}),
		[
			ventas,
			sucursalReporte,
			alcanceFijo,
			vendedorReporte,
			formaPagoSeleccionada,
			areaSeleccionada,
			empresaSeleccionada,
			doctorSeleccionado,
			buscarEstudio,
			empresaFacturaSeleccionada,
			serieSeleccionada,
			empresaPorId,
		],
	);

	// La empresa del encabezado (CDC, CDI o ambas) ya recorta en el filtro de
	// arriba: el reporte trabaja con lo filtrado tal cual.
	const ventasDelArea = ventasFiltradas;

	// La tabla se lee como bitácora: la venta más vieja arriba y las nuevas
	// hacia abajo. Las descargas y el copiado salen en el mismo orden. La
	// consulta las trae de la más nueva a la más vieja porque Cortes del día
	// la comparte, así que aquí sólo se voltea.
	const ventasEnOrden = useMemo(
		() =>
			[...ventasDelArea].sort(
				(a, b) => new Date(a.fecha_venta || 0) - new Date(b.fecha_venta || 0),
			),
		[ventasDelArea],
	);

	const metricas = useMemo(
		() => calcularMetricasVentas(ventasDelArea),
		[ventasDelArea],
	);

	// Las canceladas pasan por los mismos filtros que el resto del reporte: si
	// se cuentan todas las del rango, el número no cuadraría con lo que se está
	// viendo cuando hay una sucursal o un convenio elegido.
	const canceladasFiltradas = useMemo(
		() =>
			filtrarVentasReporte(ventasCanceladas, {
				sucursal: sucursalReporte,
				incluirSinSucursal: alcanceFijo,
				vendedor: vendedorReporte,
				formaPago: formaPagoSeleccionada,
				area: areaSeleccionada,
				cliente: empresaSeleccionada,
				doctor: doctorSeleccionado,
				estudio: buscarEstudio,
				empresaFactura: empresaFacturaSeleccionada,
				serie: serieSeleccionada,
				nombreEmpresaVenta,
			}),
		[
			ventasCanceladas,
			sucursalReporte,
			alcanceFijo,
			vendedorReporte,
			formaPagoSeleccionada,
			areaSeleccionada,
			empresaSeleccionada,
			doctorSeleccionado,
			buscarEstudio,
			empresaFacturaSeleccionada,
			serieSeleccionada,
			empresaPorId,
		],
	);

	const corte = useMemo(
		() =>
			calcularResumenCorteVentas({
				ventas: ventasDelArea,
				canceladas: canceladasFiltradas,
				pagosCancelados,
			}),
		[ventasDelArea, canceladasFiltradas, pagosCancelados],
	);
	const ventasPorDia = useMemo(
		() => agruparVentasPorDia(ventasDelArea),
		[ventasDelArea],
	);
	const estudiosTop = useMemo(
		() => agruparEstudiosVendidos(ventasDelArea),
		[ventasDelArea],
	);
	const ventasPorVendedor = useMemo(
		() => agruparVentasPorVendedor(ventasDelArea),
		[ventasDelArea],
	);
	const ventasSinSucursal = useMemo(
		() => ventas.filter((venta) => !obtenerIdSucursalVenta(venta)).length,
		[ventas],
	);
	const maxVal = Math.max(...ventasPorDia.map((item) => item.total), 1);

	const setPeriodo = (periodo) => {
		setPeriodoGrafica(periodo);
		const fin = new Date(`${hoyMexico()}T00:00:00`);
		const inicio = new Date(fin);
		if (periodo === "sem") inicio.setDate(fin.getDate() - 6);
		if (periodo === "mes") inicio.setDate(1);
		if (periodo === "ano") {
			inicio.setMonth(0);
			inicio.setDate(1);
		}
		setFechaInicial(inicio.toISOString().split("T")[0]);
		setFechaFinal(fin.toISOString().split("T")[0]);
	};

	const mostrarNotificacion = (mensaje, tipo = "exito") =>
		setNotificacion({ isOpen: true, mensaje, tipo });

	// Excel y PDF salen con las mismas columnas que se ven en pantalla.
	const colsVentas = COLUMNAS_TABLA_VENTAS;
	const filasVentas = (ventasAExportar) =>
		ventasAExportar.map((venta) => filaTablaVenta(venta, { nombreDoctor: nombreDoctorVenta }));

	// La empresa elegida también nombra el archivo que se descarga.
	const nombreArchivoSalida = `reporte-ventas-${desde}-${hasta}-${
		empresaFacturaSeleccionada ? empresaFacturaSeleccionada.toLowerCase() : "cdc-y-cdi"
	}`;

	// La impresión sale con el formato del corte de caja: hoja apaisada, blanco y
	// negro y tablas cuadriculadas. Antes se mandaba la pantalla tal cual, con su
	// fondo oscuro y los controles de la página encima.
	const imprimirReporte = () => {
		const nombreDe = (lista, id, campoId, campoNombre) =>
			lista.find((item) => String(item[campoId]) === String(id))?.[campoNombre] || "";

		const ventana = window.open("", "_blank");
		if (!ventana) {
			mostrarNotificacion(
				"El navegador bloqueó la ventana de impresión. Permite ventanas emergentes para este sitio.",
				"error",
			);
			return;
		}

		ventana.document.write(
			construirDocumentoReporteVentas({
				fechaInicial: desde,
				fechaFinal: hasta,
				usuario: empleadoData?.nombre || getPrimerNombre(),
				columnas: COLUMNAS_TABLA_VENTAS,
				filas: filasVentas(ventasEnOrden),
				metricas,
				filtros: {
					Sucursal: nombreDe(sucursales, sucursalReporte, "id_sucursal", "nombre"),
					Cliente: nombreDe(clientes, empresaSeleccionada, "id_cliente", "nombre"),
					Doctor: nombreDoctorVenta({ id_doctor: doctorSeleccionado }) === "-" ? "" : nombreDoctorVenta({ id_doctor: doctorSeleccionado }),
					Empresa: empresaFacturaSeleccionada,
					Serie: serieSeleccionada,
					Area: areaSeleccionada,
					"Forma de pago": formaPagoSeleccionada,
					Estudio: buscarEstudio,
				},
			}),
		);
		ventana.document.close();
		ventana.focus();
		ventana.print();
	};

	// Se exporta lo mismo que se está viendo. Antes se buscaba el grupo del
	// selector dentro del reparto por área y, si ese grupo venía vacío, la
	// descarga se cancelaba sin decir nada: el botón parecía descompuesto.
	const descargarExcel = () => {
		const filas = filasVentas(ventasEnOrden);
		if (filas.length === 0) {
			mostrarNotificacion("No hay ventas que exportar con los filtros seleccionados", "advertencia");
			return;
		}
		try {
			exportarExcel(colsVentas, filas, nombreArchivoSalida);
			mostrarNotificacion(`Se exportaron ${filas.length} renglones a Excel`);
		} catch (error) {
			console.error("Error al exportar a Excel:", error);
			mostrarNotificacion(error.message || "No se pudo generar el archivo de Excel", "error");
		}
	};

	const descargarPDF = () => {
		const filas = filasVentas(ventasEnOrden);
		if (filas.length === 0) {
			mostrarNotificacion("No hay ventas que exportar con los filtros seleccionados", "advertencia");
			return;
		}
		try {
			exportarPDF(
				`Reporte de Ventas ${desde} – ${hasta} — ${empresaFacturaSeleccionada || "CDC y CDI"}`,
				colsVentas,
				filas,
				nombreArchivoSalida,
			);
			mostrarNotificacion(`Se exportaron ${filas.length} renglones a PDF`);
		} catch (error) {
			console.error("Error al exportar a PDF:", error);
			mostrarNotificacion(error.message || "No se pudo generar el archivo PDF", "error");
		}
	};

	// Las canceladas tienen su propio apartado: no cuentan en la tabla ni en
	// los totales de ventas, pero hay que poder ver cuáles fueron y por qué.
	const renderCanceladas = () => {
		if (canceladasFiltradas.length === 0) {
			return <div className="rv-empty-state">No hay órdenes canceladas para los filtros seleccionados.</div>;
		}
		const canceladasEnOrden = [...canceladasFiltradas].sort(
			(a, b) => new Date(a.fecha_venta || 0) - new Date(b.fecha_venta || 0),
		);
		const fecha = (valor) => (valor ? new Date(valor).toLocaleString("es-MX") : "—");
		return (
			<div className="rv-table-wrap">
				<table className="rv-table rv-table-canceladas">
					<thead>
						<tr>
							<th>Folio</th>
							<th>Paciente</th>
							<th>Fecha de la orden</th>
							<th>Total</th>
							<th>Registró</th>
							<th>Cancelada</th>
							<th>Motivo</th>
						</tr>
					</thead>
					<tbody>
						{canceladasEnOrden.map((venta) => (
							<tr key={venta.id_venta}>
								<td>{venta.folio}</td>
								<td>{venta.pacientes?.nombre || "—"}</td>
								<td>{fecha(venta.fecha_venta)}</td>
								<td>{formatoMonedaReporte(venta.total)}</td>
								<td>{venta.empleados?.nombre || "—"}</td>
								<td>{fecha(venta.cancelada_en)}</td>
								<td>{venta.motivo_cancelacion || "—"}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		);
	};

	const renderReporte = () => {
		if (cargando) return <div className="rv-empty-state">Cargando reporte...</div>;
		if (tipoReporte === "canceladas") return renderCanceladas();
		if (ventasDelArea.length === 0) {
			return <div className="rv-empty-state">No hay ventas para los filtros seleccionados.</div>;
		}

		if (tipoReporte === "estudio") {
			return (
				<div className="rv-table-wrap">
					<table className="rv-table">
						<thead>
							<tr>
								<th>Estudio</th>
								<th>Órdenes</th>
								<th>Total</th>
							</tr>
						</thead>
						<tbody>
							{estudiosTop.map((estudio) => (
								<tr key={estudio.name}>
									<td>{estudio.name}</td>
									<td>{estudio.count}</td>
									<td>{formatoMonedaReporte(estudio.total)}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			);
		}

		if (tipoReporte === "sumatoria") {
			return (
				<div className="rv-table-wrap">
					<table className="rv-table">
						<thead>
							<tr>
								<th>Concepto</th>
								<th>Órdenes</th>
								<th>Total</th>
							</tr>
						</thead>
						<tbody>
							{ventasPorVendedor.map((vendedor) => (
								<tr key={vendedor.name}>
									<td>{vendedor.name}</td>
									<td>{vendedor.orders}</td>
									<td>{formatoMonedaReporte(vendedor.amount)}</td>
								</tr>
							))}
							<tr>
								<td>Todos los vendedores</td>
								<td>{metricas.ordenes}</td>
								<td>{formatoMonedaReporte(metricas.totalVentas)}</td>
							</tr>
						</tbody>
					</table>
				</div>
			);
		}

		return (
			<div className="rv-table-wrap">
				<table className="rv-table">
					<thead>
						<tr>
							{COLUMNAS_TABLA_VENTAS.map((columna) => (
								<th key={columna}>{columna}</th>
							))}
						</tr>
					</thead>
					<tbody>
						{ventasEnOrden.map((venta) => {
							// El folio se pinta como botón para abrir el detalle; el resto del
							// renglón sale de la misma definición que se copia y se exporta.
							const [, ...celdas] = filaTablaVenta(venta, { nombreDoctor: nombreDoctorVenta });
							return (
								<tr key={venta.id_venta}>
									<td>
										{/* El folio va en un span y no en un button porque el
										    navegador no inicia una selección de texto cuando el
										    arrastre empieza sobre un botón, y el folio es la
										    primera columna: justo por donde se empieza a
										    seleccionar la tabla para copiarla. */}
										<span
											role="button"
											tabIndex={0}
											className="rv-folio-link"
											onClick={() => setVentaDetalle(venta)}
											onKeyDown={(evento) => {
												if (evento.key === "Enter" || evento.key === " ") {
													evento.preventDefault();
													setVentaDetalle(venta);
												}
											}}
											title="Ver detalle del folio">
											{venta.folio}
										</span>
									</td>
									{celdas.map((celda, indice) => (
										<td key={COLUMNAS_TABLA_VENTAS[indice + 1]}>{celda}</td>
									))}
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		);
	};

	const saldoVentaDetalle = ventaDetalle
		? calcularSaldoVentaReporte(ventaDetalle)
		: 0;

	// Al abrir un folio el cobro arranca con el adeudo completo, que es lo que
	// se cobra la mayoría de las veces.
	useEffect(() => {
		if (!ventaDetalle) return;
		const saldo = calcularSaldoVentaReporte(ventaDetalle);
		setMontoAbono(saldo > 0 ? String(saldo) : "");
		setFormaPagoAbono(ventaDetalle.forma_pago || "efectivo");
		setUltimos4Abono("");
		setCodigoAprobacionAbono("");
	}, [ventaDetalle]);

	// Seleccionar la tabla con el mouse deja fuera el folio, que es un botón, y
	// arrastra los saltos de renglón: se copia con tabuladores para que al pegar
	// en Excel cada dato caiga en su celda.
	const copiarTabla = async () => {
		const texto = tablaVentasComoTexto(ventasEnOrden, { nombreDoctor: nombreDoctorVenta });
		const copiado = await copiarTextoAlPortapapeles(texto);
		mostrarNotificacion(
			copiado
				? `Se copiaron ${ventasDelArea.length} renglones al portapapeles`
				: "No se pudo copiar la tabla",
			copiado ? "exito" : "error",
		);
	};

	const cobrarAdeudo = async () => {
		if (!ventaDetalle) return;
		setCobrandoAdeudo(true);
		try {
			const { pagoRecibido, adeudo } = await registrarAbonoVenta(supabase, {
				venta: ventaDetalle,
				monto: montoAbono,
				formaPago: formaPagoAbono,
				ultimos4: ultimos4Abono,
				codigoAprobacion: codigoAprobacionAbono,
				motivo: "Cobro de adeudo desde el reporte de ventas",
				empleado: empleadoData,
				user,
			});
			mostrarNotificacion(
				adeudo > 0
					? `Abono registrado. Adeudo restante ${formatoMonedaReporte(adeudo)}`
					: "Adeudo liquidado correctamente",
			);
			// El folio abierto refleja el cobro sin esperar a que vuelva la consulta.
			setVentaDetalle((actual) =>
				actual ? { ...actual, pago_recibido: pagoRecibido, forma_pago: formaPagoAbono } : actual,
			);
			await refrescarVentas();
		} catch (error) {
			console.error("Error al cobrar el adeudo:", error);
			mostrarNotificacion(error.message || "No se pudo registrar el cobro", "advertencia");
		} finally {
			setCobrandoAdeudo(false);
		}
	};

	// Cancelar desde el reporte hace lo mismo que el botón de cancelar de editar
	// solicitud: mismo motivo, misma devolución a caja y misma auditoría.
	const cancelarOrdenDetalle = async ({ motivo, categoria, detalle } = {}) => {
		if (!ventaDetalle) return;
		try {
			await cancelarVenta(supabase, {
				venta: ventaDetalle,
				folio: ventaDetalle.folio,
				motivo,
				categoria,
				detalle,
				formaPago: formaPagoAbono,
				empleado: empleadoData,
				user,
			});
			invalidarConsultasDeVentas(queryClient);
			mostrarNotificacion("Orden cancelada correctamente");
			setModalCancelacionAbierto(false);
			setVentaDetalle(null);
			await refrescarVentas();
		} catch (error) {
			console.error("Error al cancelar la orden:", error);
			mostrarNotificacion(error.message || "No se pudo cancelar la orden", "error");
			throw error;
		}
	};

	return (
		<PageLayout
			empleadoData={empleadoData}
			formatRol={formatRol}
			getPrimerNombre={getPrimerNombre}>
			<div className="rv-wrapper">
				<div className="rv-header">
					<h1 className="rv-title">Reporte de Ventas</h1>
					<div className="rv-header-actions">
						{/* La empresa que factura recorta todo el reporte: métricas,
						    tabla, canceladas, copiado y descargas. */}
						<select
							value={empresaFacturaSeleccionada}
							onChange={(e) => setEmpresaFacturaSeleccionada(e.target.value)}
							className="rv-btn-sm"
							title="Filtrar todo el reporte por empresa"
							aria-label="Empresa">
							<option value="">CDC y CDI</option>
							<option value="CDC">CDC</option>
							<option value="CDI">CDI</option>
						</select>
						<button className="rv-btn-sm" onClick={copiarTabla}>
							Copiar tabla
						</button>
						<button className="rv-btn-sm" onClick={descargarExcel}>
							Excel
						</button>
						<button className="rv-btn-sm" onClick={descargarPDF}>
							PDF
						</button>
						<button className="rv-btn-sm accent" onClick={imprimirReporte}>
							Imprimir
						</button>
					</div>
				</div>

				<div className="rv-body">
					{errorReporte && <div className="rv-error">{errorReporte}</div>}

					<div className="rv-metrics">
						<div className="rv-summary-card">
							<div className="rv-summary-title">Resumen de ventas</div>
							<div className="rv-summary-row">
								<span>Ventas del período</span>
								<strong className="rv-metric-value">
									{formatoMonedaReporte(metricas.totalVentas)}
								</strong>
							</div>
							<div className="rv-summary-row">
								<span>Órdenes</span>
								<strong className="rv-metric-value">{metricas.ordenes}</strong>
							</div>
							<div className="rv-summary-row">
								<span>Ticket promedio</span>
								<strong className="rv-metric-value">
									{formatoMonedaReporte(metricas.ticketPromedio)}
								</strong>
							</div>
							<div className="rv-summary-row total">
								<span>Ventas filtradas</span>
								<strong>{ventasDelArea.length} de {ventas.length} cargadas</strong>
							</div>
						</div>

						<div className="rv-summary-card">
							<div className="rv-summary-title">Por cobrar</div>
							<div className="rv-summary-row">
								<span>Adeudos pendientes</span>
								<strong className="rv-metric-value alerta">
									{formatoMonedaReporte(metricas.adeudosPendientes)}
								</strong>
							</div>
							<div className="rv-summary-row">
								<span>Ventas con saldo</span>
								<strong>{metricas.pacientesConSaldo}</strong>
							</div>
							<div className="rv-summary-row total">
								<span>Cobrado del período</span>
								<strong>
									{formatoMonedaReporte(
										metricas.totalVentas - metricas.adeudosPendientes,
									)}
								</strong>
							</div>
						</div>
					</div>

					{/* El corte del período, con los mismos renglones que el corte de
					    caja: cuánto entró por cada vía, cuánto falta por cobrar y
					    cuántos movimientos hubo. Sigue todos los filtros de abajo. */}
					<div className="rv-metrics rv-corte">
						<div className="rv-summary-card">
							<div className="rv-summary-title">Resumen de pago</div>

							<div className="rv-corte-grupo">Efectivo</div>
							<div className="rv-summary-row">
								<span>Efectivo</span>
								<strong className="rv-metric-value">
									{formatoMonedaReporte(corte.efectivo)}
								</strong>
							</div>
							<div className="rv-summary-row total">
								<span>Efectivo neto a entregar</span>
								<strong>{formatoMonedaReporte(corte.efectivoNeto)}</strong>
							</div>

							<div className="rv-corte-grupo">Bancos</div>
							<div className="rv-summary-row">
								<span>Tarjeta de débito</span>
								<strong className="rv-metric-value">
									{formatoMonedaReporte(corte.tarjetaDebito)}
								</strong>
							</div>
							<div className="rv-summary-row">
								<span>Tarjeta de crédito</span>
								<strong className="rv-metric-value">
									{formatoMonedaReporte(corte.tarjetaCredito)}
								</strong>
							</div>
							{/* Los dos renglones de abajo sólo aparecen cuando hay algo que
							    mostrar: en la mayoría de los días no se usan y en cero sólo
							    alargan el corte. */}
							{corte.transferencias > 0 && (
								<div className="rv-summary-row">
									<span>Transferencias</span>
									<strong className="rv-metric-value">
										{formatoMonedaReporte(corte.transferencias)}
									</strong>
								</div>
							)}
							{corte.otrasFormas > 0 && (
								<div className="rv-summary-row">
									<span>Otras formas</span>
									<strong className="rv-metric-value">
										{formatoMonedaReporte(corte.otrasFormas)}
									</strong>
								</div>
							)}
							<div className="rv-summary-row total">
								<span>Total bancos</span>
								<strong>{formatoMonedaReporte(corte.totalBancos)}</strong>
							</div>

							<div className="rv-corte-grupo">Por cobrar</div>
							<div className="rv-summary-row">
								<span>Crédito</span>
								<strong className="rv-metric-value alerta">
									{formatoMonedaReporte(corte.credito)}
								</strong>
							</div>
							<div className="rv-summary-row total">
								<span>Total por cobrar</span>
								<strong>{formatoMonedaReporte(corte.totalPorCobrar)}</strong>
							</div>

							<div className="rv-summary-row total rv-corte-gran-total">
								<span>Gran total del corte</span>
								<strong>{formatoMonedaReporte(corte.granTotal)}</strong>
							</div>
						</div>

						<div className="rv-summary-card">
							<div className="rv-summary-title">Resumen de movimientos</div>
							<div className="rv-summary-row">
								<span>Órdenes</span>
								<strong className="rv-metric-value">{corte.movimientos.ordenes}</strong>
							</div>
							<div className="rv-summary-row">
								<span>Órdenes canceladas</span>
								<strong className="rv-metric-value">
									{corte.movimientos.ordenesCanceladas}
								</strong>
							</div>
							<div className="rv-summary-row">
								<span>Pagos cancelados</span>
								<strong className="rv-metric-value">
									{corte.movimientos.pagosCancelados}
								</strong>
							</div>
							<div className="rv-summary-row">
								<span>Cupones</span>
								<strong className="rv-metric-value">{corte.movimientos.cupones}</strong>
							</div>
							<div className="rv-summary-row">
								<span>Cortesías</span>
								<strong className="rv-metric-value">{corte.movimientos.cortesias}</strong>
							</div>
							{/* Que no se lea como un dato medido: el sistema no maneja
							    cupones ni cortesías, y el renglón está para que el corte se
							    lea igual que el de caja. */}
							<p className="rv-corte-nota">
								Cupones y cortesías no se manejan en el sistema: siempre van en
								cero.
							</p>
						</div>
					</div>

					<div className="rv-filters">
						<div className="rv-filter-title">Filtros de reporte</div>
						{/* Con vendedor y sucursal fijos esos dos filtros quedan apagados:
						    se dice por qué, para que no se lea como que la pantalla falla. */}
						{alcanceFijo && (
							<p className="rv-filter-aviso">
								Este reporte muestra sólo tus ventas en tu sucursal.
							</p>
						)}
						<div className="rv-filter-row">
							<div className="rv-filter-group">
								<label htmlFor="rv-fecha-inicial">Fecha inicial</label>
								<div className="rv-input-mock" onClick={abrirCalendarioFecha}>
									<img src={calendarioIcono} alt="" className="rv-cal-icon" />
									<input
										id="rv-fecha-inicial"
										type="date"
										value={desde}
										onChange={(e) => setFechaInicial(e.target.value)}
										className="rv-date-input"
									/>
								</div>
							</div>
							<div className="rv-filter-group">
								<label htmlFor="rv-fecha-final">Fecha final</label>
								<div className="rv-input-mock" onClick={abrirCalendarioFecha}>
									<img src={calendarioIcono} alt="" className="rv-cal-icon" />
									<input
										id="rv-fecha-final"
										type="date"
										value={hasta}
										onChange={(e) => setFechaFinal(e.target.value)}
										className="rv-date-input"
									/>
								</div>
							</div>
							<div className="rv-divider-v"></div>
							<div className="rv-filter-group">
								<label htmlFor="rv-sucursal">Sucursal</label>
								<select
									id="rv-sucursal"
									value={sucursalReporte}
									onChange={(e) => setSucursalSeleccionada(e.target.value)}
									className="rv-select"
									disabled={alcanceFijo}>
									{alcanceFijo ? (
										<option value={sucursalReporte}>
											{sucursales.find((sucursal) => String(sucursal.id_sucursal) === String(sucursalReporte))?.nombre || "Mi sucursal"}
										</option>
									) : (
										<>
											<option value="">Todas</option>
											{sucursales.map((sucursal) => (
												<option key={sucursal.id_sucursal} value={sucursal.id_sucursal}>
													{sucursal.nombre}
												</option>
											))}
											{ventasSinSucursal > 0 && (
												<option value={SIN_SUCURSAL_REPORTE}>
													Sin sucursal ({ventasSinSucursal})
												</option>
											)}
										</>
									)}
								</select>
							</div>
							<div className="rv-filter-group">
								<label htmlFor="rv-vendedor">Vendedor</label>
								<select
									id="rv-vendedor"
									value={vendedorReporte}
									onChange={(e) => setVendedorSeleccionado(e.target.value)}
									className="rv-select"
									disabled={alcanceFijo}>
									{alcanceFijo ? (
										<option value={vendedorReporte}>
											{empleadoData?.nombre || "Mis ventas"}
										</option>
									) : (
										<>
											<option value="">Todos</option>
											{vendedores.map((vendedor) => (
												<option key={vendedor.id_empleado} value={vendedor.id_empleado}>
													{vendedor.nombre}
												</option>
											))}
										</>
									)}
								</select>
							</div>
							<div className="rv-filter-group">
								<label htmlFor="rv-forma-pago">Forma de pago</label>
								<select
									id="rv-forma-pago"
									value={formaPagoSeleccionada}
									onChange={(e) => setFormaPagoSeleccionada(e.target.value)}
									className="rv-select">
									<option value="">Todas</option>
									{/* Las mismas formas con que se cobra la orden: "tarjeta"
									    no coincidía con ninguna y faltaba crédito. */}
									{FORMAS_PAGO.map((forma) => (
										<option key={forma.valor} value={forma.valor}>
											{forma.etiqueta}
										</option>
									))}
									<option value={FORMA_PAGO_MIXTO}>Mixto</option>
								</select>
							</div>
							<div className="rv-filter-group">
								<label htmlFor="rv-area">Área</label>
								<select
									id="rv-area"
									value={areaSeleccionada}
									onChange={(e) => setAreaSeleccionada(e.target.value)}
									className="rv-select">
									<option value="">Todas</option>
									{areas.map((area) => (
										<option key={area.id_area} value={area.nombre}>
											{area.nombre}
										</option>
									))}
								</select>
							</div>
							<div className="rv-filter-group">
								<label htmlFor="rv-cliente">Cliente</label>
								<select
									id="rv-cliente"
									value={empresaSeleccionada}
									onChange={(e) => setEmpresaSeleccionada(e.target.value)}
									className="rv-select">
									<option value="">Todos</option>
									{clientes.map((cliente) => (
										<option key={cliente.id_cliente} value={cliente.id_cliente}>
											{cliente.nombre}
										</option>
									))}
								</select>
							</div>
							<div className="rv-filter-group">
								<label htmlFor="rv-doctor">Doctor</label>
								<select
									id="rv-doctor"
									value={doctorSeleccionado}
									onChange={(e) => setDoctorSeleccionado(e.target.value)}
									className="rv-select">
									<option value="">Todos</option>
									{doctores.map((doctor) => {
										const idDoctor = doctor.id_doctor || doctor.id_empleado;
										return (
											<option key={idDoctor} value={idDoctor}>
												{doctor.nombre}
											</option>
										);
									})}
								</select>
							</div>
							<div className="rv-filter-group">
								<label htmlFor="rv-serie">Serie</label>
								<select
									id="rv-serie"
									value={serieSeleccionada}
									onChange={(e) => setSerieSeleccionada(e.target.value)}
									className="rv-select">
									<option value="">Todas</option>
									{SERIES_FOLIO.map((serie) => (
										<option key={serie.id} value={serie.id}>
											{serie.nombre}
										</option>
									))}
								</select>
							</div>
							<div className="rv-filter-group">
								<label htmlFor="rv-estudio">Estudio</label>
								<input
									id="rv-estudio"
									type="text"
									placeholder="Buscar..."
									value={buscarEstudio}
									onChange={(e) => setBuscarEstudio(e.target.value)}
									className="rv-text-input"
								/>
							</div>
							<button className="rv-generar-btn" onClick={refrescarVentas}>
								Generar
							</button>
						</div>

						<div className="rv-report-btns">
							<button
								className={`rv-report-btn ${tipoReporte === "general" ? "active" : ""}`}
								onClick={() => setTipoReporte("general")}>
								<span className="rv-report-icon">≡</span>
								Reporte General
							</button>
							<button
								className={`rv-report-btn ${tipoReporte === "estudio" ? "active" : ""}`}
								onClick={() => setTipoReporte("estudio")}>
								<span className="rv-report-icon">▦</span>
								Por Estudio
							</button>
							<button
								className={`rv-report-btn ${tipoReporte === "sumatoria" ? "active" : ""}`}
								onClick={() => setTipoReporte("sumatoria")}>
								<span className="rv-report-icon">∑</span>
								Sumatoria
							</button>
							<button
								className={`rv-report-btn ${tipoReporte === "canceladas" ? "active" : ""}`}
								onClick={() => setTipoReporte("canceladas")}>
								<span className="rv-report-icon">✕</span>
								Canceladas ({canceladasFiltradas.length})
							</button>
						</div>
					</div>

					<div className="rv-main-grid">
						<div className="rv-chart-card">
							<div className="rv-chart-header">
								<button
									type="button"
									className="rv-collapse-btn"
									aria-expanded={seccionesAbiertas.grafica}
									onClick={() => alternarSeccion("grafica")}>
									<img src={metricasIcono} alt="" className="rv-metrics-icon" />
									Ventas por día
									<span className="rv-chevron" aria-hidden="true">
										{seccionesAbiertas.grafica ? "▴" : "▾"}
									</span>
								</button>
								<div className="rv-period-tabs">
									{["sem", "mes", "ano"].map((p) => (
										<button
											key={p}
											className={`rv-tab ${periodoGrafica === p ? "active" : ""}`}
											onClick={() => setPeriodo(p)}>
											{p === "sem" ? "Sem" : p === "mes" ? "Mes" : "Año"}
										</button>
									))}
								</div>
							</div>
							{seccionesAbiertas.grafica && (
							<div className="rv-chart-body">
								<div className="rv-y-axis">
									<span>{formatoMonedaReporte(maxVal)}</span>
									<span>{formatoMonedaReporte(maxVal / 2)}</span>
									<span>$0</span>
								</div>
								<div className="rv-bars-area">
									{ventasPorDia.map((item) => (
										<div key={item.label} className="rv-bar-wrap">
											<div
												className="rv-bar highlight"
												style={{ height: `${Math.max((item.total / maxVal) * 100, 4)}%` }}
												title={formatoMonedaReporte(item.total)}
											/>
											<span className="rv-bar-label">{item.label}</span>
										</div>
									))}
									{ventasPorDia.length === 0 && (
										<div className="rv-empty-chart">Sin ventas para graficar</div>
									)}
								</div>
							</div>
							)}
							{renderReporte()}
						</div>

						<div className="rv-side-col">
							<button
								type="button"
								className="rv-collapse-btn rv-collapse-lateral"
								aria-expanded={seccionesAbiertas.rankings}
								onClick={() => alternarSeccion("rankings")}>
								Estudios y vendedores
								<span className="rv-chevron" aria-hidden="true">
									{seccionesAbiertas.rankings ? "▴" : "▾"}
								</span>
							</button>
							{seccionesAbiertas.rankings && (
							<>
							<div className="rv-side-card">
								<div className="rv-side-title">Estudios más vendidos</div>
								{estudiosTop.map((p) => (
									<div key={p.name} className="rv-product-row">
										<span className="rv-prod-dot" style={{ background: p.color }}></span>
										<span className="rv-prod-name">{p.name}</span>
										<div className="rv-prod-bar-wrap">
											<div
												className="rv-prod-bar-fill"
												style={{ width: `${p.pct}%`, background: p.color }}></div>
										</div>
										<span className="rv-prod-pct">{p.count}</span>
									</div>
								))}
								{estudiosTop.length === 0 && (
									<div className="rv-empty-state small">Sin estudios</div>
								)}
							</div>
							<div className="rv-side-card">
								<div className="rv-side-title">Ventas por vendedor</div>
								{ventasPorVendedor.map((v) => (
									<div key={v.name} className="rv-vendedor-row">
										<div>
											<div className="rv-vendedor-name">{v.name}</div>
											<div className="rv-vendedor-badge">{v.orders} órdenes</div>
										</div>
										<div className="rv-vendedor-amount">
											{formatoMonedaReporte(v.amount)}
										</div>
									</div>
								))}
								{ventasPorVendedor.length === 0 && (
									<div className="rv-empty-state small">Sin vendedores</div>
								)}
							</div>
							</>
							)}
						</div>
					</div>
				</div>
			</div>

			{ventaDetalle && (
				<div className="rv-modal-overlay" onClick={() => setVentaDetalle(null)}>
					<div className="rv-modal" onClick={(evento) => evento.stopPropagation()}>
						<div className="rv-modal-header">
							<div>
								<h2>Detalle del folio</h2>
								<p>
									{new Date(ventaDetalle.fecha_venta).toLocaleString("es-MX")} ·{" "}
									{ventaDetalle.empleados?.nombre || "Sin vendedor"}
								</p>
							</div>
							<button
								className="rv-modal-close"
								onClick={() => setVentaDetalle(null)}
								aria-label="Cerrar">
								×
							</button>
						</div>

						<div className="rv-modal-summary">
							<div>
								<span>Folio</span>
								<strong>{ventaDetalle.folio || "-"}</strong>
							</div>
							<div>
								<span>Paciente</span>
								<strong>{ventaDetalle.pacientes?.nombre || "Sin paciente"}</strong>
							</div>
							<div>
								<span>Total</span>
								<strong>{formatoMonedaReporte(ventaDetalle.total)}</strong>
							</div>
						</div>

						<div className="rv-modal-cuerpo">
						<div className="rv-modal-grid">
							<div><span>Celular</span><strong>{ventaDetalle.pacientes?.telefono || "-"}</strong></div>
							<div><span>Correo</span><strong>{ventaDetalle.pacientes?.email || "-"}</strong></div>
							<div><span>Edad</span><strong>{ventaDetalle.pacientes?.edad ? `${ventaDetalle.pacientes.edad} años` : "-"}</strong></div>
							<div><span>Sexo</span><strong>{ventaDetalle.pacientes?.sexo || "-"}</strong></div>
							<div><span>Empresa</span><strong>{nombreEmpresaVenta(ventaDetalle)}</strong></div>
							<div><span>Cliente</span><strong>{ventaDetalle.clientes?.nombre || "Particular"}</strong></div>
							<div><span>Doctor</span><strong>{nombreDoctorVenta(ventaDetalle)}</strong></div>
							<div><span>Sucursal</span><strong>{ventaDetalle.sucursal || ventaDetalle.citas?.sucursales?.nombre || "Sin sucursal"}</strong></div>
							<div><span>Vendedor</span><strong>{ventaDetalle.empleados?.nombre || "-"}</strong></div>
							<div><span>Forma de pago</span><strong>{ventaDetalle.forma_pago || "-"}</strong></div>
							<div><span>Subtotal</span><strong>{formatoMonedaReporte(ventaDetalle.subtotal)}</strong></div>
							<div><span>Descuento</span><strong>{formatoMonedaReporte(ventaDetalle.descuento)}</strong></div>
							<div><span>Pagado</span><strong>{formatoMonedaReporte(ventaDetalle.pago_recibido)}</strong></div>
							<div><span>Cambio</span><strong>{formatoMonedaReporte(ventaDetalle.cambio)}</strong></div>
							<div><span>Adeudo</span><strong>{formatoMonedaReporte(calcularSaldoVentaReporte(ventaDetalle))}</strong></div>
						</div>

						{saldoVentaDetalle > 0 ? (
							<div className="rv-modal-cobro">
								<h3>Cobrar adeudo</h3>
								<p className="rv-cobro-saldo">
									Adeudo actual: <strong>{formatoMonedaReporte(saldoVentaDetalle)}</strong>
								</p>
								<div className="rv-cobro-campos">
									<label>
										<span>Monto</span>
										<input
											type="number"
											min="0"
											step="0.01"
											value={montoAbono}
											onChange={(evento) => setMontoAbono(evento.target.value)}
											disabled={cobrandoAdeudo}
										/>
									</label>
									<label>
										<span>Forma de pago</span>
										<select
											value={formaPagoAbono}
											onChange={(evento) => setFormaPagoAbono(evento.target.value)}
											disabled={cobrandoAdeudo}>
											<option value="efectivo">Efectivo</option>
											<option value="tarjeta_debito">Tarjeta Débito</option>
											<option value="tarjeta_credito">Tarjeta Crédito</option>
											<option value="transferencia">Transferencia</option>
										</select>
									</label>
									{esPagoConTarjeta(formaPagoAbono) && (
										<>
											<label>
												<span>Últimos 4</span>
												<input
													type="text"
													inputMode="numeric"
													maxLength={4}
													value={ultimos4Abono}
													onChange={(evento) =>
														setUltimos4Abono(normalizarUltimos4(evento.target.value))
													}
													disabled={cobrandoAdeudo}
													placeholder="1234"
												/>
											</label>
											<label>
												<span>Cód. aprobación</span>
												<input
													type="text"
													maxLength={12}
													value={codigoAprobacionAbono}
													onChange={(evento) =>
														setCodigoAprobacionAbono(
															normalizarCodigoAprobacion(evento.target.value),
														)
													}
													disabled={cobrandoAdeudo}
													placeholder="A1B2C3"
												/>
											</label>
										</>
									)}
								</div>
								<div className="rv-cobro-acciones">
									<button
										type="button"
										className="rv-btn-cobrar"
										onClick={cobrarAdeudo}
										disabled={cobrandoAdeudo}>
										{cobrandoAdeudo ? "Registrando..." : "Registrar cobro"}
									</button>
								</div>
							</div>
						) : (
							<div className="rv-modal-cobro rv-modal-cobro-liquidado">
								Este folio no tiene adeudo pendiente.
							</div>
						)}

						{ventaDetalle.observaciones && (
							<div className="rv-modal-observaciones">
								<span>Observaciones</span>
								<p>{ventaDetalle.observaciones}</p>
							</div>
						)}

						<div className="rv-modal-estudios">
							<h3>Estudios</h3>
							{(ventaDetalle.estudios_venta || []).length === 0 ? (
								<p>Este folio no tiene estudios registrados.</p>
							) : (
								<table>
									<thead>
										<tr>
											<th>Clave</th>
											<th>Estudio</th>
											<th>Área</th>
											<th>Precio</th>
										</tr>
									</thead>
									<tbody>
										{(ventaDetalle.estudios_venta || []).map((estudio) => (
											<tr key={estudio.id_estudio_venta || estudio.clave_estudio}>
												<td>{estudio.clave_estudio || "-"}</td>
												<td>{estudio.descripcion_estudio || "-"}</td>
												<td>{estudio.area || "-"}</td>
												<td>{formatoMonedaReporte(estudio.precio)}</td>
											</tr>
										))}
									</tbody>
								</table>
							)}
						</div>

						{ventaDetalle.estado !== "cancelado" && (
							<div className="rv-modal-acciones">
								<button
									type="button"
									className="rv-btn-cancelar-orden"
									onClick={() => setModalCancelacionAbierto(true)}>
									Cancelar orden
								</button>
							</div>
						)}
						</div>
					</div>
				</div>
			)}

			<ModalMotivoCancelacion
				isOpen={modalCancelacionAbierto}
				onClose={() => setModalCancelacionAbierto(false)}
				onConfirmar={cancelarOrdenDetalle}
				folio={ventaDetalle?.folio || ""}
				paciente={ventaDetalle?.pacientes?.nombre || ""}
			/>

			<ModalNotificacion
				isOpen={notificacion.isOpen}
				onClose={() => setNotificacion((actual) => ({ ...actual, isOpen: false }))}
				mensaje={notificacion.mensaje}
				tipo={notificacion.tipo}
			/>
		</PageLayout>
	);
};

export default ReporteVentas;
