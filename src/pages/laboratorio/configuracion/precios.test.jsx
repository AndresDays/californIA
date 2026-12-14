import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

jest.mock("./precios.css", () => ({}));
jest.mock("../../../assets/editarIconoV2.png", () => "editarIconoV2.png");
jest.mock("../../../assets/eliminarIconoV2.png", () => "eliminarIconoV2.png");
jest.mock("../../../components/page-layout.jsx", () => ({
	__esModule: true,
	default: ({ children }) => <div>{children}</div>,
}));
jest.mock("../../../context/auth-context", () => ({
	useAuth: () => ({ user: { id: "usuario-prueba", email: "prueba@example.com" } }),
}));
const mockExportarExcel = jest.fn();
jest.mock("../../../utils/exportar-tabla", () => ({
	exportarExcel: (...args) => mockExportarExcel(...args),
	exportarPDF: jest.fn(),
}));
jest.mock("../componentes/modal-agregar-precio", () => () => null);

// Los precios de laboratorio se cargaron primero: por orden de alta las
// primeras páginas eran todas de laboratorio y parecía que no había otros.
const mockPrecios = [
	{ id: 1, tipo: "Estudio", clave: "BH", descripcion: "BIOMETRIA HEMATICA", cliente: "Particular", precio: 150 },
	{ id: 2, tipo: "Estudio", clave: "QS6", descripcion: "QUIMICA SANGUINEA 6", cliente: "IMSS", precio: 200 },
	{ id: 3, tipo: "Paquete", clave: "PTIR", descripcion: "PERFIL TIROIDEO", cliente: "Particular", precio: 900 },
	{ id: 4, tipo: "Estudio", clave: "RM-CRANEO-SIMPLE", descripcion: "RM CRANEO SIMPLE", cliente: "IMSS", precio: 2450 },
	{ id: 5, tipo: "Estudio", clave: "TAC-ABDOMEN", descripcion: "TAC DE ABDOMEN", cliente: "MEDISIM", precio: 1800 },
	{ id: 6, tipo: "Estudio", clave: "OT-MASTOGRAFIA", descripcion: "MASTOGRAFIA BILATERAL", cliente: "IMSS", precio: 700 },
];
const mockTablas = {
	precios_estudios: mockPrecios,
	estudios_imagen_catalogo: [
		{ clave: "RM-CRANEO-SIMPLE", modalidad: "resonancia" },
		{ clave: "TAC-ABDOMEN", modalidad: "tomografia" },
		{ clave: "OT-MASTOGRAFIA", modalidad: "otro" },
	],
	estudios_lab_catalogo: [{ clave: "BH" }, { clave: "QS6" }],
	paquetes: [{ clave: "PTIR" }],
	clientes: [{ nombre: "ISSSTE" }],
};

jest.mock("../../../lib/supabase-client", () => ({
	supabase: {
		from: (tabla) => {
			const consulta = {
				select: () => consulta,
				order: () => consulta,
				range: (desde, hasta) => Promise.resolve({ data: mockTablas[tabla].slice(desde, hasta + 1), error: null }),
				then: (resolver) => Promise.resolve({ data: mockTablas[tabla] || [], error: null }).then(resolver),
			};
			return consulta;
		},
	},
}));

import Precios from "./precios";

const filas = () =>
	screen
		.getAllByRole("row")
		.slice(1)
		.map((fila) => within(fila).getAllByRole("cell").slice(1, 5).map((celda) => celda.textContent));

const montar = async () => {
	await act(async () => {
		render(<Precios />);
	});
	await waitFor(() => expect(screen.queryByText("Cargando precios…")).not.toBeInTheDocument());
};

describe("Precios", () => {
	beforeEach(() => {
		sessionStorage.clear();
		mockExportarExcel.mockClear();
	});

	test("salen los precios de todos los estudios, no sólo de laboratorio", async () => {
		await montar();
		const tipos = filas().map(([tipo]) => tipo);
		expect(tipos).toEqual(expect.arrayContaining(["Laboratorio", "Paquete", "Resonancia", "Tomografía", "Mastografía"]));
	});

	test("los convenios salen de los precios, con IMSS y MEDISIM", async () => {
		await montar();
		const opciones = within(screen.getByLabelText("Convenio"))
			.getAllByRole("option")
			.map((opcion) => opcion.textContent);
		expect(opciones).toEqual(["Todos los convenios", "IMSS", "MEDISIM", "Particular"]);
	});

	test("filtra por convenio y por tipo de estudio", async () => {
		await montar();

		fireEvent.change(screen.getByLabelText("Convenio"), { target: { value: "IMSS" } });
		expect(filas()).toEqual([
			["Laboratorio", "QS6", "QUIMICA SANGUINEA 6", "IMSS"],
			["Resonancia", "RM-CRANEO-SIMPLE", "RM CRANEO SIMPLE", "IMSS"],
			["Mastografía", "OT-MASTOGRAFIA", "MASTOGRAFIA BILATERAL", "IMSS"],
		]);
		// El filtro de tipo cuenta lo que hay en el convenio elegido.
		expect(within(screen.getByLabelText("Tipo de estudio")).getByRole("option", { name: "Resonancia (1)" })).toBeInTheDocument();

		fireEvent.change(screen.getByLabelText("Tipo de estudio"), { target: { value: "Resonancia" } });
		expect(filas()).toEqual([["Resonancia", "RM-CRANEO-SIMPLE", "RM CRANEO SIMPLE", "IMSS"]]);
	});

	test("restaura la búsqueda al volver a la pantalla y busca sin acentos", async () => {
		sessionStorage.setItem("california:busqueda:precios:termino", "química");
		await montar();
		expect(filas()).toEqual([["Laboratorio", "QS6", "QUIMICA SANGUINEA 6", "IMSS"]]);
	});

	test("el Excel lleva lo filtrado, con el tipo de estudio", async () => {
		await montar();
		fireEvent.change(screen.getByLabelText("Tipo de estudio"), { target: { value: "Tomografía" } });
		fireEvent.click(screen.getByRole("button", { name: "Excel" }));

		expect(mockExportarExcel).toHaveBeenCalledWith(
			expect.arrayContaining(["Tipo de estudio", "Convenio"]),
			[["Tomografía", "TAC-ABDOMEN", "TAC DE ABDOMEN", "MEDISIM", "$1800", ""]],
			"precios_Tomografía",
		);
	});
});
