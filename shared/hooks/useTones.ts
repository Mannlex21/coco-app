import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";

/**
 * Tonos de aviso. Cada id es a la vez el canal de Android y el archivo `assets/sounds/<id>.wav` de la app.
 * El canal guarda su sonido para siempre: si cambias un audio, dale un id nuevo.
 */
export const TONES = {
	business: [
		{ id: "negocio_1_timbre", label: "Timbre" },
		{ id: "negocio_2_campanitas", label: "Campanitas" },
		{ id: "negocio_3_mostrador", label: "Mostrador" },
	],
	driver: [
		{ id: "repartidor_1_sube", label: "Sube" },
		{ id: "repartidor_2_alerta", label: "Alerta" },
		{ id: "repartidor_3_sirena", label: "Sirena" },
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

/** Aviso local de muestra: suena igual que el real, por el mismo canal. */
export const previewTone = (id: string, label: string) =>
	Notifications.scheduleNotificationAsync({
		content: { title: "Así sonarán tus avisos", body: label, sound: `${id}.wav` },
		trigger: Platform.OS === "android" ? { channelId: id } : null,
	});
