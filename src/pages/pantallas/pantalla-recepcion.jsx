import { useCallback } from "react";
import { supabase } from "../../lib/supabase-client";
import { useAuth } from "../../context/auth-context";
import { usePantallaTablet } from "../../hooks/use-pantalla-tablet";
import { resultadosListosParaEntrega } from "../../utils/pantallas-tablet";
import EncabezadoTablet from "./encabezado-tablet";
import "./pantallas-tablet.css";

// Tablet de pared en recepción: avisa con timbre cuando un estudio de imagen
// ya fue interpretado y está listo para entregar. Sale de la lista cuando se
// marca como entregado en Entrega de resultados.
const PantallaRecepcion = () => {
	const { empleadoData } = useAuth();
	const sucursal = empleadoData?.sucursal || empleadoData?.sucursales?.nombre || "";

	const consultar = useCallback(async () => {
		const { data, error } = await supabase
			.from("estudios_radiologia")
			.select(
				"id_estudio, tipo_estudio, descripcion, sucursal, fecha_estudio, listo_entrega, entregado, updated_at, pacientes:id_paciente (nombre), ventas:id_venta (folio)",
			)
			.eq("listo_entrega", true)
			.eq("entregado", false)
			.order("updated_at", { ascending: false })
			.limit(40);
		if (error) return null;
		return resultadosListosParaEntrega(data || [], sucursal);
	}, [sucursal]);

	const { tarjetas, cargado, error, esNuevo, hora, sonidoPendiente, activarSonidoManual } =
		usePantallaTablet({ ruta: "/pantalla-recepcion", canal: "pantalla-recepcion", consultar });

	const [principal, ...resto] = tarjetas;
	const principalEsNuevo = principal && esNuevo(principal.id);

	return (
		<main className="tablet-page">
			<EncabezadoTablet
				titulo="Resultados listos"
				hora={hora}
				sonidoPendiente={sonidoPendiente}
				onActivarSonido={activarSonidoManual}
				conexionPerdida={error}
			/>

			<section className={`tablet-hero${principalEsNuevo ? " es-nuevo" : ""}`} aria-live="polite">
				{!cargado ? (
					<p className="tablet-kicker">Cargando…</p>
				) : principal ? (
					<>
						<p className="tablet-kicker">
							{principalEsNuevo ? "¡Nuevo resultado listo para entregar!" : "Último resultado listo"}
						</p>
						<h1 className="tablet-hero-nombre">{principal.paciente}</h1>
						<p className="tablet-hero-detalle">
							{principal.modalidad}
							{principal.descripcion ? ` · ${principal.descripcion}` : ""}
						</p>
						{principal.folio && <p className="tablet-hero-folio">Folio {principal.folio}</p>}
					</>
				) : (
					<>
						<p className="tablet-kicker">Sin pendientes</p>
						<h1 className="tablet-hero-nombre">No hay resultados por entregar</h1>
					</>
				)}
			</section>

			<section className="tablet-lista">
				<h2>
					Pendientes de entregar <span className="tablet-contador">{tarjetas.length}</span>
				</h2>
				{resto.length === 0 ? (
					<p className="tablet-vacio">{principal ? "Ninguno más" : "—"}</p>
				) : (
					<ul>
						{resto.map((tarjeta) => (
							<li key={tarjeta.id} className={esNuevo(tarjeta.id) ? "es-nuevo" : ""}>
								<strong>{tarjeta.paciente}</strong>
								<span>
									{tarjeta.modalidad}
									{tarjeta.descripcion ? ` · ${tarjeta.descripcion}` : ""}
								</span>
							</li>
						))}
					</ul>
				)}
			</section>
		</main>
	);
};

export default PantallaRecepcion;
