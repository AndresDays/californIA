import { useEffect, useMemo, useRef, useState } from "react";
import empresaIcono from "../../../assets/empresaIcono.png";
import enviarEmailBtn from "../../../assets/enviarEmailBtn.png";
import enviarWppBtn from "../../../assets/enviarWppBtn.png";
import {
	compartirArchivo,
	crearArchivoPdf,
	descargarArchivo,
	puedeCompartirArchivo,
} from "../../../utils/compartir-archivo";
import {
	agregarEnlaceAlMensaje,
	subirTicketCotizacion,
} from "../../../utils/ticket-cotizacion-enlace";
import guardarBtn from "../../../assets/guardarBtn.png";
import pacienteIcono from "../../../assets/pacienteIcono.png";
import ModalNotificacion from "../../../components/ModalNotificacion";
import PageLayout from "../../../components/page-layout.jsx";
import { useEmpleadoActual } from "../../../hooks/use-empleado-actual";
import { supabase } from "../../../lib/supabase-client";
import { useBusquedaPersistente } from "../../../hooks/use-busqueda-persistente";
import {
	limpiarBorradorPersistente,
	useCampoPersistente,
} from "../../../hooks/use-campo-persistente";
import { useNavegacionLista } from "../../../hooks/use-navegacion-lista";
import ModalDetalleEstudio from "../componentes/modal-detalle-estudio";
import { crearNombreArchivoCotizacion, generarPDFCotizacion } from "../../../utils/generar-pdf-cotizacion";
import { redondearPrecioFinal, sumarPreciosFinales } from "../../../utils/precio-final";
import {
	CANTIDAD_MAXIMA_ESTUDIO,
	aplicarDescuentoPorcentaje,
	normalizarCantidadEstudio,
} from "../../../utils/nuevo-paciente-totales";
import { consultarClientesSeleccionables } from "../../../utils/clientes-seleccionables";
import {
	construirEstudioCatalogoUnificado,
	filtrarEstudiosCatalogo,
} from "../../../utils/cita-nuevo-paciente";
import { cargarReglasConvenio } from "../../../utils/convenios-facturacion";
import {
	filtrarTiposConEstudiosConPrecio,
	resolverTiposEstudioConvenio,
} from "../../../utils/tipos-estudio-convenio";
import {
	clienteParaPrecios,
	descuentoDeCliente,
	esClienteDeDescuento,
} from "../../../utils/descuento-cliente";
import {
	cargarPreciosCliente,
	resolverClavesConPrecioCliente,
} from "../../../utils/precios-cliente";
import {
	ORIGEN_PRECIO,
	PRECIO_POR_DEFECTO,
	resolverPrecioEstudioClienteConOrigen,
} from "../../../utils/precio-estudio-cliente";
import "./cotizacion.css";

// El borrador de la cotización vive bajo este prefijo: así se limpia completo
// al guardar, igual que en nuevo paciente.
const BORRADOR = "cotizacion:";

const Cotizacion = () => {
	const { empleadoData, formatRol, getPrimerNombre } = useEmpleadoActual();

	const [nombrePaciente, setNombrePaciente] = useCampoPersistente(`${BORRADOR}nombrePaciente`, "");
	const [clienteSeleccionado, setClienteSeleccionado] = useCampoPersistente(`${BORRADOR}cliente`, "");
	const [empresaSeleccionada, setEmpresaSeleccionada] = useCampoPersistente(`${BORRADOR}empresa`, "");
	const [condicionesPaciente, setCondicionesPaciente] = useCampoPersistente(`${BORRADOR}condiciones`, "");
	const [buscarCotizacion, setBuscarCotizacion] = useBusquedaPersistente("cotizacion:folio");
	const [cotizaciones, setCotizaciones] = useState([]);
	const [clientes, setClientes] = useState([]);
	const [preciosCliente, setPreciosCliente] = useState(null);
	const [reglasConvenio, setReglasConvenio] = useState([]);
	const [empresas, setEmpresas] = useState([]);
	const [tipoEstudioSeleccionado, setTipoEstudioSeleccionado] = useCampoPersistente(`${BORRADOR}tipoEstudio`, "");
	const [tiposEstudio, setTiposEstudio] = useState([]);
	const [buscarEstudio, setBuscarEstudio] = useBusquedaPersistente("cotizacion:estudio");
	const [estudiosDisponibles, setEstudiosDisponibles] = useState([]);
	const [estudiosGuardados, setEstudiosSeleccionados] = useCampoPersistente(`${BORRADOR}estudios`, []);
	const [descuentoPorcentaje, setDescuentoPorcentaje] = useCampoPersistente(`${BORRADOR}descuentoPorcentaje`, 0);
	// Un borrador de antes de que el renglón tuviera cantidad se lee como una
	// pieza por estudio, igual que en Nuevo paciente. Cada renglón se queda con
	// el cliente y el porcentaje con que se agregó; un borrador de antes de eso
	// toma el porcentaje que está puesto.
	const estudiosSeleccionados = useMemo(
		() =>
			(Array.isArray(estudiosGuardados) ? estudiosGuardados : []).map((estudio) => ({
				...estudio,
				cantidad: normalizarCantidadEstudio(estudio?.cantidad),
				descuentoPorcentaje:
					Number(estudio?.descuentoPorcentaje ?? descuentoPorcentaje) || 0,
			})),
		[estudiosGuardados, descuentoPorcentaje],
	);
	const [showBusquedaEstudios, setShowBusquedaEstudios] = useState(false);
	const [estudioDetalle, setEstudioDetalle] = useState(null);
	const [total, setTotal] = useState(0);
	const [descuento, setDescuento] = useCampoPersistente(`${BORRADOR}descuento`, 0);
	const [notificacion, setNotificacion] = useState({
		isOpen: false,
		mensaje: "",
		tipo: "exito",
	});
	// Al guardar, la captura se queda puesta por si falta agregar un estudio o
	// corregir algo. Esto es lo que quedó guardado, para no duplicar la
	// cotización si se vuelve a presionar guardar sin cambiar nada.
	const [cotizacionGuardada, setCotizacionGuardada] = useState(null);
	// El ticket armado, esperando el clic que lo manda.
	const [envioPendiente, setEnvioPendiente] = useState(null);
	// Si la vuelta anterior algún renglón traía porcentaje: es lo que permite
	// distinguir "ya no queda descuento de cliente" de "lo capturaron a mano en
	// pesos".
	const porcentajePrevioRef = useRef(Number(descuentoPorcentaje) > 0);
	const guardandoRef = useRef(false);
	const [guardandoCotizacion, setGuardandoCotizacion] = useState(false);

	useEffect(() => {
		cargarCotizaciones();
		cargarClientes();
		cargarEmpresas();
		cargarEstudiosDisponibles();
	}, []);
	// Cambiar de empresa vacia lo que colgaba de ella, y solo eso: este efecto
	// depende unicamente de la empresa. Antes escuchaba tambien a reglasConvenio
	// y a empresas, y ahi estaba el ciclo -al elegir cliente se cargan sus
	// reglas, reglasConvenio cambiaba y el efecto volvia a correr borrando el
	// cliente recien elegido, que se ponia y se quitaba solo-.
	// La primera pasada no es un cambio de empresa sino el montaje: dejarla
	// correr borraría el cliente y el tipo que se acaban de recuperar del
	// borrador al volver de otra pestaña.
	const empresaPrevia = useRef(empresaSeleccionada);
	useEffect(() => {
		if (empresaPrevia.current === empresaSeleccionada) return;
		empresaPrevia.current = empresaSeleccionada;
		setTipoEstudioSeleccionado("");
		setClienteSeleccionado("");
		setBuscarEstudio("");
		setShowBusquedaEstudios(false);
	}, [empresaSeleccionada]);

	// Un cliente de porcentaje (10%, 20%, 30%) ve los tipos y estudios de todas
	// las empresas: es un particular con descuento, no un convenio.
	const clienteEsDeDescuento = esClienteDeDescuento(
		clientes.find((cli) => cli.id_cliente?.toString() === clienteSeleccionado?.toString())?.nombre,
	);
	// Los tipos si dependen del convenio y del catalogo de empresas, porque el
	// convenio puede facturar por una empresa estudios que estan en la otra.
	useEffect(() => {
		if (empresaSeleccionada) cargarTiposEstudio(empresaSeleccionada);
		else setTiposEstudio([]);
	}, [empresaSeleccionada, reglasConvenio, empresas, clienteEsDeDescuento]);
	// Clientes como 10%, 20% o 30% son un descuento de mostrador: al elegirlos
	// los estudios que se agreguen llevan su porcentaje, y al cambiar a otro
	// cliente los siguientes van sin él. Lo ya agregado no cambia.
	useEffect(() => {
		const nombreCliente = clientes.find(
			(cli) => cli.id_cliente?.toString() === clienteSeleccionado?.toString(),
		)?.nombre;
		if (!clienteSeleccionado || !nombreCliente) return;

		setDescuentoPorcentaje(descuentoDeCliente(nombreCliente) ?? 0);
	}, [clienteSeleccionado, clientes]);

	// Los convenios sólo tienen precio para parte del catálogo: la búsqueda se
	// acota a las claves con precio del cliente elegido.
	useEffect(() => {
		let cancelado = false;
		const nombreCliente = clientes.find(
			(cli) => cli.id_cliente?.toString() === clienteSeleccionado?.toString(),
		)?.nombre;

		if (!clienteSeleccionado || !nombreCliente) {
			setPreciosCliente(null);
			setReglasConvenio([]);
			return undefined;
		}

		cargarPreciosCliente(supabase, clienteParaPrecios(nombreCliente)).then((precios) => {
			if (!cancelado) setPreciosCliente(precios);
		});

		cargarReglasConvenio(supabase, clienteSeleccionado).then((reglas) => {
			if (!cancelado) setReglasConvenio(reglas);
		});

		return () => {
			cancelado = true;
		};
	}, [clienteSeleccionado, clientes]);
	useEffect(() => {
		calcularTotales();
	}, [estudiosSeleccionados, descuento]);

	const mostrarNotificacion = (mensaje, tipo = "exito") =>
		setNotificacion({ isOpen: true, mensaje, tipo });
	const cerrarNotificacion = () =>
		setNotificacion({ isOpen: false, mensaje: "", tipo: "exito" });

	const cargarClientes = async () => {
		try {
			// Cotizar es trabajo nuevo: los convenios dados de baja no van.
			const { data, error } = await consultarClientesSeleccionables();
			if (error) throw error;
			setClientes(data || []);
		} catch (error) {
			console.error("Error al cargar clientes:", error);
		}
	};

	const cargarEmpresas = async () => {
		try {
			const { data, error } = await supabase
				.from("empresas")
				.select("id_empresa, nombre")
				.order("nombre");
			if (error) throw error;
			setEmpresas(data || []);
		} catch (error) {
			console.error("Error al cargar empresas:", error);
		}
	};

	const cargarTiposEstudio = async (idEmpresa) => {
		try {
			// Los tipos de todas las empresas: el convenio puede facturar por la
			// elegida estudios que el catálogo tiene en la otra.
			const { data, error } = await supabase
				.from("empresa_tipos_estudio")
				.select("id_empresa, id_tipo_estudio, tipos_estudio (id_tipo_estudio, nombre)")
				.order("tipos_estudio(nombre)");
			if (error) throw error;
			setTiposEstudio(
				resolverTiposEstudioConvenio({
					filas: data || [],
					empresas,
					idEmpresaSeleccionada: idEmpresa,
					reglasConvenio,
					todasLasEmpresas: clienteEsDeDescuento,
				}),
			);
		} catch (error) {
			console.error("Error al cargar tipos de estudio:", error);
			setTiposEstudio([]);
		}
	};

	const cargarEstudiosDisponibles = async () => {
		try {
			const { data: estudiosLab, error } = await supabase
				.from("estudios_lab_catalogo")
				// El detalle del estudio se consulta desde la tabla de la
				// cotización: sin estos campos el modal salía casi vacío.
				.select(
					"id, clave, descripcion, area, tipo_muestra, recipiente, metodo, tecnica, equipo, condiciones_paciente, etiquetas_extra, dias_proceso",
				)
				.order("clave");
			if (error) throw error;

			const estudiosLaboratorio = (estudiosLab || []).map((estudio) =>
				construirEstudioCatalogoUnificado(estudio, "laboratorio"),
			);
			const { data: estudiosImagen, error: errorImagen } = await supabase
				.from("estudios_imagen_catalogo")
				.select(
					"id, id_empresa, clave, descripcion, empresa_operativa, modalidad, area, region_anatomica, requiere_contraste, requiere_interpretacion, dias_proceso, preparacion, duracion_minutos",
				)
				.eq("activo", true)
				.order("clave");
			if (errorImagen) throw errorImagen;

			setEstudiosDisponibles([
				...estudiosLaboratorio,
				...(estudiosImagen || []).map((estudio) =>
					construirEstudioCatalogoUnificado(estudio, "imagen"),
				),
			]);
		} catch (error) {
			console.error("Error al cargar estudios:", error);
		}
	};

	const cargarCotizaciones = async () => {
		try {
			const { data, error } = await supabase
				.from("cotizaciones")
				.select(
					`
				id_cotizacion, numero_cotizacion, nombre_paciente, estudios,
				total, descuento, descuento_porcentaje, fecha_cotizacion,
				condiciones_paciente,
				clientes (nombre)
			`,
				)
				.order("fecha_cotizacion", { ascending: false });
			if (error) throw error;
			setCotizaciones(data || []);
		} catch (error) {
			console.error("Error al cargar cotizaciones:", error);
		}
	};

	// El precio pactado se resuelve igual que en la captura de la orden: por
	// clave o por descripción, y cayendo a la lista de particular cuando el
	// convenio no tiene pactado ese estudio. Así lo cotizado es lo que se cobra.
	const obtenerPrecioConOrigen = async (estudio, nombreClienteOrden) =>
		resolverPrecioEstudioClienteConOrigen(supabase, {
			clave: estudio?.clave,
			descripcion: estudio?.descripcion,
			// Un cliente de porcentaje cotiza con la lista de particular: su
			// descuento se aplica encima, sobre el total.
			cliente: clienteParaPrecios(nombreClienteOrden),
		});

	// Un estudio que entra al precio por defecto es un hueco del tarifario, no
	// un precio: cotizarlo así en silencio se descubre hasta que el paciente
	// llega a pagar.
	const avisarPrecioPorDefecto = (estudio, nombreCliente) =>
		mostrarNotificacion(
			`${estudio?.clave || "El estudio"} no tiene precio en la lista de ${
				nombreCliente || "particular"
			}: se cotizó al precio por defecto de $${PRECIO_POR_DEFECTO}.`,
			"advertencia",
		);

	// El +/- ajusta sobre el estado más reciente: el mismo renglón puede recibir
	// varios clicks seguidos antes de que React repinte.
	const cambiarCantidadEstudio = (id, delta) => {
		setEstudiosSeleccionados((actuales) =>
			actuales.map((estudio) =>
				estudio.id === id
					? {
							...estudio,
							cantidad: normalizarCantidadEstudio(
								normalizarCantidadEstudio(estudio.cantidad) + delta,
							),
						}
					: estudio,
			),
		);
	};

	// Funciona como en Nuevo paciente: volver a agregar un estudio que ya está
	// sube su cantidad en vez de rechazarlo, y el renglón nuevo se agrega sobre
	// la lista más reciente (antes se armaba con la copia de antes de pedir el
	// precio y, al agregar varios seguidos, unos borraban a otros).
	const agregarEstudio = async (estudio) => {
		const clienteObj = clientes.find(
			(cliente) =>
				cliente.id_cliente.toString() === clienteSeleccionado.toString(),
		);
		const nombreCliente = clienteObj?.nombre || "";
		const yaSeleccionado = estudiosSeleccionados.find((e) => e.clave === estudio.clave);
		// El renglón se queda con el precio del cliente con que se agregó: sumarle
		// una pieza con otro cliente mezclaría dos precios en el mismo renglón.
		if (yaSeleccionado && (yaSeleccionado.cliente ?? nombreCliente) !== nombreCliente) {
			mostrarNotificacion(
				`${estudio.clave} ya está agregado con el precio de ${
					yaSeleccionado.cliente || "particular"
				}. Quítelo de la tabla para cotizarlo con ${nombreCliente || "particular"}.`,
				"advertencia",
			);
			return;
		}
		if (yaSeleccionado) {
			const cantidadActual = normalizarCantidadEstudio(yaSeleccionado.cantidad);
			if (cantidadActual >= CANTIDAD_MAXIMA_ESTUDIO) {
				mostrarNotificacion(
					`Este estudio ya fue agregado ${CANTIDAD_MAXIMA_ESTUDIO} veces, que es el máximo por cotización`,
					"advertencia",
				);
				return;
			}
			cambiarCantidadEstudio(yaSeleccionado.id, 1);
			mostrarNotificacion(
				`Este estudio ya fue agregado: ahora va con cantidad ${cantidadActual + 1}`,
				"advertencia",
			);
			setBuscarEstudio("");
			setShowBusquedaEstudios(false);
			return;
		}
		const { precio: precioEstudio, origen } = await obtenerPrecioConOrigen(
			estudio,
			nombreCliente,
		);
		if (origen === ORIGEN_PRECIO.DEFECTO) {
			avisarPrecioPorDefecto(estudio, nombreCliente);
		}
		const estudioConPrecio = {
			...estudio,
			precio: precioEstudio,
			cantidad: 1,
			cliente: nombreCliente,
			descuentoPorcentaje: Number(descuentoPorcentaje) || 0,
			tipo: estudio.area || estudio.modalidad || "Laboratorio",
			diasProceso: estudio.diasProceso || 1,
		};
		setEstudiosSeleccionados((actuales) =>
			// Si mientras llegaba el precio se agregó el mismo estudio, suma pieza.
			actuales.some((e) => e.clave === estudio.clave)
				? actuales.map((e) =>
						e.clave === estudio.clave
							? { ...e, cantidad: normalizarCantidadEstudio(normalizarCantidadEstudio(e.cantidad) + 1) }
							: e,
					)
				: [...actuales, estudioConPrecio],
		);
		setBuscarEstudio("");
		setShowBusquedaEstudios(false);
	};

	const eliminarEstudio = (id) =>
		setEstudiosSeleccionados((actuales) => actuales.filter((e) => e.id !== id));

	// Importe del renglón: precio por cantidad, cerrado a pesos.
	const importeEstudio = (estudio) =>
		(parseFloat(estudio.precio) || 0) * normalizarCantidadEstudio(estudio.cantidad);

	// El importe ya con el porcentaje del cliente con que se agregó el renglón.
	const importeConDescuento = (estudio) =>
		aplicarDescuentoPorcentaje(importeEstudio(estudio), estudio.descuentoPorcentaje);

	// La cotización cobra como la orden: a pesos cerrados, renglón por renglón,
	// para que lo cotizado sea exactamente lo que se le va a cobrar.
	const calcularTotales = () => {
		const subtotal = sumarPreciosFinales(estudiosSeleccionados.map(importeEstudio));
		setTotal(subtotal);
		const hayPorcentaje = estudiosSeleccionados.some(
			(estudio) => Number(estudio.descuentoPorcentaje) > 0,
		);
		if (hayPorcentaje) {
			setDescuento(subtotal - sumarPreciosFinales(estudiosSeleccionados.map(importeConDescuento)));
		} else if (porcentajePrevioRef.current) {
			// Al quitar el último renglón con porcentaje el monto se quedaba
			// pegado. Un descuento capturado a mano sin porcentaje sí se respeta,
			// por eso sólo se limpia cuando venía de un porcentaje.
			setDescuento(0);
		}
		porcentajePrevioRef.current = hayPorcentaje;
	};

	// Capturar el porcentaje a mano lo aplica a toda la cotización; elegir un
	// cliente de porcentaje sólo cambia lo que se agregue después.
	const cambiarDescuentoPorcentajeManual = (valor) => {
		const porcentaje = parseFloat(valor) || 0;
		setDescuentoPorcentaje(porcentaje);
		setEstudiosSeleccionados((actuales) =>
			actuales.map((estudio) => ({ ...estudio, descuentoPorcentaje: porcentaje })),
		);
	};

	const generarNumeroCotizacion = async () => {
		const ahora = new Date();
		const dia = String(ahora.getDate()).padStart(2, "0");
		const mes = String(ahora.getMonth() + 1).padStart(2, "0");
		const anio = String(ahora.getFullYear()).slice(-2);
		const inicioDia = new Date(
			ahora.getFullYear(),
			ahora.getMonth(),
			ahora.getDate(),
			0,
			0,
			0,
		);
		const finDia = new Date(
			ahora.getFullYear(),
			ahora.getMonth(),
			ahora.getDate(),
			23,
			59,
			59,
		);
		const { count, error } = await supabase
			.from("cotizaciones")
			.select("*", { count: "exact", head: true })
			.gte("fecha_cotizacion", inicioDia.toISOString())
			.lte("fecha_cotizacion", finDia.toISOString());
		if (error) console.error("Error al contar cotizaciones:", error);
		return `COT-${dia}${mes}${anio}${String((count || 0) + 1).padStart(4, "0")}`;
	};

	const datosTicketCotizacion = (cotizacion) => {
		return {
			numeroCotizacion: cotizacion.numero_cotizacion,
			fecha: new Date(cotizacion.fecha_cotizacion).toLocaleDateString("es-MX", {
				day: "2-digit",
				month: "2-digit",
				year: "numeric",
			}),
			cliente: cotizacion.nombre_paciente,
			estudios:
				typeof cotizacion.estudios === "string"
					? JSON.parse(cotizacion.estudios)
					: cotizacion.estudios,
			subtotal: parseFloat(cotizacion.total) + parseFloat(cotizacion.descuento || 0),
			descuento: parseFloat(cotizacion.descuento || 0),
			total: parseFloat(cotizacion.total),
			descuentoPercent: parseFloat(cotizacion.descuento_porcentaje || 0),
			condiciones: cotizacion.condiciones_paciente || "",
		};
	};

	const abrirPDFCotizacion = async (cotizacion) =>
		generarPDFCotizacion(datosTicketCotizacion(cotizacion));

	// Qué se cotizó: paciente, cliente, estudios y descuento. Sirve para saber si
	// lo que hay en pantalla es la cotización que ya se guardó o una distinta.
	const firmaCotizacion = () =>
		JSON.stringify({
			nombrePaciente: nombrePaciente.trim(),
			clienteSeleccionado,
			condicionesPaciente,
			descuentoPorcentaje,
			estudios: estudiosSeleccionados.map((est) => [
				est.clave,
				est.precio,
				est.cantidad,
				est.cliente,
				est.descuentoPorcentaje,
			]),
		});

	// Guarda la cotización actual y devuelve el registro creado (o null si falla).
	const guardarCotizacion = async ({ abrirPDF = true } = {}) => {
		if (guardandoRef.current) return null;
		// La captura se queda puesta después de guardar —falta un estudio, hay que
		// corregir un dato— así que guardar de nuevo sin cambiar nada duplicaría
		// la cotización. Cambiar cualquier cosa sí genera una cotización nueva.
		if (cotizacionGuardada && cotizacionGuardada.firma === firmaCotizacion()) {
			mostrarNotificacion(
				`Esta cotización ya se guardó como ${cotizacionGuardada.numero}. Modifique algo o use "Nueva cotización".`,
				"advertencia",
			);
			return null;
		}
		if (!nombrePaciente.trim()) {
			mostrarNotificacion("Por favor ingrese el nombre del paciente", "advertencia");
			return null;
		}
		if (estudiosSeleccionados.length === 0) {
			mostrarNotificacion("Por favor agregue al menos un estudio", "advertencia");
			return null;
		}
		guardandoRef.current = true;
		setGuardandoCotizacion(true);
		try {
			const numeroCotizacion = await generarNumeroCotizacion();
			const totalFinal = total - descuento;
			// La cotización lleva un solo porcentaje cuando todos los renglones
			// comparten el mismo; si se mezclaron clientes, el de cada uno va en su
			// renglón y el descuento en pesos ya los suma.
			const porcentajes = new Set(
				estudiosSeleccionados.map((est) => Number(est.descuentoPorcentaje) || 0),
			);
			const porcentajeComun = porcentajes.size === 1 ? [...porcentajes][0] : 0;
			const { data, error } = await supabase
				.from("cotizaciones")
				.insert([
					{
						numero_cotizacion: numeroCotizacion,
						nombre_paciente: nombrePaciente,
						id_cliente: clienteSeleccionado || null,
						condiciones_paciente: condicionesPaciente || null,
						estudios: estudiosSeleccionados.map((est) => ({
							clave: est.clave,
							descripcion: est.descripcion,
							precio: est.precio,
							cantidad: normalizarCantidadEstudio(est.cantidad),
							cliente: est.cliente ?? null,
							descuento_porcentaje: est.descuentoPorcentaje,
						})),
						subtotal: total,
						descuento,
						descuento_porcentaje: porcentajeComun,
						total: totalFinal,
					},
				])
				.select()
				.single();
			if (error) throw error;
			const cotizacionRegistrada = {
				...data,
				fecha_cotizacion: data?.fecha_cotizacion || new Date().toISOString(),
			};
			mostrarNotificacion(
				`¡Cotización ${numeroCotizacion} guardada! Los datos se quedan por si falta agregar algo.`,
				"exito",
			);
			if (abrirPDF) {
				await abrirPDFCotizacion(cotizacionRegistrada);
			}
			await cargarCotizaciones();
			// La captura no se limpia: queda tal cual para completarla o corregirla.
			// Para empezar una cotización nueva está el botón de limpiar.
			setCotizacionGuardada({
				numero: numeroCotizacion,
				firma: firmaCotizacion(),
			});
			return cotizacionRegistrada;
		} catch (error) {
			console.error("Error al guardar cotización:", error);
			mostrarNotificacion(
				"Error al guardar la cotización: " + error.message,
				"error",
			);
			return null;
		} finally {
			guardandoRef.current = false;
			setGuardandoCotizacion(false);
		}
	};

	const handleGuardarGenerar = async () => {
		await guardarCotizacion();
	};

	const limpiarFormulario = () => {
		setNombrePaciente("");
		setClienteSeleccionado("");
		setEmpresaSeleccionada("");
		setTipoEstudioSeleccionado("");
		setCondicionesPaciente("");
		setEstudiosSeleccionados([]);
		setDescuento(0);
		setDescuentoPorcentaje(0);
		setEstudioDetalle(null);
		setCotizacionGuardada(null);
		limpiarBorradorPersistente(BORRADOR);
	};

	const handleVerCotizacion = async (cotizacion) => {
		await abrirPDFCotizacion(cotizacion);
	};

	const construirMensajeCotizacion = (cotizacion) => {
		const estudios =
			typeof cotizacion.estudios === "string"
				? JSON.parse(cotizacion.estudios)
				: cotizacion.estudios || [];
		const listado = estudios
			.map((est) => {
				const cantidad = normalizarCantidadEstudio(est.cantidad);
				const importe = Number(est.precio || 0) * cantidad;
				return `• ${cantidad > 1 ? `${cantidad} x ` : ""}${est.descripcion} - $${importe.toFixed(2)}`;
			})
			.join("\n");
		return [
			`Cotización ${cotizacion.numero_cotizacion}`,
			`Paciente: ${cotizacion.nombre_paciente}`,
			listado ? `\nEstudios:\n${listado}` : "",
			`\nTotal: $${Number(cotizacion.total || 0).toFixed(2)}`,
		]
			.filter(Boolean)
			.join("\n");
	};

	const enlaceWhatsAppCotizacion = (cotizacion, mensaje) =>
		`https://wa.me/?text=${encodeURIComponent(
			mensaje ?? construirMensajeCotizacion(cotizacion),
		)}`;

	const enlaceCorreoCotizacion = (cotizacion, mensaje) =>
		`mailto:?subject=${encodeURIComponent(
			`Cotización ${cotizacion.numero_cotizacion}`,
		)}&body=${encodeURIComponent(mensaje ?? construirMensajeCotizacion(cotizacion))}`;

	const abrirCanal = (canal, cotizacion, mensaje) => {
		const url =
			canal === "whatsapp"
				? enlaceWhatsAppCotizacion(cotizacion, mensaje)
				: enlaceCorreoCotizacion(cotizacion, mensaje);
		window.open(url, "_blank");
	};

	// El ticket se manda por el menú de compartir del sistema, que es lo único
	// que acepta adjuntos: en Windows ahí aparece WhatsApp y el PDF llega como
	// archivo, no como un resumen escrito.
	//
	// El navegador sólo abre ese menú desde el clic de quien envía, y guardar la
	// cotización y armar el PDF lleva sus consultas: para cuando terminaban, el
	// clic ya se había consumido y el envío se caía al texto. Por eso el ticket
	// se prepara primero y el envío sale de un segundo clic, el de este aviso.
	const prepararEnvio = async (cotizacion, canal) => {
		const nombreArchivo = crearNombreArchivoCotizacion(cotizacion.numero_cotizacion);
		const texto = construirMensajeCotizacion(cotizacion);
		const titulo = `Cotización ${cotizacion.numero_cotizacion}`;

		try {
			const pdf = await generarPDFCotizacion(datosTicketCotizacion(cotizacion), {
				salida: "blob",
			});
			const archivo = crearArchivoPdf(pdf, nombreArchivo);
			const sePuedeAdjuntar = puedeCompartirArchivo(archivo);

			// Sin menú de compartir el adjunto no se puede poner solo: el ticket se
			// sube y lo que viaja en el mensaje es su enlace, para que el paciente
			// abra el mismo PDF.
			const enlaceTicket = sePuedeAdjuntar
				? null
				: await subirTicketCotizacion(supabase, {
						blob: pdf,
						numeroCotizacion: cotizacion.numero_cotizacion,
					});

			setEnvioPendiente({
				cotizacion,
				canal,
				archivo,
				pdf,
				nombreArchivo,
				texto,
				titulo,
				sePuedeAdjuntar,
				enlaceTicket,
			});
		} catch (error) {
			console.error("No se pudo preparar el PDF de la cotización:", error);
			mostrarNotificacion("No se pudo generar el PDF de la cotización", "error");
		}
	};

	// Este es el clic que manda: `navigator.share` se llama aquí, sin nada en
	// medio, que es lo que el navegador exige para abrir el menú del sistema.
	const enviarTicketPreparado = async () => {
		if (!envioPendiente) return;
		const { archivo, titulo, texto, canal, cotizacion, enlaceTicket, sePuedeAdjuntar } =
			envioPendiente;

		if (sePuedeAdjuntar) {
			const compartido = await compartirArchivo({ archivo, titulo, texto });
			setEnvioPendiente(null);
			if (compartido) return;
			// El menú no quiso abrirse: queda el camino de siempre.
			abrirCanal(canal, cotizacion, texto);
			return;
		}

		abrirCanal(canal, cotizacion, agregarEnlaceAlMensaje(texto, enlaceTicket));
		setEnvioPendiente(null);
	};

	const descargarTicketPreparado = () => {
		if (!envioPendiente) return;
		descargarArchivo(envioPendiente.pdf, envioPendiente.nombreArchivo);
	};

	const handleEnviarWhatsAppCotizacion = (cotizacion) =>
		prepararEnvio(cotizacion, "whatsapp");

	const handleEnviarCorreoCotizacion = (cotizacion) =>
		prepararEnvio(cotizacion, "correo");

	// Guarda la cotización en segundo plano y deja su ticket listo para mandar.
	const guardarYEnviar = async (canal) => {
		const cotizacion = await guardarCotizacion({ abrirPDF: false });
		if (!cotizacion) return;
		await prepararEnvio(cotizacion, canal);
	};

	const empresaActual = empresas.find(
		(empresa) => empresa.id_empresa?.toString() === empresaSeleccionada?.toString(),
	);
	const clavesConPrecio = resolverClavesConPrecioCliente(
		preciosCliente,
		estudiosDisponibles,
		clientes.find((cli) => cli.id_cliente?.toString() === clienteSeleccionado?.toString())?.nombre,
	);
	// El select ofrece sólo los tipos en los que el cliente tiene estudios con
	// precio: con CDI e ISSSTE salían todos los de imagen aunque su convenio
	// sólo cubra algunos.
	const tiposEstudioVisibles = filtrarTiposConEstudiosConPrecio({
		tipos: tiposEstudio,
		estudios: estudiosDisponibles,
		clavesConPrecio,
		empresaId: clienteEsDeDescuento ? "" : empresaSeleccionada,
		empresaNombre: clienteEsDeDescuento ? "" : empresaActual?.nombre || "",
		reglasConvenio,
	});
	const tipoEstudioActual = tiposEstudioVisibles.find(
		(tipo) =>
			tipo.id_tipo_estudio?.toString() === tipoEstudioSeleccionado?.toString(),
	);
	const puedeBuscarEstudios = Boolean(
		clienteSeleccionado && empresaSeleccionada && tipoEstudioActual,
	);
	// Si el tipo elegido deja de ofrecerse (otro cliente, otra empresa), se
	// limpia para no buscar con un tipo que ya no está en la lista.
	const tipoEstudioYaNoSeOfrece =
		Boolean(tipoEstudioSeleccionado) && tiposEstudio.length > 0 && !tipoEstudioActual;
	useEffect(() => {
		if (tipoEstudioYaNoSeOfrece) setTipoEstudioSeleccionado("");
	}, [tipoEstudioYaNoSeOfrece]);
	// Un cliente de porcentaje (10%, 20%, 30%) cotiza con la lista de particular
	// y su descuento se aplica encima: el renglón muestra ya el precio con
	// descuento, igual que en la captura de la orden.
	const hayDescuentoPorRenglon = estudiosSeleccionados.some(
		(est) => Number(est.descuentoPorcentaje) > 0,
	);
	// El encabezado dice el porcentaje sólo si todos los renglones llevan el
	// mismo; si se mezclaron clientes, cada renglón dice el suyo.
	const porcentajesRenglones = [
		...new Set(estudiosSeleccionados.map((est) => Number(est.descuentoPorcentaje) || 0)),
	];
	const porcentajeEncabezado =
		porcentajesRenglones.length === 1 ? porcentajesRenglones[0] : 0;
	// El campo de Total suma los renglones tal como se ven en la tabla: con el
	// descuento del cliente ya aplicado. Se quedaba con el precio de lista y no
	// cuadraba con lo que decía la tabla ni con el total final.
	const totalDeRenglones = sumarPreciosFinales(estudiosSeleccionados.map(importeConDescuento));
	// Lo que va en chiquito bajo el precio: con qué cliente quedó cotizado y,
	// si el nombre no lo dice ya, el porcentaje que lleva.
	const etiquetaClienteRenglon = (estudio) => {
		if (estudio.cliente === undefined) return "";
		const nombre = estudio.cliente || "Particular";
		const porcentaje = Number(estudio.descuentoPorcentaje) || 0;
		return porcentaje > 0 && !nombre.includes(`${porcentaje}%`)
			? `${nombre} · −${porcentaje}%`
			: nombre;
	};

	const filtrosCatalogo = {
		estudios: estudiosDisponibles,
		busqueda: buscarEstudio,
		empresaId: clienteEsDeDescuento ? "" : empresaSeleccionada,
		empresaNombre: clienteEsDeDescuento ? "" : empresaActual?.nombre || "",
		tipoNombre: tipoEstudioActual?.nombre || "",
		reglasConvenio,
		exigirTipo: true,
	};
	const estudiosConPrecio = filtrarEstudiosCatalogo({
		...filtrosCatalogo,
		clavesConPrecio,
	});
	// Sólo se ofrece lo que el cliente tiene con precio: antes, si lo buscado no
	// estaba en su tarifario, salía el catálogo completo a precio por defecto y
	// se colaban estudios que no son parte del convenio. Un cliente sin ningún
	// precio cargado sigue viendo el catálogo completo (clavesConPrecio nulo).
	const estudiosFiltrados = estudiosConPrecio;

	const opcionesEstudio = estudiosFiltrados.slice(0, 10);
	const listaEstudiosAbierta =
		showBusquedaEstudios && buscarEstudio.trim().length >= 2;
	const {
		manejarTeclas: teclasEstudios,
		contenedorRef: refEstudios,
		propsOpcion: opcionEstudio,
	} = useNavegacionLista({
		cantidad: opcionesEstudio.length,
		activo: listaEstudiosAbierta,
		onSeleccionar: (indice) => agregarEstudio(opcionesEstudio[indice]),
		onCerrar: () => setShowBusquedaEstudios(false),
	});

	const cotizacionesFiltradas = cotizaciones.filter(
		(cot) =>
			cot.nombre_paciente.toLowerCase().includes(buscarCotizacion.toLowerCase()) ||
			cot.numero_cotizacion.toLowerCase().includes(buscarCotizacion.toLowerCase()),
	);

	return (
		<PageLayout
			empleadoData={empleadoData}
			formatRol={formatRol}
			getPrimerNombre={getPrimerNombre}>
			<div className="cotizacion-wrapper">
				<div className="cotizacion-header">
					<h1 className="cotizacion-title">Cotización</h1>
				</div>

				<div className="cotizacion-content">
					<div className="panel-datos-cotizacion">
						<div className="datos-cotizacion-section">
							<h2 className="section-title turquesa">Datos para Cotización</h2>
							<div className="campo-icon-grupo">
								<img src={pacienteIcono} alt="Paciente" className="icon-img" />
								<input
									type="text"
									placeholder="Nombre del Paciente"
									value={nombrePaciente}
									onChange={(e) => setNombrePaciente(e.target.value)}
									className="input-nombre-paciente"
								/>
							</div>
							<div className="campo-icon-grupo">
								<img src={empresaIcono} alt="Empresa" className="icon-img" />
								<label htmlFor="cotizacion-empresa" className="selector-label-cot">
									Empresa
								</label>
								<select
									id="cotizacion-empresa"
									aria-label="Empresa"
									value={empresaSeleccionada}
									onChange={(e) => setEmpresaSeleccionada(e.target.value)}
									className="select-empresa-cot">
									<option value="">Selecciona una Empresa</option>
									{empresas.map((emp) => (
										<option key={emp.id_empresa} value={emp.id_empresa}>
											{emp.nombre}
										</option>
									))}
								</select>
							</div>
							<div className="campo-icon-grupo">
								<img src={empresaIcono} alt="Cliente" className="icon-img" />
								<label htmlFor="cotizacion-cliente" className="selector-label-cot">
									Cliente
								</label>
								<select
									id="cotizacion-cliente"
									aria-label="Cliente"
									value={clienteSeleccionado}
									onChange={(e) => {
										setClienteSeleccionado(e.target.value);
										setBuscarEstudio("");
										setShowBusquedaEstudios(false);
									}}
									disabled={!empresaSeleccionada}
									className="select-empresa-cot">
									<option value="">
										{empresaSeleccionada
											? "Selecciona un Cliente"
											: "Primero selecciona una Empresa"}
									</option>
									{clientes.map((emp) => (
										<option key={emp.id_cliente} value={emp.id_cliente}>
											{emp.nombre}
										</option>
									))}
								</select>
							</div>
							<div className="campo-icon-grupo">
								<label htmlFor="cotizacion-tipo" className="selector-label-cot selector-label-sin-icono">
									Tipo de estudio
								</label>
								<select
									id="cotizacion-tipo"
									aria-label="Tipo de estudio"
									value={tipoEstudioSeleccionado}
									onChange={(e) => setTipoEstudioSeleccionado(e.target.value)}
									disabled={!empresaSeleccionada}
									className="select-empresa-cot">
									<option value="">
										{empresaSeleccionada
											? "Selecciona tipo de estudio"
											: "Primero selecciona una Empresa"}
									</option>
									{tiposEstudioVisibles.map((tipo) => (
										<option key={tipo.id_tipo_estudio} value={tipo.id_tipo_estudio}>
											{tipo.nombre}
										</option>
									))}
								</select>
							</div>
							<div className="condiciones-grupo">
								<label>Condiciones del paciente</label>
								<textarea
									value={condicionesPaciente}
									onChange={(e) => setCondicionesPaciente(e.target.value)}
									className="textarea-condiciones"
									rows="3"
									placeholder="Ejemplo: Paciente en ayunas..."
								/>
							</div>
						</div>

						<div className="historial-cotizaciones-section">
							<h2 className="section-title amarillo">Historial Cotizaciones</h2>
							<div className="buscar-cotizacion-grupo">
								<input
									type="text"
									placeholder="Busca Cotizaciones aqui..."
									value={buscarCotizacion}
									onChange={(e) => setBuscarCotizacion(e.target.value)}
									className="input-buscar-cotizacion"
								/>
							</div>
							<div className="tabla-cotizaciones-container">
								<table className="tabla-cotizaciones">
									<thead>
										<tr>
											<th>Num</th>
											<th>Nombre</th>
											<th>Ver</th>
											<th>WhatsApp</th>
											<th>Correo</th>
										</tr>
									</thead>
									<tbody>
										{cotizacionesFiltradas.length === 0 ? (
											<tr>
												<td colSpan="5" className="sin-estudios-cot">
													No hay cotizaciones guardadas
												</td>
											</tr>
										) : (
											cotizacionesFiltradas.map((cotizacion, index) => (
												<tr key={cotizacion.id_cotizacion}>
													<td>{index + 1}</td>
													<td>{cotizacion.nombre_paciente}</td>
													<td>
														<button
															className="btn-accion-tabla azul"
															onClick={() => handleVerCotizacion(cotizacion)}>
															Ver
														</button>
													</td>
													<td>
														<button
															className="btn-accion-tabla verde-whatsapp"
															onClick={() =>
																handleEnviarWhatsAppCotizacion(cotizacion)
															}>
															Enviar
														</button>
													</td>
													<td>
														<button
															className="btn-accion-tabla azul-correo"
															onClick={() =>
																handleEnviarCorreoCotizacion(cotizacion)
															}>
															Enviar
														</button>
													</td>
												</tr>
											))
										)}
									</tbody>
								</table>
							</div>
							<div className="cotizaciones-footer">
								Mostrando {cotizacionesFiltradas.length} de {cotizaciones.length}{" "}
								cotizaciones
							</div>
						</div>
					</div>

					<div className="panel-estudios-cotizacion">
						<div className="agrega-estudios-section">
							<h2 className="section-title amarillo">Agrega Estudios</h2>
							<div className="buscar-estudios-grupo-cot">
								<input
									type="text"
									placeholder={
										puedeBuscarEstudios
											? "Busca estudios aquí..."
											: "Selecciona cliente, empresa y tipo primero"
									}
									value={buscarEstudio}
									disabled={!puedeBuscarEstudios}
									onChange={(e) => {
										setBuscarEstudio(e.target.value);
										setShowBusquedaEstudios(e.target.value.trim().length >= 2);
									}}
									onKeyDown={teclasEstudios}
									role="combobox"
									aria-expanded={listaEstudiosAbierta}
									aria-controls="cotizacion-resultados-estudios"
									aria-autocomplete="list"
									className="input-buscar-estudios-cot"
								/>
								{listaEstudiosAbierta && (
									<div
										id="cotizacion-resultados-estudios"
										role="listbox"
										ref={refEstudios}
										className="search-results-estudios-cot">
										{opcionesEstudio.length === 0 ? (
											<div className="search-result-item-cot sin-resultados-cot">
												No se encontraron estudios para la selección actual
											</div>
										) : opcionesEstudio.map((est, indice) => (
											<div
												key={est.id}
												{...opcionEstudio(indice, "search-result-item-cot")}
												onClick={() => agregarEstudio(est)}>
												<strong>{est.clave}</strong> - {est.descripcion}
											</div>
										))}
									</div>
								)}
							</div>

							<div className="tabla-estudios-cot-container">
								<table className="tabla-estudios-cot">
									<thead>
										<tr>
											<th>Clave</th>
											<th>Descripcion</th>
											<th>Tipo</th>
											<th>Cantidad</th>
											<th>
												{porcentajeEncabezado > 0
													? `Precio (−${porcentajeEncabezado}%)`
													: "Precio"}
											</th>
											<th>Días</th>
											<th>✖</th>
										</tr>
									</thead>
									<tbody>
										{estudiosSeleccionados.length === 0 ? (
											<tr>
												<td colSpan="7" className="sin-estudios-cot">
													No hay estudios agregados
												</td>
											</tr>
										) : (
											estudiosSeleccionados.map((estudio) => {
												const cantidad = normalizarCantidadEstudio(estudio.cantidad);
												return (
												<tr key={estudio.id ?? estudio.clave}>
													<td>{estudio.clave}</td>
													<td>
														<button
															type="button"
															className="btn-detalle-estudio-cot"
															aria-label={`Ver detalle de ${estudio.descripcion}`}
															onClick={() => setEstudioDetalle(estudio)}>
															{estudio.descripcion}
														</button>
													</td>
													<td>{estudio.tipo}</td>
													<td>
														<div
															className="cantidad-control-cot"
															role="group"
															aria-label={`Cantidad de ${estudio.clave}`}>
															<button
																type="button"
																className="btn-cantidad-cot"
																aria-label={`Disminuir cantidad de ${estudio.clave}`}
																disabled={cantidad <= 1}
																onClick={() => cambiarCantidadEstudio(estudio.id, -1)}>
																−
															</button>
															<span className="cantidad-valor-cot">{cantidad}</span>
															<button
																type="button"
																className="btn-cantidad-cot"
																aria-label={`Aumentar cantidad de ${estudio.clave}`}
																disabled={cantidad >= CANTIDAD_MAXIMA_ESTUDIO}
																onClick={() => cambiarCantidadEstudio(estudio.id, 1)}>
																+
															</button>
														</div>
													</td>
													<td>
													{/* Con un cliente de porcentaje el renglón muestra
													    directamente lo que se va a cobrar; abajo, en
													    chiquito, el cliente con que quedó ese precio. */}
													<span
														className={
															estudio.descuentoPorcentaje > 0 ? "precio-con-descuento-cot" : undefined
														}>
														$
														{(estudio.descuentoPorcentaje > 0
															? redondearPrecioFinal(importeConDescuento(estudio))
															: importeEstudio(estudio)
														).toFixed(2)}
													</span>
													{cantidad > 1 && (
														<span className="precio-unitario-cot">
															$
															{aplicarDescuentoPorcentaje(
																parseFloat(estudio.precio) || 0,
																estudio.descuentoPorcentaje,
															).toFixed(2)}{" "}
															c/u
														</span>
													)}
													{etiquetaClienteRenglon(estudio) && (
														<span className="cliente-precio-cot">
															{etiquetaClienteRenglon(estudio)}
														</span>
													)}
												</td>
													<td>{estudio.diasProceso}</td>
													<td>
														<button
															className="btn-borrar-estudio-cot"
															aria-label={`Eliminar estudio ${estudio.clave}`}
															onClick={() => eliminarEstudio(estudio.id)}>
															✖
														</button>
													</td>
												</tr>
												);
											})
										)}
									</tbody>
								</table>
							</div>

							<div className="totales-cotizacion">
								<div className="campo-total-cot">
									<label>{hayDescuentoPorRenglon ? "Total con descuento" : "Total"}</label>
									<input
										type="text"
										value={`$${totalDeRenglones.toFixed(2)}`}
										readOnly
										className="input-total-cot"
									/>
								</div>
								<div className="campo-total-cot">
									<label>Descuento $</label>
									<input
										type="number"
										value={descuento}
										onChange={(e) => setDescuento(parseFloat(e.target.value) || 0)}
										className="input-descuento-cot"
									/>
								</div>
								<div className="campo-total-cot">
									<label>Descuento %</label>
									<input
										type="number"
										value={descuentoPorcentaje}
										onChange={(e) => cambiarDescuentoPorcentajeManual(e.target.value)}
										className="input-descuento-pct-cot"
									/>
								</div>
								<div className="campo-total-cot">
									<label>Total Final</label>
									<input
										type="text"
										value={`$${(total - descuento).toFixed(2)}`}
										readOnly
										className="input-total-final-cot"
									/>
								</div>
							</div>

							<div className="botones-cotizacion">
								<button
									className="btn-img-cot"
									title="Guardar y enviar por WhatsApp"
									onClick={() => guardarYEnviar("whatsapp")}>
									<img src={enviarWppBtn} alt="WhatsApp" className="icono-btn-cot" />
								</button>
								<button
									className="btn-img-cot"
									onClick={handleGuardarGenerar}
									disabled={guardandoCotizacion}>
									<img src={guardarBtn} alt="Guardar" className="icono-btn-cot" />
								</button>
								<button
									className="btn-img-cot"
									title="Guardar y enviar por correo"
									onClick={() => guardarYEnviar("correo")}>
									<img src={enviarEmailBtn} alt="Correo" className="icono-btn-cot" />
								</button>
							</div>

							{/* La captura se queda puesta al guardar, así que empezar una
							    cotización nueva es un acto aparte. */}
							{cotizacionGuardada && (
								<div className="cotizacion-guardada-aviso">
									<span>Guardada como {cotizacionGuardada.numero}</span>
									<button
										type="button"
										className="btn-nueva-cotizacion"
										onClick={() => {
											limpiarFormulario();
											mostrarNotificacion("Listo, puedes capturar otra cotización");
										}}>
										Nueva cotización
									</button>
								</div>
							)}
						</div>
					</div>
				</div>

				<ModalDetalleEstudio
					estudio={estudioDetalle}
					onClose={() => setEstudioDetalle(null)}
				/>

				{/* El envío sale de este clic: el navegador sólo abre el menú de
				    compartir del sistema -el que adjunta el PDF- desde un clic, y
				    armar el ticket se lleva por delante el del botón de enviar. */}
				{envioPendiente && (
					<div className="modal-overlay-cot" role="dialog" aria-label="Enviar ticket">
						<div className="modal-envio-cot">
							<h3>Ticket listo</h3>
							<p>
								Cotización {envioPendiente.cotizacion.numero_cotizacion} de{" "}
								{envioPendiente.cotizacion.nombre_paciente}.
							</p>
							<p className="modal-envio-nota-cot">
								{envioPendiente.sePuedeAdjuntar
									? "Se abrirá el menú de compartir para mandar el PDF adjunto."
									: envioPendiente.enlaceTicket
										? "Este equipo no puede adjuntar archivos: el mensaje lleva el enlace al ticket."
										: "Este equipo no puede adjuntar archivos: descarga el ticket y adjúntalo en el mensaje."}
							</p>
							<div className="modal-envio-acciones-cot">
								<button type="button" onClick={() => setEnvioPendiente(null)}>
									Cancelar
								</button>
								<button type="button" onClick={descargarTicketPreparado}>
									Descargar PDF
								</button>
								<button
									type="button"
									className="btn-envio-primario-cot"
									onClick={enviarTicketPreparado}>
									{envioPendiente.canal === "whatsapp"
										? "Enviar por WhatsApp"
										: "Enviar por correo"}
								</button>
							</div>
						</div>
					</div>
				)}

				<ModalNotificacion
					isOpen={notificacion.isOpen}
					onClose={cerrarNotificacion}
					mensaje={notificacion.mensaje}
					tipo={notificacion.tipo}
				/>
			</div>
		</PageLayout>
	);
};

export default Cotizacion;
