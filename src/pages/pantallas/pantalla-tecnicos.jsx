import { useCallback } from "react";
import { supabase } from "../../lib/supabase-client";
import { useAuth } from "../../context/auth-context";
import { usePantallaTablet } from "../../hooks/use-pantalla-tablet";
import { colaEstudiosPorTomar, horaEstudio, inicioDiaMexico } from "../../utils/pantallas-tablet";
import EncabezadoTablet from "./encabezado-tablet";
import "./pantallas-tablet.css";

// Tablet de pared con los técnicos: muestra qué tipo de estudio sigue para que
// vayan preparando la sala, y suena cuando recepción registra uno nuevo. Un
// estudio sale de la cola en cuanto se sube su imagen.
const PantallaTecnicos = () => {
	const { empleadoData } = useAuth();
	const sucursal = empleadoData?.sucursal || empleadoData?.sucursales?.nombre || "";

	const consultar = useCallback(async () => {
		const { data, error } = await supabase
			.from("estudios_radiologia")
			.select(
				"id_estudio, tipo_estudio, descripcion, estado, storage_path, sucursal, fecha_estudio, pacientes:id_paciente (nombre)",
			)
			.eq("estado", "POR ASIGNAR")
			.is("storage_path", null)
			.gte("fecha_estudio", inicioDiaMexico())
			.order("fecha_estudio", { ascending: true })
			.limit(40);
		if (error) return null;
		return colaEstudiosPorTomar(data || [], sucursal);
	}, [sucursal]);

	const { tarjetas, cargado, error, esNuevo, hora, sonidoPendiente, activarSonidoManual } =
		usePantallaTablet({ ruta: "/pantalla-tecnicos", canal: "pantalla-tecnicos", consultar });

	const [siguiente, ...despues] = tarjetas;
	const hayNuevo = tarjetas.some((tarjeta) => esNuevo(tarjeta.id));

	return (
		<main className="tablet-page tablet-tecnicos">
			<EncabezadoTablet
				titulo="Estudios por tomar"
				hora={hora}
				sonidoPendiente={sonidoPendiente}
				onActivarSonido={activarSonidoManual}
				conexionPerdida={error}
			/>

			{hayNuevo && <div className="tablet-banner-nuevo">¡Nuevo estudio registrado!</div>}

			<section className={`tablet-hero${siguiente && esNuevo(siguiente.id) ? " es-nuevo" : ""}`} aria-live="polite">
				{!cargado ? (
					<p className="tablet-kicker">Cargando…</p>
				) : siguiente ? (
					<>
						<p className="tablet-kicker">Siguiente estudio</p>
						<h1 className="tablet-hero-modalidad">{siguiente.modalidad}</h1>
						{siguiente.descripcion && <p className="tablet-hero-detalle">{siguiente.descripcion}</p>}
						<p className="tablet-hero-folio">
							{siguiente.paciente}
							{horaEstudio(siguiente.fechaEstudio) ? ` · ${horaEstudio(siguiente.fechaEstudio)}` : ""}
						</p>
					</>
				) : (
					<>
						<p className="tablet-kicker">Sin pendientes</p>
						<h1 className="tablet-hero-nombre">No hay estudios por tomar</h1>
					</>
				)}
			</section>

			<section className="tablet-lista">
				<h2>
					Después <span className="tablet-contador">{despues.length}</span>
				</h2>
				{despues.length === 0 ? (
					<p className="tablet-vacio">—</p>
				) : (
					<ol>
						{despues.map((tarjeta) => (
							<li key={tarjeta.id} className={esNuevo(tarjeta.id) ? "es-nuevo" : ""}>
								<strong>{tarjeta.modalidad}</strong>
								<span>{tarjeta.descripcion || tarjeta.paciente}</span>
							</li>
						))}
					</ol>
				)}
			</section>
		</main>
	);
};

export default PantallaTecnicos;
