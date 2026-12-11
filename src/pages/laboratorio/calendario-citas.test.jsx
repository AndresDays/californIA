import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import CalendarioCitas from "./calendario-citas";
import { useCalendarioCitas } from "../../hooks/use-citas";

jest.mock("react-router-dom", () => ({ useNavigate: () => jest.fn() }));
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));

jest.mock("../../components/page-layout.jsx", () => ({ children }) => (
	<div data-testid="page-layout">{children}</div>
));

jest.mock("../../context/auth-context", () => ({
	useAuth: () => ({
		user: { id: "user-1", email: "recepcion@test.com" },
		empleadoData: { nombre: "Recepcion Uno", rol: "recepcionista", id_sucursal: 2 },
		signOut: jest.fn(),
	}),
}));

const mockUpdateCita = jest.fn();
const mockDeleteCita = jest.fn();
jest.mock("../../lib/supabase-client", () => ({
	supabase: {
		from: () => ({
			update: (payload) => ({
				eq: (campo, valor) => {
					mockUpdateCita(payload, valor);
					return Promise.resolve({ error: null });
				},
			}),
			delete: () => ({
				eq: (campo, valor) => {
					mockDeleteCita(valor);
					return Promise.resolve({ error: null });
				},
			}),
		}),
	},
}));

jest.mock("../../hooks/use-sucursales", () => ({ useSucursales: () => ({ data: [] }) }));

jest.mock("../../hooks/use-citas", () => ({
	useCalendarioCitas: jest.fn(),
}));

// La edición se sustituye: lo que importa aquí es con qué cita y qué cambio se
// abre al arrastrar una tarjeta a otra columna.
jest.mock("../../components/editar-cita-modal", () => (props) =>
	props.isOpen ? (
		<div data-testid="editar-cita-modal">
			<span data-testid="editar-cita-id">{props.cita?.id_cita}</span>
			<span data-testid="editar-cita-cambio">{JSON.stringify(props.cambio)}</span>
			<button type="button" onClick={props.onClose}>Cerrar edición</button>
		</div>
	) : null,
);

// Se captura el DndContext para disparar el final del arrastre a mano: jsdom no
// mide nada y no se puede arrastrar de verdad.
const mockDnd = {};
jest.mock("@dnd-kit/core", () => {
	const real = jest.requireActual("@dnd-kit/core");
	return {
		...real,
		DndContext: (props) => {
			mockDnd.props = props;
			return <real.DndContext {...props} />;
		},
	};
});

jest.mock("../../components/nueva-cita-modal", () => (props) =>
	props.isOpen ? (
		<div data-testid="nueva-cita-modal">
			{`${props.fechaInicial} ${props.horaInicial} ${props.tipoEstudioInicial ?? ""}`}
			<span data-testid="nueva-cita-modo">{props.modoInicial}</span>
		</div>
	) : null,
);

const citas = [
	{
		id_cita: 1,
		fecha_estudio: "2026-06-23T09:15:00",
		tipo_estudio: "TAC abdomen",
		nombre_paciente: "Lucia Root",
		estado: "pendiente",
	},
	{
		id_cita: 2,
		fecha_estudio: "2026-06-23T10:00:00",
		tipo_estudio: "USG mamario",
		nombre_paciente: "Imelda Orc",
		estado: "recepcion",
	},
	{
		id_cita: 3,
		fecha_estudio: "2026-06-23T11:30:00",
		tipo_estudio: "Resonancia rodilla",
		pacientes: { nombre: "Jacobo Andres" },
		estado: "pendiente",
	},
];

// dnd-kit deja su propia región para lectores de pantalla con role="status":
// el aviso de la búsqueda se busca por su clase.
const avisoBusqueda = () => document.querySelector(".cal-state.found");

beforeEach(() => {
	jest.useFakeTimers();
	jest.setSystemTime(new Date("2026-07-15T09:00:00-06:00"));
	useCalendarioCitas.mockReturnValue({
		data: citas,
		isLoading: false,
		error: null,
	});
});

afterEach(() => {
	jest.useRealTimers();
});

test("muestra agenda diaria por horas y columnas de tipo de estudio", () => {
	render(<CalendarioCitas />);

	expect(screen.getByRole("heading", { name: /calendario de citas/i })).toBeInTheDocument();
	expect(screen.getByText("15 Julio, 2026")).toBeInTheDocument();
	expect(useCalendarioCitas).toHaveBeenCalledWith("2026-07-15", "2");
	expect(screen.getByRole("rowheader", { name: "7:00 AM" })).toBeInTheDocument();
	expect(screen.getByRole("rowheader", { name: "7:30 AM" })).toBeInTheDocument();
	expect(screen.getByRole("rowheader", { name: "7:30 PM" })).toBeInTheDocument();
	// La última cita del día se agenda a las 8 de la noche.
	expect(screen.getByRole("rowheader", { name: "8:00 PM" })).toBeInTheDocument();
	expect(screen.getByLabelText("Crear cita de Tomografías el 2026-07-15 a las 20:00")).toBeInTheDocument();
	expect(screen.queryByRole("rowheader", { name: "8:30 PM" })).not.toBeInTheDocument();

	expect(screen.getByRole("columnheader", { name: /ultrasonido/i })).toBeInTheDocument();
	expect(screen.getByRole("columnheader", { name: /tomograf/i })).toBeInTheDocument();
	expect(screen.getByRole("columnheader", { name: /resonancia/i })).toBeInTheDocument();

	// Laboratorio y Rayos X no se agendan por horario: no llevan columna.
	expect(screen.queryByRole("columnheader", { name: /lab/i })).not.toBeInTheDocument();
	expect(screen.queryByRole("columnheader", { name: /rayos x/i })).not.toBeInTheDocument();

	expect(screen.getByText(/TAC abdomen/i)).toBeInTheDocument();
	expect(screen.getByText(/Lucia Root/i)).toBeInTheDocument();
	expect(screen.getByText(/USG mamario/i)).toBeInTheDocument();
	expect(screen.getByText(/Jacobo Andres/i)).toBeInTheDocument();
});

test("cambia la fecha consultada con los controles de dia", () => {
	render(<CalendarioCitas />);

	fireEvent.click(screen.getByRole("button", { name: /dia siguiente/i }));

	expect(useCalendarioCitas).toHaveBeenLastCalledWith("2026-07-16", "2");
});

test("el boton hoy regresa al dia local actual", () => {
	render(<CalendarioCitas />);

	fireEvent.click(screen.getByRole("button", { name: /dia siguiente/i }));
	fireEvent.click(screen.getByRole("button", { name: /^hoy$/i }));

	expect(useCalendarioCitas).toHaveBeenLastCalledWith("2026-07-15", "2");
});

// El perfil del empleado vive en la sesión: cuando el hook traía sólo nombre y
// rol, la agenda avisaba que no había sucursal asignada aunque sí la tuviera.
test("la recepcionista con sucursal asignada no ve el aviso de sucursal", () => {
	render(<CalendarioCitas />);

	expect(
		screen.queryByText("El usuario no tiene una sucursal asignada."),
	).not.toBeInTheDocument();
});

test("el buscador deja en la agenda solo las citas del paciente buscado", () => {
	const { container } = render(<CalendarioCitas />);

	fireEvent.change(screen.getByRole("searchbox", { name: /buscar cita por paciente/i }), {
		target: { value: "lucia" },
	});

	// El nombre también sale en el aviso de la búsqueda, así que se mira la rejilla.
	const tarjetas = [...container.querySelectorAll(".cal-card")];
	expect(tarjetas).toHaveLength(1);
	expect(tarjetas[0]).toHaveTextContent(/Lucia Root/i);
	expect(screen.queryByText(/Jacobo Andres/i)).not.toBeInTheDocument();
	expect(screen.queryByText(/USG mamario/i)).not.toBeInTheDocument();
});

// Sin acentos y con el nombre a media palabra: se busca como lo teclea la caja.
test("el buscador ignora acentos y avisa cuando no hay coincidencias", () => {
	render(<CalendarioCitas />);
	const buscador = screen.getByRole("searchbox", { name: /buscar cita por paciente/i });

	fireEvent.change(buscador, { target: { value: "andres" } });
	expect(avisoBusqueda()).toHaveTextContent(/Jacobo Andres/i);

	fireEvent.change(buscador, { target: { value: "zzz" } });
	expect(
		screen.getByText("No hay citas de ese paciente en el dia seleccionado."),
	).toBeInTheDocument();
});

// Filtrar la agenda no basta: entre 27 horarios y seis columnas la cita sigue
// costando de encontrar, así que se dice a qué hora quedó.
test("el buscador dice a que hora es la cita encontrada", () => {
	render(<CalendarioCitas />);

	fireEvent.change(screen.getByRole("searchbox", { name: /buscar cita por paciente/i }), {
		target: { value: "lucia" },
	});

	const aviso = avisoBusqueda();
	expect(aviso).toHaveTextContent(/Cita encontrada/i);
	expect(aviso).toHaveTextContent(/Lucia Root/i);
	expect(aviso).toHaveTextContent(/09:15/);
	expect(aviso).toHaveTextContent(/Tomografías/i);
});

test("resalta la tarjeta de la cita encontrada", () => {
	const { container } = render(<CalendarioCitas />);

	expect(container.querySelectorAll(".cal-card.encontrada")).toHaveLength(0);

	fireEvent.change(screen.getByRole("searchbox", { name: /buscar cita por paciente/i }), {
		target: { value: "lucia" },
	});

	const resaltadas = container.querySelectorAll(".cal-card.encontrada");
	expect(resaltadas).toHaveLength(1);
	expect(resaltadas[0]).toHaveTextContent(/Lucia Root/i);
});

test("sin busqueda no se anuncia ninguna cita", () => {
	render(<CalendarioCitas />);

	expect(avisoBusqueda()).toBeNull();
});

// El hueco donde se hizo clic ya dice de que es la cita: el modal no tiene por
// que volver a preguntar el tipo de estudio.
test("el hueco vacio abre la cita con el tipo de estudio de su columna", () => {
	render(<CalendarioCitas />);

	fireEvent.click(
		screen.getByRole("button", { name: /Crear cita de Resonancias .* a las 10:00/i }),
	);

	expect(screen.getByTestId("nueva-cita-modal")).toHaveTextContent("10:00 Resonancia");
});

// La columna ya dice de qué tipo es la cita: en la tarjeta va el estudio
// concreto que el paciente viene a hacerse.
describe("la tarjeta dice el estudio, no el tipo", () => {
	const citaDeLab = {
		id_cita: 9,
		fecha_estudio: "2026-06-23T08:00:00",
		tipo_estudio: "BIOMETRIA HEMATICA",
		tipos_estudio: { nombre: "Laboratorio" },
		nombre_paciente: "Ana Ruiz",
		estado: "pendiente",
	};

	test("muestra el estudio capturado en lugar del tipo", () => {
		useCalendarioCitas.mockReturnValue({ data: [citaDeLab], isLoading: false, error: null });
		const { container } = render(<CalendarioCitas />);

		const tarjeta = container.querySelector(".cal-card");
		expect(tarjeta).toHaveTextContent("BIOMETRIA HEMATICA");
		expect(tarjeta.querySelector("strong").textContent).not.toBe("Laboratorio");
	});

	// El color de la tarjeta sale de la columna a la que pertenece. Laboratorio
	// ya no tiene columna, así que su cita no se pierde: cae en "Otros".
	test("la tarjeta lleva la clase de su columna", () => {
		useCalendarioCitas.mockReturnValue({ data: [citaDeLab], isLoading: false, error: null });
		const { container } = render(<CalendarioCitas />);

		expect(container.querySelector(".cal-card.tipo-otros")).toBeInTheDocument();
		expect(container.querySelector(".cal-card.tipo-lab")).not.toBeInTheDocument();
	});

	// El tipo del catálogo manda sobre el texto libre: una tomografía agendada
	// como "TAC DE CRANEO SIMPLE" va a su columna aunque el texto no se parezca
	// al alias de la columna.
	test("la columna la decide el tipo de estudio de la cita", () => {
		useCalendarioCitas.mockReturnValue({
			data: [
				{
					...citaDeLab,
					tipo_estudio: "CRANEO SIMPLE",
					tipos_estudio: { nombre: "TOMOGRAFIA" },
				},
			],
			isLoading: false,
			error: null,
		});
		const { container } = render(<CalendarioCitas />);

		const tarjeta = container.querySelector(".cal-card.tipo-tac");
		expect(tarjeta).toBeInTheDocument();
		expect(tarjeta).toHaveTextContent("CRANEO SIMPLE");
	});

	// Una cita agendada por teléfono no trae tipo del catálogo: ahí el texto
	// escrito es lo único que dice a qué columna va.
	test("sin tipo del catálogo, el estudio escrito decide la columna", () => {
		useCalendarioCitas.mockReturnValue({
			data: [{ ...citaDeLab, tipo_estudio: "USG renal", tipos_estudio: null }],
			isLoading: false,
			error: null,
		});
		const { container } = render(<CalendarioCitas />);

		expect(container.querySelector(".cal-card.tipo-ultrasonido")).toBeInTheDocument();
	});
});

describe("línea de la hora actual", () => {
	test("cruza la fila de la media hora en curso, a su altura", () => {
		jest.setSystemTime(new Date(2026, 6, 15, 10, 45));
		render(<CalendarioCitas />);

		const linea = screen.getByTestId("cal-ahora");
		expect(linea.closest("[role='rowheader']")).toHaveTextContent("10:30 AM");
		expect(linea.style.top).toBe("50%");
		// Una línea por columna de estudio más la de la hora.
		expect(document.querySelectorAll(".cal-ahora-linea")).toHaveLength(7);
	});

	test("sólo aparece al ver el día de hoy", () => {
		jest.setSystemTime(new Date(2026, 6, 15, 10, 45));
		render(<CalendarioCitas />);

		fireEvent.click(screen.getByLabelText("Dia siguiente"));
		expect(screen.queryByTestId("cal-ahora")).toBeNull();
	});

	test("fuera del horario de la agenda no se dibuja", () => {
		jest.setSystemTime(new Date(2026, 6, 15, 22, 0));
		render(<CalendarioCitas />);

		expect(screen.queryByTestId("cal-ahora")).toBeNull();
	});
});

describe("calendario del mes", () => {
	test("al elegir un día salta directo a la agenda de ese día", () => {
		render(<CalendarioCitas />);

		fireEvent.click(screen.getByLabelText("Elegir fecha en el calendario del mes"));
		expect(screen.getByRole("dialog", { name: "Elegir fecha" })).toHaveTextContent("Julio 2026");

		fireEvent.click(screen.getByLabelText("Mes siguiente"));
		fireEvent.click(screen.getByLabelText("2026-08-20"));

		expect(useCalendarioCitas).toHaveBeenLastCalledWith("2026-08-20", "2");
		expect(screen.getByText("20 Agosto, 2026")).toBeInTheDocument();
		expect(screen.queryByRole("dialog", { name: "Elegir fecha" })).toBeNull();
	});

	test("se cierra con Escape sin cambiar la fecha", () => {
		render(<CalendarioCitas />);

		fireEvent.click(screen.getByLabelText("Elegir fecha en el calendario del mes"));
		fireEvent.keyDown(document, { key: "Escape" });

		expect(screen.queryByRole("dialog", { name: "Elegir fecha" })).toBeNull();
		expect(screen.getByText("15 Julio, 2026")).toBeInTheDocument();
	});
});

describe("estado de la cita desde sus acciones", () => {
	const conEstados = (estados) =>
		useCalendarioCitas.mockReturnValue({
			data: citas.map((cita) => ({ ...cita, estado: estados[cita.id_cita] ?? cita.estado })),
			isLoading: false,
			error: null,
		});
	const abrirAcciones = (paciente) =>
		fireEvent.click(screen.getByLabelText(`Abrir acciones de cita de ${paciente}`));

	beforeEach(() => {
		mockUpdateCita.mockClear();
		mockDeleteCita.mockClear();
	});

	test("marcar como realizada guarda el estado", async () => {
		render(<CalendarioCitas />);
		abrirAcciones("Lucia Root");

		expect(screen.queryByRole("button", { name: "Eliminar" })).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Realizada" }));

		expect(mockUpdateCita).toHaveBeenCalledWith(expect.objectContaining({ estado: "realizada" }), 1);
	});

	test("la cita realizada se distingue en la agenda", () => {
		conEstados({ 1: "realizada" });
		render(<CalendarioCitas />);

		const tarjeta = screen.getByLabelText("Abrir acciones de cita de Lucia Root");
		expect(tarjeta).toHaveClass("realizada");
		expect(tarjeta).toHaveTextContent("✓ Realizada");
	});

	test("cancelar deja la cita tachada en lugar de borrarla", async () => {
		render(<CalendarioCitas />);
		abrirAcciones("Lucia Root");
		fireEvent.click(screen.getByRole("button", { name: "Cancelar cita" }));
		fireEvent.click(screen.getByRole("button", { name: "Confirmar cancelación" }));

		expect(mockUpdateCita).toHaveBeenCalledWith(expect.objectContaining({ estado: "cancelada" }), 1);
		expect(mockDeleteCita).not.toHaveBeenCalled();
	});

	test("la cancelada se ve tachada, no cuenta y su horario sigue libre", () => {
		conEstados({ 1: "cancelada" });
		render(<CalendarioCitas />);

		expect(screen.getByLabelText("Abrir acciones de cita de Lucia Root")).toHaveClass("cancelada");
		expect(screen.getByText("2 citas programadas por hora y tipo de estudio")).toBeInTheDocument();
		expect(screen.getByLabelText("Crear cita de Tomografías el 2026-07-15 a las 09:00")).toBeInTheDocument();
	});

	test("sólo la cancelada ofrece eliminar, y pide confirmación", () => {
		conEstados({ 1: "cancelada" });
		render(<CalendarioCitas />);
		abrirAcciones("Lucia Root");

		expect(screen.queryByRole("button", { name: "Pasar a estudio" })).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
		expect(mockDeleteCita).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Confirmar eliminación" }));

		expect(mockDeleteCita).toHaveBeenCalledWith(1);
	});
});

describe("duración de la cita", () => {
	// jsdom no trae PointerEvent y sin él el evento pierde la coordenada.
	beforeAll(() => {
		if (!window.PointerEvent) window.PointerEvent = class extends MouseEvent {};
	});

	const conDuracion = (duraciones) =>
		useCalendarioCitas.mockReturnValue({
			data: citas.map((cita) => ({ ...cita, duracion_minutos: duraciones[cita.id_cita] ?? 30 })),
			isLoading: false,
			error: null,
		});

	beforeEach(() => mockUpdateCita.mockClear());

	test("la cita de una hora también ocupa la media hora siguiente", () => {
		conDuracion({ 1: 60 });
		render(<CalendarioCitas />);

		expect(screen.getByLabelText("Abrir acciones de cita de Lucia Root")).toHaveTextContent("9:15–10:15");
		// Una sola celda que abarca las dos medias horas, no dos pedazos.
		expect(screen.getByTestId("cal-slot-tac-09:00")).toHaveAttribute("aria-rowspan", "2");
		expect(screen.queryByTestId("cal-slot-tac-09:30")).not.toBeInTheDocument();
		expect(screen.queryByLabelText("Crear cita de Tomografías el 2026-07-15 a las 09:30")).not.toBeInTheDocument();
	});

	test("la de media hora deja libre el bloque siguiente", () => {
		render(<CalendarioCitas />);

		expect(screen.getByTestId("cal-slot-tac-09:00")).not.toHaveAttribute("aria-rowspan");
		expect(screen.getByLabelText("Crear cita de Tomografías el 2026-07-15 a las 09:30")).toBeInTheDocument();
	});

	test("jalar la orilla de abajo la alarga a una hora", async () => {
		render(<CalendarioCitas />);
		const orilla = screen.getByTestId("cal-resize-abajo-1");

		fireEvent.pointerDown(orilla, { clientY: 100 });
		fireEvent.pointerMove(window, { clientY: 140 });
		expect(screen.getByTestId("cal-slot-tac-09:00")).toHaveAttribute("aria-rowspan", "2");
		fireEvent.pointerUp(window, { clientY: 140 });

		expect(mockUpdateCita).toHaveBeenCalledWith(
			expect.objectContaining({ fecha_estudio: "2026-06-23T09:15:00", duracion_minutos: 60 }),
			1,
		);
	});

	test("jalar la orilla de arriba adelanta el inicio y conserva el final", () => {
		render(<CalendarioCitas />);

		fireEvent.pointerDown(screen.getByTestId("cal-resize-arriba-1"), { clientY: 200 });
		fireEvent.pointerMove(window, { clientY: 160 });
		fireEvent.pointerUp(window, { clientY: 160 });

		expect(mockUpdateCita).toHaveBeenCalledWith(
			expect.objectContaining({ fecha_estudio: "2026-06-23T08:45:00", duracion_minutos: 60 }),
			1,
		);
	});

	test("la cita de una hora se regresa a media jalando su final hacia arriba", () => {
		conDuracion({ 1: 60 });
		render(<CalendarioCitas />);

		fireEvent.pointerDown(screen.getByTestId("cal-resize-abajo-1"), { clientY: 200 });
		fireEvent.pointerMove(window, { clientY: 160 });
		fireEvent.pointerUp(window, { clientY: 160 });

		expect(mockUpdateCita).toHaveBeenCalledWith(expect.objectContaining({ duracion_minutos: 30 }), 1);
	});

	test("un jalón corto no cambia nada", () => {
		render(<CalendarioCitas />);

		fireEvent.pointerDown(screen.getByTestId("cal-resize-abajo-1"), { clientY: 100 });
		fireEvent.pointerMove(window, { clientY: 110 });
		fireEvent.pointerUp(window, { clientY: 110 });

		expect(mockUpdateCita).not.toHaveBeenCalled();
	});

	test("si en la segunda media hora empieza otra cita larga, la celda crece hasta cubrirla", () => {
		useCalendarioCitas.mockReturnValue({
			data: [
				{ ...citas[0], duracion_minutos: 60 },
				{ id_cita: 9, fecha_estudio: "2026-06-23T09:30:00", tipo_estudio: "TAC craneo", nombre_paciente: "Otro Paciente", estado: "pendiente", duracion_minutos: 60 },
			],
			isLoading: false,
			error: null,
		});
		render(<CalendarioCitas />);

		const celda = screen.getByTestId("cal-slot-tac-09:00");
		expect(celda).toHaveAttribute("aria-rowspan", "3");
		expect(celda).toHaveTextContent("Lucia Root");
		expect(celda).toHaveTextContent("Otro Paciente");
		expect(screen.queryByTestId("cal-slot-tac-10:00")).not.toBeInTheDocument();
		expect(screen.getByTestId("cal-slot-tac-10:30")).toBeInTheDocument();
	});

	test("se puede estirar a más de una hora", () => {
		render(<CalendarioCitas />);

		fireEvent.pointerDown(screen.getByTestId("cal-resize-abajo-1"), { clientY: 100 });
		fireEvent.pointerMove(window, { clientY: 180 });
		expect(screen.getByTestId("cal-slot-tac-09:00")).toHaveAttribute("aria-rowspan", "3");
		fireEvent.pointerUp(window, { clientY: 180 });

		expect(mockUpdateCita).toHaveBeenCalledWith(expect.objectContaining({ duracion_minutos: 90 }), 1);
	});

	test("una cita de tres horas ocupa seis renglones", () => {
		conDuracion({ 1: 180 });
		render(<CalendarioCitas />);

		expect(screen.getByTestId("cal-slot-tac-09:00")).toHaveAttribute("aria-rowspan", "6");
		expect(screen.getByLabelText("Abrir acciones de cita de Lucia Root")).toHaveTextContent("9:15–12:15");
	});
});

describe("arrastrar la tarjeta", () => {
	const TAC = { id: "tac", tipoEstudio: "Tomografia", label: "TAC" };
	const RESONANCIA = { id: "resonancia", tipoEstudio: "Resonancia", label: "Resonancia" };
	// 10:30 es el renglón 7 de la rejilla, que empieza a las 7:00.
	const soltar = (tipo, indiceBloque) =>
		act(() => {
			mockDnd.props.onDragStart({ active: { data: { current: { cita: citas[0] } } } });
			mockDnd.props.onDragEnd({
				active: { data: { current: { cita: citas[0] } }, rect: { current: { initial: { top: 0, height: 40 } } } },
				over: { data: { current: { tipo, indiceBloque, renglones: 1 } }, rect: { top: 0, height: 40 } },
				delta: { x: 0, y: 0 },
				activatorEvent: { clientY: 10 },
			});
		});

	beforeEach(() => mockUpdateCita.mockClear());

	test("a otra hora de la misma columna sólo cambia la hora", () => {
		render(<CalendarioCitas />);
		soltar(TAC, 7);

		expect(mockUpdateCita).toHaveBeenCalledWith(expect.objectContaining({ fecha_estudio: "2026-06-23T10:30:00" }), 1);
		expect(screen.queryByTestId("editar-cita-modal")).not.toBeInTheDocument();
	});

	test("soltarla en su mismo lugar no cambia nada", () => {
		render(<CalendarioCitas />);
		soltar(TAC, 4);

		expect(mockUpdateCita).not.toHaveBeenCalled();
	});

	test("a otra columna abre la edición para elegir el estudio del nuevo tipo", () => {
		render(<CalendarioCitas />);
		soltar(RESONANCIA, 7);

		expect(mockUpdateCita).not.toHaveBeenCalled();
		expect(screen.getByTestId("editar-cita-id")).toHaveTextContent("1");
		expect(JSON.parse(screen.getByTestId("editar-cita-cambio").textContent)).toEqual({
			tipoEstudio: "Resonancia",
			columna: "Resonancia",
			fecha_estudio: "2026-06-23T10:30:00",
		});
		// No se queda abierto el menú de acciones detrás.
		expect(screen.queryByRole("dialog", { name: "Acciones de cita" })).not.toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Cerrar edición" }));
		expect(screen.queryByTestId("editar-cita-modal")).not.toBeInTheDocument();
		expect(screen.queryByRole("dialog", { name: "Acciones de cita" })).not.toBeInTheDocument();
	});
});

describe("columnas como la agenda anterior", () => {
	const conCitas = (lista) =>
		useCalendarioCitas.mockReturnValue({ data: lista, isLoading: false, error: null });
	const columnaDe = (paciente) =>
		[...screen.getByLabelText(`Abrir acciones de cita de ${paciente}`).classList].find((clase) =>
			clase.startsWith("tipo-"),
		);

	test("van en el orden de la agenda anterior", () => {
		render(<CalendarioCitas />);
		const nombres = screen
			.getAllByRole("columnheader")
			.map((encabezado) => encabezado.querySelector("span")?.textContent)
			.filter(Boolean);
		expect(nombres).toEqual(["Tomografías", "Mastografías", "Ultrasonidos", "Densitometría", "Otros", "Resonancias"]);
	});

	test("Mastografía + USG se queda en Mastografías", () => {
		conCitas([
			{ id_cita: 1, fecha_estudio: "2026-06-23T09:00:00", tipo_estudio: "Mastografia + USG", nombre_paciente: "Ana Perez", estado: "pendiente" },
			{ id_cita: 2, fecha_estudio: "2026-06-23T10:00:00", tipo_estudio: "USG mamario", nombre_paciente: "Rosa Diaz", estado: "pendiente" },
			{ id_cita: 3, fecha_estudio: "2026-06-23T11:00:00", tipo_estudio: "Mastografía bilateral, USG mamario", nombre_paciente: "Eva Luna", estado: "pendiente" },
		]);
		render(<CalendarioCitas />);

		expect(columnaDe("Ana Perez")).toBe("tipo-mastografia");
		expect(columnaDe("Eva Luna")).toBe("tipo-mastografia");
		// Si lo primero que se escribió es el ultrasonido, es de Ultrasonidos.
		expect(columnaDe("Rosa Diaz")).toBe("tipo-ultrasonido");
	});

	test("el hueco libre dice qué se va a agendar y abre el formulario completo", () => {
		render(<CalendarioCitas />);
		const hueco = screen.getByLabelText("Crear cita de Mastografías el 2026-07-15 a las 10:30");
		expect(hueco).toHaveAttribute("data-aviso", "+ Agendar Mastografías 10:30");

		fireEvent.click(hueco);
		expect(screen.getByTestId("nueva-cita-modo")).toHaveTextContent("formulario");
	});
});

