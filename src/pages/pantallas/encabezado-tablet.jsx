import logoCalifornIA from "../../assets/logoCalifornIA.png";

const EncabezadoTablet = ({ titulo, hora, sonidoPendiente, onActivarSonido, conexionPerdida }) => (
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
	</>
);

export default EncabezadoTablet;
