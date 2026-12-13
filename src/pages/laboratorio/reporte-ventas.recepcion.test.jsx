import React from "react";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

jest.mock("./reporte-ventas.css", () => ({}));
jest.mock("../../utils/exportar-tabla", () => ({
	exportarPDF: jest.fn(),
	exportarExcel: jest.fn(),
}));
jest.mock("../../components/page-layout.jsx", () => ({
	__esModule: true,
	default: ({ children }) => <div>{children}</div>,
}));
jest.mock("react-router-dom", () => ({ useNavigate: () => jest.fn() }));
jest.mock("../../assets/calendarioIcono.png", () => "calendarioIcono.png");

// Sólo Director - Radiólogo y Administración ven el corte de cualquiera; el
// resto ve lo suyo en su sucursal, con las fechas que quiera.
const RECEPCIONISTA = { id_empleado: 7, nombre: "Ana Ruiz", rol: "recepcionista", id_sucursal: 1 };
let mockEmpleado = RECEPCIONISTA;
jest.mock("../../context/auth-context", () => ({
	useAuth: () => ({
		user: { id: "user-recepcion", email: "recepcion@test.com" },
		empleadoData: mockEmpleado,
	}),
}));

// El rango que se consulta se observa aquí: es lo que decide qué ventas se
// piden a la base.
const rangosConsultados = [];
// El turno de la mañana (Blanca, id 3) y el de la tarde (Ana, id 7) el mismo día.
const mockVentasDelDia = [
	{
		id_venta: 1,
		folio: "FOLIO-MANANA",
		fecha_venta: new Date().toISOString(),
		id_empleado: 3,
		id_sucursal: 1,
		empleados: { nombre: "Blanca Avila" },
		total: 2450,
		estudios_venta: [],
	},
	{
		id_venta: 2,
		folio: "FOLIO-TARDE",
		fecha_venta: new Date().toISOString(),
		id_empleado: 7,
		id_sucursal: 1,
		empleados: { nombre: "Ana Ruiz" },
		total: 1000,
		estudios_venta: [],
	},
	// Una venta suya que se guardó sin sucursal (el registro tomaba la
	// sucursal del nombre escrito en la ficha del empleado) sigue siendo suya.
	{
		id_venta: 4,
		folio: "FOLIO-SIN-SUCURSAL",
		fecha_venta: new Date().toISOString(),
		id_empleado: 7,
		id_sucursal: null,
		empleados: { nombre: "Ana Ruiz" },
		total: 300,
		estudios_venta: [],
	},
	// La misma recepcionista cubrió un rato en otra sucursal: ese corte es de
	// aquella sucursal.
	{
		id_venta: 3,
		folio: "FOLIO-OTRA-SUCURSAL",
		fecha_venta: new Date().toISOString(),
		id_empleado: 7,
		id_sucursal: 2,
		empleados: { nombre: "Ana Ruiz" },
		total: 500,
		estudios_venta: [],
	},
];
jest.mock("../../hooks/use-reporte-ventas", () => ({
	useReporteVentas: (rango) => {
		rangosConsultados.push(rango);
		return { data: mockVentasDelDia, isLoading: false, error: null, refetch: jest.fn() };
	},
	useVentasCanceladas: () => ({ data: [] }),
	usePagosCancelados: () => ({ data: 0 }),
	useCatalogosReporte: () => ({ data: null }),
}));

jest.mock("../../lib/supabase-client", () => {
	const mockChain = {
		select: jest.fn().mockReturnThis(),
		eq: jest.fn().mockReturnThis(),
		gte: jest.fn().mockReturnThis(),
		lte: jest.fn().mockReturnThis(),
		order: jest.fn().mockResolvedValue({ data: [], error: null }),
		maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
		single: jest.fn().mockResolvedValue({ data: null, error: null }),
	};
	return { supabase: { from: jest.fn(() => mockChain) } };
});

import ReporteVentas from "./reporte-ventas";

const renderReporte = async () => {
	const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	await act(async () => {
		render(
			<QueryClientProvider client={queryClient}>
				<ReporteVentas />
			</QueryClientProvider>,
		);
	});
};

describe("Reporte de ventas fuera de dirección y administración", () => {
	beforeEach(() => {
		rangosConsultados.length = 0;
		localStorage.clear();
		mockEmpleado = RECEPCIONISTA;
	});

	// El calendario de las fechas se abre: puede consultar su propio histórico.
	test("puede elegir las fechas y se consulta ese periodo", async () => {
		await renderReporte();

		const inicial = screen.getByLabelText("Fecha inicial");
		const final = screen.getByLabelText("Fecha final");
		expect(inicial).not.toBeDisabled();
		expect(final).not.toBeDisabled();

		await act(async () => {
			fireEvent.change(inicial, { target: { value: "2026-11-01" } });
			fireEvent.change(final, { target: { value: "2026-11-30" } });
		});
		expect(rangosConsultados.at(-1)).toEqual({ fechaInicial: "2026-11-01", fechaFinal: "2026-11-30" });
	});

	test("se avisa que sólo ve sus ventas en su sucursal", async () => {
		await renderReporte();
		expect(screen.getByText(/sólo tus ventas en tu sucursal/i)).toBeInTheDocument();
	});

	// Mañana y tarde entregan cada una su corte, y una sucursal no revisa la
	// caja de otra.
	test("sólo salen las ventas que registró ella en su sucursal", async () => {
		await renderReporte();

		expect(screen.getAllByText("FOLIO-TARDE").length).toBeGreaterThan(0);
		expect(screen.getAllByText("FOLIO-SIN-SUCURSAL").length).toBeGreaterThan(0);
		expect(screen.queryByText("FOLIO-MANANA")).not.toBeInTheDocument();
		expect(screen.queryByText("FOLIO-OTRA-SUCURSAL")).not.toBeInTheDocument();
	});

	test("vendedor y sucursal quedan fijos", async () => {
		await renderReporte();

		const vendedor = screen.getByLabelText("Vendedor");
		expect(vendedor).toBeDisabled();
		expect(vendedor).toHaveDisplayValue("Ana Ruiz");
		expect(screen.getByLabelText("Sucursal")).toBeDisabled();
	});

	test.each(["tecnico_recepcion", "quimico", "tecnico"])("%s tampoco ve el corte de otros", async (rol) => {
		mockEmpleado = { ...RECEPCIONISTA, rol };
		await renderReporte();

		expect(screen.getByLabelText("Vendedor")).toBeDisabled();
		expect(screen.queryByText("FOLIO-MANANA")).not.toBeInTheDocument();
	});
});

describe("Reporte de ventas para dirección y administración", () => {
	beforeEach(() => localStorage.clear());

	test.each(["radiologo", "administrador"])("%s ve a todos y puede filtrar", async (rol) => {
		mockEmpleado = { ...RECEPCIONISTA, rol };
		await renderReporte();

		expect(screen.getByLabelText("Vendedor")).not.toBeDisabled();
		expect(screen.getByLabelText("Sucursal")).not.toBeDisabled();
		expect(screen.getAllByText("FOLIO-MANANA").length).toBeGreaterThan(0);
		expect(screen.getAllByText("FOLIO-OTRA-SUCURSAL").length).toBeGreaterThan(0);
		expect(screen.queryByText(/sólo tus ventas/i)).not.toBeInTheDocument();
	});
});
