import { useNavigate } from "react-router-dom";
import logoCalifornIA from "../../assets/logoCalifornIA.png";
import { olvidarPantallaFija } from "../../utils/pantalla-fija";

const EncabezadoTablet = ({ titulo, hora, sonidoPendiente, onActivarSonido, conexionPerdida }) => {
	const navigate = useNavigate();
	// Salir libera la tablet: al volver a abrir la app ya no entra directo aquí.
	const salir = () => {
		if (!globalThis.confirm?.("¿Salir de la pantalla de pared?")) return;
		olvidarPantallaFija();
		navigate("/dashboard");
	};
	return (
	<>
		<header className="tablet-topbar">
			<img src={logoCalifornIA} alt="CalifornIA" />
			<div>
				<strong>{titulo}</strong>
				<span>
					{hora.toLocaleDateString("es-MX", { weekday: "long", day: "2-digit", month: "long" })} -{" "}
					{hora.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}
				</span>
			</div>
		</header>
		{sonidoPendiente && (
			<button type="button" className="tablet-activar-sonido" onClick={onActivarSonido}>
				🔔 Toca aquí para activar el sonido
			</button>
		)}
		{conexionPerdida && <p className="tablet-sin-conexion">Sin conexión: reintentando…</p>}
		<button type="button" className="tablet-salir" onClick={salir}>
			Salir
		</button>
	</>
	);
};

export default EncabezadoTablet;
