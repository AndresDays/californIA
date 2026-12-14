import configuracionIcono from "../assets/configuracionIcono.png";
import doctorIcono from "../assets/doctorIcono.png";
import calendarioIcono from "../assets/calendarioIcono.png";
import entregaIcono from "../assets/entregaIcono.png";
import imprimirIcono from "../assets/imprimirIcono.png";
import inicioIcono from "../assets/inicioIcono.png";
import notificacionesIcono from "../assets/notificaciones.png";
import nuevoPacienteIcono from "../assets/nuevoPacienteIcono.png";
import pacientesIcono from "../assets/pacientesIcono.png";
import recepcionIcono from "../assets/recepcionIcono.png";
import ventasIcono from "../assets/ventasIcono.png";

const subIcon = "○";

export const sidebarItems = [
	{
		id: "inicio",
		label: "Inicio",
		icon: inicioIcono,
		path: "/dashboard",
	},
	{
		id: "nuevo-paciente",
		label: "Nuevo Paciente",
		icon: nuevoPacienteIcono,
		path: "/nuevo-paciente",
	},
	{
		id: "calendario",
		label: "Calendario",
		icon: calendarioIcono,
		path: "/calendario",
	},
	{
		id: "captura",
		label: "Captura",
		icon: imprimirIcono,
		path: "/captura",
	},
	{
		id: "entrega",
		label: "Entrega",
		icon: entregaIcono,
		path: "/entrega-resultados",
	},
	{
		id: "recepcion",
		label: "Recepción",
		icon: recepcionIcono,
		path: "/dashboard",
		hasSubmenu: true,
		submenu: [
			{
				id: "editar-solicitud",
				label: "Editar Solicitud",
				icon: subIcon,
				path: "/editar-solicitud",
			},
			{ id: "cotizacion", label: "Cotización", icon: subIcon, path: "/cotizacion" },
			{ id: "historial", label: "Historial", icon: subIcon, path: "/historial" },
			{ id: "turnos", label: "Turnos", icon: subIcon, path: "/turnos" },
			{ id: "cierre-caja", label: "Cierre Caja", icon: subIcon, path: "/cierre-caja" },
		],
	},
	// Pantallas de pared para las tablets: desde la app instalada (PWA) no hay
	// barra de direcciones, así que se entra desde aquí.
	{
		id: "pantallas",
		label: "Pantallas",
		icon: notificacionesIcono,
		path: "/pantalla-recepcion",
		hasSubmenu: true,
		submenu: [
			{
				id: "pantalla-recepcion",
				label: "Resultados listos (recepción)",
				icon: subIcon,
				path: "/pantalla-recepcion",
			},
			{
				id: "pantalla-tecnicos",
				label: "Siguiente estudio (técnicos)",
				icon: subIcon,
				path: "/pantalla-tecnicos",
			},
		],
	},
	{
		id: "administracion",
		label: "Administración",
		icon: pacientesIcono,
		path: "/pacientes",
		hasSubmenu: true,
		submenu: [
			{ id: "pacientes", label: "Pacientes", icon: subIcon, path: "/pacientes" },
			{ id: "doctores", label: "Doctores", icon: subIcon, path: "/doctores" },
			{ id: "usuarios", label: "Usuarios", icon: subIcon, path: "/usuarios" },
			{
				id: "clientes-convenio",
				label: "Clientes",
				icon: subIcon,
				path: "/clientes-convenio",
			},
		],
	},
	{
		id: "reportes",
		label: "Reportes",
		icon: ventasIcono,
		path: "/reporte-ventas",
		hasSubmenu: true,
		submenu: [
			{
				id: "reporte-ventas",
				label: "Ventas",
				icon: subIcon,
				path: "/reporte-ventas",
			},
			{
				id: "cortes-dia",
				label: "Cortes del día",
				icon: subIcon,
				path: "/cortes-dia",
			},
			{
				id: "reporte-administrativo",
				label: "Administrativo",
				icon: subIcon,
				path: "/reporte-administrativo",
			},
		],
	},
	{
		id: "visitadora",
		label: "Visitadora",
		icon: doctorIcono,
		path: "/visitadora/panel",
		hasSubmenu: true,
		submenu: [
			{
				id: "visitadora-panel",
				label: "Panel",
				icon: subIcon,
				path: "/visitadora/panel",
			},
			{
				id: "visitadora-directorio",
				label: "Directorio",
				icon: subIcon,
				path: "/visitadora/directorio",
			},
			{
				id: "visitadora-agenda",
				label: "Agenda",
				icon: subIcon,
				path: "/visitadora/agenda",
			},
			{
				id: "visitadora-pendientes",
				label: "Pendientes",
				icon: subIcon,
				path: "/visitadora/pendientes",
			},
			{
				id: "visitadora-prospectos",
				label: "Prospectos",
				icon: subIcon,
				path: "/visitadora/prospectos",
			},
			{
				id: "visitadora-ordenes",
				label: "Órdenes y VisorDICOM",
				icon: subIcon,
				path: "/visitadora/ordenes",
			},
			{
				id: "visitadora-referidos",
				label: "Pacientes referidos",
				icon: subIcon,
				path: "/visitadora/referidos",
			},
			{
				id: "visitadora-reportes",
				label: "Reportes",
				icon: subIcon,
				path: "/visitadora/reportes",
			},
			{
				id: "visitadora-informe",
				label: "Informe de visitas",
				icon: subIcon,
				path: "/visitadora/informe",
			},
			{
				id: "visitadora-comisiones",
				label: "Concentrado",
				icon: subIcon,
				path: "/visitadora/comisiones",
			},
		],
	},
	{
		id: "configuracion",
		label: "Configuración",
		icon: configuracionIcono,
		path: "/configuracion",
		hasSubmenu: true,
		submenu: [
			{ id: "estudios", label: "Estudios", icon: subIcon, path: "/configuracion/estudios" },
			{ id: "analitos", label: "Analitos", icon: subIcon, path: "/configuracion/analitos" },
			{ id: "paquetes", label: "Paquetes", icon: subIcon, path: "/configuracion/paquetes" },
			{ id: "precios", label: "Precios", icon: subIcon, path: "/configuracion/precios" },
			{ id: "areas", label: "Áreas", icon: subIcon, path: "/configuracion/areas" },
			{
				id: "tipo-muestra",
				label: "Tipo de Muestra",
				icon: subIcon,
				path: "/configuracion/tipo-muestra",
			},
			{ id: "equipos", label: "Equipos", icon: subIcon, path: "/configuracion/equipos" },
			{ id: "metodo", label: "Métodos", icon: subIcon, path: "/configuracion/metodo" },
			{ id: "tecnica", label: "Técnicas", icon: subIcon, path: "/configuracion/tecnica" },
			{
				id: "recipientes",
				label: "Recipientes",
				icon: subIcon,
				path: "/configuracion/recipientes",
			},
			{
				id: "nivel-mar",
				label: "Nivel del Mar",
				icon: subIcon,
				path: "/configuracion/nivel",
			},
			{
				id: "promociones-sala",
				label: "Promociones sala",
				icon: subIcon,
				path: "/configuracion/promociones-sala",
			},
			{
				id: "version",
				label: "Versión de la app",
				icon: subIcon,
				path: "/configuracion/version",
			},
		],
	},
];
