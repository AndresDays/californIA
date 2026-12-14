import { act, render, screen } from "@testing-library/react";

jest.mock("react-router-dom", () => ({ useNavigate: () => jest.fn() }));
import PantallaRecepcion from "./pantalla-recepcion";
import PantallaTecnicos from "./pantalla-tecnicos";

let mockDatos = [];
const mockAlCambiar = {};
const mockBuilder = {
	select: jest.fn(() => mockBuilder),
	eq: jest.fn(() => mockBuilder),
	is: jest.fn(() => mockBuilder),
	gte: jest.fn(() => mockBuilder),
	order: jest.fn(() => mockBuilder),
	limit: jest.fn(() => Promise.resolve({ data: mockDatos, error: null })),
};

jest.mock("../../lib/supabase-client", () => ({
	supabase: {
		from: jest.fn(() => mockBuilder),
		channel: jest.fn((nombre) => {
			const canal = {
				on: jest.fn((_evento, _filtro, alCambiar) => {
					mockAlCambiar[nombre] = alCambiar;
					return canal;
				}),
				subscribe: jest.fn(),
			};
			return canal;
		}),
		removeChannel: jest.fn(),
	},
}));

jest.mock("../../context/auth-context", () => ({
	useAuth: () => ({ empleadoData: { sucursal: "Matriz" } }),
}));

jest.mock("../../utils/timbre-turno", () => ({
	activarSonido: jest.fn(() => Promise.resolve(true)),
	sonidoBloqueado: jest.fn(() => false),
	tocarTimbreTurno: jest.fn(),
}));

const { tocarTimbreTurno } = jest.requireMock("../../utils/timbre-turno");

const esperar = () => act(() => Promise.resolve());

describe("Pantallas de tablet", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockDatos = [];
	});

	test("recepción muestra el resultado listo y suena sólo con uno nuevo", async () => {
		mockDatos = [
			{ id_estudio: 1, tipo_estudio: "US", descripcion: "Abdominal", listo_entrega: true, entregado: false, sucursal: "Matriz", pacientes: { nombre: "Ana López" } },
		];
		render(<PantallaRecepcion />);
		await esperar();
		expect(screen.getByText("Ana López")).toBeInTheDocument();
		expect(screen.getByText("Último resultado listo")).toBeInTheDocument();
		expect(tocarTimbreTurno).not.toHaveBeenCalled();

		mockDatos = [
			{ id_estudio: 2, tipo_estudio: "DX", descripcion: "Tórax", listo_entrega: true, entregado: false, sucursal: "Matriz", pacientes: { nombre: "Luis Pérez" } },
			...mockDatos,
		];
		await act(async () => {
			await mockAlCambiar["pantalla-recepcion"]();
		});
		expect(tocarTimbreTurno).toHaveBeenCalledTimes(1);
		expect(screen.getByText("¡Nuevo resultado listo para entregar!")).toBeInTheDocument();
		expect(screen.getByText("Luis Pérez")).toBeInTheDocument();
	});

	test("técnicos ven el siguiente tipo de estudio en grande", async () => {
		mockDatos = [
			{ id_estudio: 8, tipo_estudio: "DX", descripcion: "Rodilla", estado: "POR ASIGNAR", fecha_estudio: "2026-12-14 11:00:00", pacientes: { nombre: "B" } },
			{ id_estudio: 7, tipo_estudio: "US", descripcion: "Obstétrico", estado: "POR ASIGNAR", fecha_estudio: "2026-12-14 10:00:00", pacientes: { nombre: "A" } },
		];
		render(<PantallaTecnicos />);
		await esperar();
		expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ultrasonido");
		expect(screen.getByText("Obstétrico")).toBeInTheDocument();
		expect(screen.getByText("Rayos X")).toBeInTheDocument();

		mockDatos = [
			...mockDatos,
			{ id_estudio: 9, tipo_estudio: "CT", descripcion: "Cráneo", estado: "POR ASIGNAR", fecha_estudio: "2026-12-14 11:30:00", pacientes: { nombre: "C" } },
		];
		await act(async () => {
			await mockAlCambiar["pantalla-tecnicos"]();
		});
		expect(tocarTimbreTurno).toHaveBeenCalledTimes(1);
		expect(screen.getByText("¡Nuevo estudio registrado!")).toBeInTheDocument();
	});
});
