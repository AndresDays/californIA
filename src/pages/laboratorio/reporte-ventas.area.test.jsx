import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";

jest.mock("./reporte-ventas.css", () => ({}));
jest.mock("../../assets/calendarioIcono.png", () => "calendarioIcono.png");
jest.mock("../../assets/metricasIcono.png", () => "metricasIcono.png");
jest.mock("../../components/page-layout.jsx", () => ({
	__esModule: true,
	default: ({ children }) => <div>{children}</div>,
}));
jest.mock("../../hooks/use-empleado-actual", () => ({
	useEmpleadoActual: () => ({
		empleadoData: { nombre: "Ana", rol: "administrador" },
		formatRol: () => "Recepcionista",
		getPrimerNombre: () => "Ana",
	}),
}));
jest.mock("../../utils/exportar-tabla", () => ({
	exportarPDF: jest.fn(),
	exportarExcel: jest.fn(),
}));

// Tres ventas que cubren los casos que se cruzan en el encabezado: una de CDC
// (serie C), una de CDI (serie A) y una vieja, sin serie ni empresa, que sólo
// sale con "CDC y CDI".
const mockVentas = [
	{
		id_venta: 1,
		folio: "C0001",
		fecha_venta: "2026-08-10T10:00:00.000Z",
		total: 500,
		pago_recibido: 500,
		forma_pago: "efectivo",
		pacientes: { nombre: "Paciente Lab" },
		estudios_venta: [
			{ id_estudio_venta: 1, descripcion_estudio: "Biometría Hemática", area: "Laboratorio", precio: 500 },
		],
	},
	{
		id_venta: 2,
		folio: "A0002",
		fecha_venta: "2026-08-11T10:00:00.000Z",
		total: 800,
		pago_recibido: 800,
		forma_pago: "efectivo",
		pacientes: { nombre: "Paciente Imagen" },
		estudios_venta: [
			{ id_estudio_venta: 2, descripcion_estudio: "Rx Tórax", area: "Radiología", precio: 800 },
		],
	},
	{
		id_venta: 3,
		folio: "2608260003",
		fecha_venta: "2026-08-12T10:00:00.000Z",
		total: 200,
		pago_recibido: 200,
		forma_pago: "efectivo",
		pacientes: { nombre: "Paciente Sin Área" },
		estudios_venta: [{ id_estudio_venta: 3, descripcion_estudio: "Paquete especial", precio: 200 }],
	},
];

const mockCanceladas = [
	{
		id_venta: 9,
		folio: "C0009",
		fecha_venta: "2026-08-10T12:00:00.000Z",
		total: 350,
		pago_recibido: 0,
		forma_pago: "efectivo",
		estado: "cancelado",
		pacientes: { nombre: "Paciente Cancelado" },
		empleados: { nombre: "Blanca Avila" },
		motivo_cancelacion: "Solicitud duplicada",
		cancelada_en: "2026-08-10T13:00:00.000Z",
		estudios_venta: [],
	},
];

jest.mock("../../hooks/use-reporte-ventas", () => ({
	// El corte del periodo cuenta las canceladas y los pagos cancelados
	// aparte; estas pruebas no los ejercitan, asi que van vacios.
	useVentasCanceladas: () => ({ data: mockCanceladas }),
	usePagosCancelados: () => ({ data: 0 }),
	useReporteVentas: () => ({
		data: mockVentas,
		isLoading: false,
		error: null,
		refetch: jest.fn(),
	}),
	useCatalogosReporte: () => ({
		data: { sucursales: [], vendedores: [], clientes: [], doctores: [], areas: [], empresas: [] },
	}),
}));

jest.mock("../../context/auth-context", () => ({
	useAuth: () => ({ user: { id: "u1" } }),
}));
jest.mock("../../lib/supabase-client", () => ({ supabase: {} }));
jest.mock("../../utils/abono-venta", () => ({
	registrarAbonoVenta: jest.fn(),
}));

import { exportarExcel } from "../../utils/exportar-tabla";
import ReporteVentas from "./reporte-ventas";
import { conQueryClient } from "../../../__mocks__/con-query-client";

// El buscador de estudio se recuerda entre visitas: cada prueba arranca limpia.
beforeEach(() => {
	sessionStorage.clear();
	localStorage.clear();
});

// El total del período es la primera tarjeta de métricas; el mismo importe sale
// en la columna Precio de la tabla, así que se lee de la tarjeta y no por texto.
const totalDelPeriodo = () => document.querySelectorAll(".rv-metric-value")[0].textContent;

const foliosEnTabla = () =>
	[...document.querySelectorAll(".rv-table tbody tr")].map(
		(fila) => fila.querySelector("td").textContent,
	);

const elegirEmpresa = (empresa) =>
	fireEvent.change(screen.getByLabelText("Empresa"), {
		target: { value: empresa },
	});

// Los rankings arrancan plegados, así que hay que abrirlos para leerlos.
const abrirRankings = () =>
	fireEvent.click(screen.getByRole("button", { name: /Estudios y vendedores/ }));

// El renglón "Ventas filtradas" del resumen dice cuántas quedaron de cuántas.
const ventasFiltradas = () =>
	[...document.querySelectorAll(".rv-summary-row")]
		.find((fila) => fila.textContent.includes("Ventas filtradas"))
		?.querySelector("strong").textContent;

describe("ReporteVentas: la empresa del encabezado filtra todo el reporte", () => {
	beforeEach(() => jest.clearAllMocks());

	test("arranca en CDC y CDI y no pierde ninguna venta", () => {
		render(conQueryClient(<ReporteVentas />));

		expect(screen.getByLabelText("Empresa")).toHaveValue("");
		expect(
			[...screen.getByLabelText("Empresa").options].map((opcion) => opcion.textContent),
		).toEqual(["CDC y CDI", "CDC", "CDI"]);
		expect(totalDelPeriodo()).toBe("$1,500.00");
		expect(foliosEnTabla()).toEqual(["C0001", "A0002", "2608260003"]);
		expect(ventasFiltradas()).toBe("3 de 3 cargadas");
	});

	test("al elegir una empresa recorta métricas, tabla y estudios más vendidos", () => {
		render(conQueryClient(<ReporteVentas />));

		elegirEmpresa("CDC");

		expect(totalDelPeriodo()).toBe("$500.00");
		expect(foliosEnTabla()).toEqual(["C0001"]);
		expect(ventasFiltradas()).toBe("1 de 3 cargadas");

		abrirRankings();
		const estudios = within(document.querySelectorAll(".rv-side-card")[0]);
		expect(estudios.getByText("Biometría Hemática")).toBeInTheDocument();
		expect(estudios.queryByText("Rx Tórax")).not.toBeInTheDocument();
	});

	// La pantalla abre en el resumen y la tabla, que es lo que se consulta a
	// diario; la grafica y los rankings quedan detras de su control.
	test("la grafica y los rankings arrancan plegados y se abren con un clic", () => {
		render(conQueryClient(<ReporteVentas />));

		expect(document.querySelector(".rv-chart-body")).toBeNull();
		expect(document.querySelectorAll(".rv-side-card")).toHaveLength(0);

		fireEvent.click(screen.getByRole("button", { name: /Ventas por día/ }));
		expect(document.querySelector(".rv-chart-body")).not.toBeNull();

		abrirRankings();
		expect(document.querySelectorAll(".rv-side-card")).toHaveLength(2);
	});

	test("CDI deja sólo sus ventas", () => {
		render(conQueryClient(<ReporteVentas />));

		elegirEmpresa("CDI");

		expect(totalDelPeriodo()).toBe("$800.00");
		expect(foliosEnTabla()).toEqual(["A0002"]);
	});

	test("si nada coincide el reporte queda vacío", () => {
		render(conQueryClient(<ReporteVentas />));

		elegirEmpresa("CDI");
		fireEvent.change(screen.getByPlaceholderText("Buscar..."), { target: { value: "zzz" } });

		expect(totalDelPeriodo()).toBe("$0.00");
		expect(screen.getByText("No hay ventas para los filtros seleccionados.")).toBeInTheDocument();
	});
});

describe("ReporteVentas: descarga de Excel", () => {
	beforeEach(() => jest.clearAllMocks());

	test("con CDC y CDI exporta las mismas ventas que se ven", () => {
		render(conQueryClient(<ReporteVentas />));

		fireEvent.click(screen.getByText("Excel"));

		expect(exportarExcel).toHaveBeenCalledTimes(1);
		const [, filas, nombreArchivo] = exportarExcel.mock.calls[0];
		expect(filas).toHaveLength(3);
		expect(filas.map((fila) => fila[0])).toEqual(["C0001", "A0002", "2608260003"]);
		expect(nombreArchivo).toContain("cdc-y-cdi");
	});

	test("con una empresa elegida exporta sólo esa empresa", () => {
		render(conQueryClient(<ReporteVentas />));

		elegirEmpresa("CDC");
		fireEvent.click(screen.getByText("Excel"));

		const [, filas, nombreArchivo] = exportarExcel.mock.calls[0];
		expect(filas.map((fila) => fila[0])).toEqual(["C0001"]);
		expect(nombreArchivo).toContain("cdc");
	});

	test("avisa en vez de quedarse callado cuando no hay filas que exportar", () => {
		render(conQueryClient(<ReporteVentas />));

		elegirEmpresa("CDI");
		fireEvent.change(screen.getByPlaceholderText("Buscar..."), { target: { value: "zzz" } });
		fireEvent.click(screen.getByText("Excel"));

		expect(exportarExcel).not.toHaveBeenCalled();
		expect(
			screen.getByText("No hay ventas que exportar con los filtros seleccionados"),
		).toBeInTheDocument();
	});

	test("avisa si la generación del archivo truena", () => {
		jest.spyOn(console, "error").mockImplementation(() => {});
		exportarExcel.mockImplementationOnce(() => {
			throw new Error("No se pudo escribir el archivo");
		});
		render(conQueryClient(<ReporteVentas />));

		fireEvent.click(screen.getByText("Excel"));

		expect(screen.getByText("No se pudo escribir el archivo")).toBeInTheDocument();
	});
});

// Las canceladas no cuentan en la tabla ni en los totales, pero tienen su
// propio apartado con quién la registró, cuándo se canceló y por qué.
describe("ReporteVentas: apartado de órdenes canceladas", () => {
	test("lista las canceladas con su motivo", () => {
		render(conQueryClient(<ReporteVentas />));

		fireEvent.click(screen.getByRole("button", { name: /Canceladas \(1\)/ }));

		const tabla = within(document.querySelector(".rv-table-canceladas"));
		expect(tabla.getByText("C0009")).toBeInTheDocument();
		expect(tabla.getByText("Paciente Cancelado")).toBeInTheDocument();
		expect(tabla.getByText("Blanca Avila")).toBeInTheDocument();
		expect(tabla.getByText("Solicitud duplicada")).toBeInTheDocument();
	});

	test("respeta la empresa elegida", () => {
		render(conQueryClient(<ReporteVentas />));

		elegirEmpresa("CDI");
		fireEvent.click(screen.getByRole("button", { name: /Canceladas \(0\)/ }));

		expect(
			screen.getByText("No hay órdenes canceladas para los filtros seleccionados."),
		).toBeInTheDocument();
	});
});

// El filtro de forma de pago ofrece las mismas formas con que se cobra: faltaba
// crédito y "tarjeta" no coincidía con ninguna venta.
describe("ReporteVentas: filtro de forma de pago", () => {
	test("ofrece crédito y las tarjetas por separado", () => {
		render(conQueryClient(<ReporteVentas />));

		const opciones = [...screen.getByLabelText("Forma de pago").options].map(
			(opcion) => opcion.textContent,
		);
		expect(opciones).toEqual(
			expect.arrayContaining(["Crédito", "Tarjeta Debito", "Tarjeta Credito", "Mixto"]),
		);
	});
});
