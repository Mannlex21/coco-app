import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Notifications } from "@coco/shared/native/notifications";

/**
 * Tonos de aviso. Cada id es a la vez el canal de Android y el archivo `assets/sounds/<id>.wav` de la app.
 * El canal guarda su sonido para siempre: si cambias un audio, dale un id nuevo.
 */
export const TONES = {
	business: [
		{ id: "negocio_1_timbre", label: "Timbre" },
		{ id: "negocio_2_campanitas", label: "Campanitas" },
		{ id: "negocio_3_mostrador", label: "Mostrador" },
		{ id: "negocio_4_recepcion", label: "Recepción" },
		{ id: "negocio_5_marimba", label: "Marimba" },
		{ id: "negocio_6_caja", label: "Caja registradora" },
		{ id: "negocio_7_burbujas", label: "Burbujas" },
		{ id: "negocio_8_arpa", label: "Arpa" },
	],
	driver: [
		{ id: "repartidor_1_sube", label: "Sube" },
		{ id: "repartidor_2_alerta", label: "Alerta" },
		{ id: "repartidor_3_sirena", label: "Sirena" },
		{ id: "repartidor_4_claxon", label: "Claxon" },
		{ id: "repartidor_5_bici", label: "Bicicleta" },
		{ id: "repartidor_6_radar", label: "Radar" },
		{ id: "repartidor_7_trompeta", label: "Trompeta" },
		{ id: "repartidor_8_pulso", label: "Pulso" },
	],
};

export type ToneRole = keyof typeof TONES;

const key = (role: ToneRole) => `tone:${role}`;

export const getTone = async (role: ToneRole) => {
	const saved = await AsyncStorage.getItem(key(role));
	return TONES[role].some((t) => t.id === saved) ? (saved as string) : TONES[role][0].id;
};

export const saveTone = (role: ToneRole, id: string) => AsyncStorage.setItem(key(role), id);

export const createToneChannels = async (role: ToneRole) => {
	if (Platform.OS !== "android") return;
	for (const tone of TONES[role]) {
		await Notifications.setNotificationChannelAsync(tone.id, {
			name: `${role === "driver" ? "Ofertas" : "Pedidos"} · ${tone.label}`,
			importance: Notifications.AndroidImportance.MAX,
			sound: `${tone.id}.wav`,
			vibrationPattern: [0, 400, 200, 400],
		});
	}
};
