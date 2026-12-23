import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { getTone } from "@coco/shared/hooks/useTones";
import { isOffer, useDriverStore } from "@/hooks/useDriverStore";

/** Tonos de oferta que el repartidor puede elegir (Perfil → Tono de avisos): el id es el nombre del archivo. */
export const TONE_SOUNDS: Record<string, number> = {
	repartidor_1_sube: require("../../assets/sounds/repartidor_1_sube.wav"),
	repartidor_2_alerta: require("../../assets/sounds/repartidor_2_alerta.wav"),
	repartidor_3_sirena: require("../../assets/sounds/repartidor_3_sirena.wav"),
	repartidor_4_claxon: require("../../assets/sounds/repartidor_4_claxon.wav"),
	repartidor_5_bici: require("../../assets/sounds/repartidor_5_bici.wav"),
	repartidor_6_radar: require("../../assets/sounds/repartidor_6_radar.wav"),
	repartidor_7_trompeta: require("../../assets/sounds/repartidor_7_trompeta.wav"),
	repartidor_8_pulso: require("../../assets/sounds/repartidor_8_pulso.wav"),
};

/**
 * Suena la oferta que llega con la app abierta, con el tono elegido. Fuera de la app suena el aviso (push); con la
 * app abierta el aviso no suena (usePushNotifications) y esta es la única alerta, para que no suenen dos.
 */
export const useOfferSound = () => {
	const player = useAudioPlayer();
	const loaded = useDriverStore((s) => s.loaded);
	const offers = useDriverStore((s) => s.orders.filter(isOffer).map((o) => o.id).sort().join(","));
	// Las que ya estaban al abrir la app no suenan; solo las que llegan después.
	const seen = useRef<Set<string> | null>(null);

	useEffect(() => {
		// La oferta es de trabajo: suena aunque el teléfono esté en silencio (iOS).
		void setAudioModeAsync({ playsInSilentMode: true }).catch(() => null);
	}, []);

	useEffect(() => {
		if (!loaded) return;
		const ids = offers ? offers.split(",") : [];
		const known = seen.current;
		seen.current = new Set(ids);
		if (!known || AppState.currentState !== "active") return;
		if (!ids.some((id) => !known.has(id))) return;
		void getTone("driver").then((tone) => {
			player.replace(TONE_SOUNDS[tone]);
			player.play();
		});
	}, [loaded, offers, player]);
};
