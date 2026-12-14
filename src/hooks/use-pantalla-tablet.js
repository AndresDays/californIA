import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase-client";
import { guardarPantallaFija } from "../utils/pantalla-fija";
import { activarSonido, sonidoBloqueado, tocarTimbreTurno } from "../utils/timbre-turno";
import {
	SEGUNDOS_AVISO_NUEVO,
	SEGUNDOS_RECARGA_RESPALDO,
	idsNuevos,
} from "../utils/pantallas-tablet";

// Estado común de las pantallas de pared: carga la lista, la recarga cuando
// cambia `estudios_radiologia` (y cada 30 s por si se cae el tiempo real),
// detecta lo que llegó nuevo, toca el timbre y lo deja resaltado un minuto.
//
// `consultar` devuelve la lista de tarjetas ya filtrada (cada una con `id`).
export const usePantallaTablet = ({ canal, consultar, ruta }) => {
	const [tarjetas, setTarjetas] = useState([]);
	const [cargado, setCargado] = useState(false);
	const [error, setError] = useState(false);
	const [nuevos, setNuevos] = useState({}); // id -> vence (ms)
	const [hora, setHora] = useState(() => new Date());
	const [sonidoPendiente, setSonidoPendiente] = useState(() => sonidoBloqueado());
	const vistosRef = useRef(null);

	const cargar = useCallback(async () => {
		let lista;
		try {
			lista = await consultar();
		} catch {
			setError(true);
			return;
		}
		if (!Array.isArray(lista)) {
			setError(true);
			return;
		}
		setError(false);
		const recientes = idsNuevos(vistosRef.current, lista);
		vistosRef.current = new Set(lista.map((tarjeta) => tarjeta.id));
		setTarjetas(lista);
		setCargado(true);
		if (recientes.length > 0) {
			const vence = Date.now() + SEGUNDOS_AVISO_NUEVO * 1000;
			setNuevos((previos) => {
				const siguiente = { ...previos };
				recientes.forEach((id) => {
					siguiente[id] = vence;
				});
				return siguiente;
			});
			tocarTimbreTurno();
		}
	}, [consultar]);

	useEffect(() => {
		cargar();
		const recarga = setInterval(cargar, SEGUNDOS_RECARGA_RESPALDO * 1000);
		const suscripcion = supabase
			.channel(canal)
			.on("postgres_changes", { event: "*", schema: "public", table: "estudios_radiologia" }, () =>
				cargar(),
			)
			.subscribe();
		return () => {
			clearInterval(recarga);
			supabase.removeChannel(suscripcion);
		};
	}, [canal, cargar]);

	// Reloj de la pantalla y limpieza de los resaltados vencidos. Sólo se
	// vuelve a pintar si cambia el minuto o vence algún aviso.
	useEffect(() => {
		const reloj = setInterval(() => {
			const ahora = new Date();
			setHora((anterior) =>
				anterior.getMinutes() === ahora.getMinutes() && anterior.getHours() === ahora.getHours()
					? anterior
					: ahora,
			);
			setNuevos((previos) => {
				const vigentes = Object.entries(previos).filter(([, vence]) => vence > ahora.getTime());
				return vigentes.length === Object.keys(previos).length ? previos : Object.fromEntries(vigentes);
			});
		}, 5000);
		return () => clearInterval(reloj);
	}, []);

	// La tablet queda fija en esta pantalla y no se apaga mientras está abierta.
	useEffect(() => {
		guardarPantallaFija(ruta);
		let bloqueo = null;
		let activo = true;
		const pedirPantallaEncendida = async () => {
			try {
				const nuevo = await globalThis.navigator?.wakeLock?.request?.("screen");
				if (!activo) nuevo?.release?.();
				else bloqueo = nuevo || null;
			} catch {
				// El navegador no lo permite (sin HTTPS, batería baja...): se sigue.
			}
		};
		const alVolver = () => {
			if (document.visibilityState === "visible") pedirPantallaEncendida();
		};
		pedirPantallaEncendida();
		document.addEventListener("visibilitychange", alVolver);
		return () => {
			activo = false;
			document.removeEventListener("visibilitychange", alVolver);
			bloqueo?.release?.();
		};
	}, [ruta]);

	// Cualquier toque en la tablet habilita el sonido.
	useEffect(() => {
		if (!sonidoPendiente) return undefined;
		const habilitar = async () => {
			if (await activarSonido()) setSonidoPendiente(false);
		};
		window.addEventListener("pointerdown", habilitar);
		window.addEventListener("keydown", habilitar);
		return () => {
			window.removeEventListener("pointerdown", habilitar);
			window.removeEventListener("keydown", habilitar);
		};
	}, [sonidoPendiente]);

	const activarSonidoManual = async () => {
		if (await activarSonido()) {
			setSonidoPendiente(false);
			tocarTimbreTurno();
		}
	};

	const esNuevo = (id) => Boolean(nuevos[id]);

	return { tarjetas, cargado, error, esNuevo, hora, sonidoPendiente, activarSonidoManual };
};
