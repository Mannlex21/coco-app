// Envío de la ubicación mientras hay un pedido en camino. La tarea se define al cargar el módulo (lo importa index.ts)
// para que exista aunque Android reviva la app en segundo plano.
import { Platform } from "react-native";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { supabase } from "@/infrastructure/supabase/config";
import { currentPosition } from "@coco/shared/utils/location";
import { IS_EXPO_GO } from "@coco/shared/native/expoGo";

const TASK = "coco-driver-location";

/** Expo Go y web no permiten ubicación en segundo plano: ahí solo se envía con la app abierta. */
const FOREGROUND_ONLY = IS_EXPO_GO || Platform.OS === "web";
let openWatch: Location.LocationSubscription | null = null;

/** Precisión elegida en admin (tracking_accuracy): 1 baja, 2 media, 3 alta. */
const LEVELS: Record<number, { accuracy: Location.Accuracy; timeInterval: number }> = {
	1: { accuracy: Location.Accuracy.Low, timeInterval: 60_000 },
	2: { accuracy: Location.Accuracy.Balanced, timeInterval: 30_000 },
	3: { accuracy: Location.Accuracy.High, timeInterval: 5_000 },
};

export const stopLocationUpdates = async () => {
	if (FOREGROUND_ONLY) {
		openWatch?.remove();
		openWatch = null;
		return;
	}
	if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
};

/** false: la base ya no la necesita (mapa apagado o sin pedido en camino). */
const send = async ({ coords }: Location.LocationObject) => {
	const { data, error } = await supabase.rpc("driver_report_location", {
		p_lat: coords.latitude,
		p_lng: coords.longitude,
	});
	if (error) throw error;
	return data;
};

if (!FOREGROUND_ONLY) TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
	const last = data?.locations.at(-1);
	if (error || !last) return;
	try {
		const { data: auth } = await supabase.auth.getSession();
		if (!auth.session || !(await send(last))) await stopLocationUpdates();
	} catch {
		// Sin red: se pierde este punto y se manda el siguiente.
	}
});

/**
 * Lo que impide ponerse disponible (permiso o GPS apagado), o null. Con `ask` pide el permiso y, en Android, ofrece
 * encender el GPS.
 */
export const locationProblem = async (ask: boolean) => {
	const permission = ask ? Location.requestForegroundPermissionsAsync : Location.getForegroundPermissionsAsync;
	if (!(await permission()).granted) return "Para recibir pedidos, permite el acceso a tu ubicación «mientras se usa la app» en los ajustes del teléfono. Con «Solo esta vez», Android lo quita al salir de Coco.";
	if (await Location.hasServicesEnabledAsync()) return null;
	const enabled =
		ask && Platform.OS === "android" && (await Location.enableNetworkProviderAsync().then(() => true, () => false));
	return enabled ? null : "Para recibir pedidos, enciende la ubicación (GPS) del teléfono.";
};

/**
 * Con la app abierta; devuelve false si no hay permiso. Nunca lo pide: se llama cada vez que la app vuelve al frente,
 * y cada petición abre una actividad que la vuelve a sacar y traer (bucle que parpadea y bloquea el teléfono).
 */
export const startLocationUpdates = async (level: number) => {
	const { granted } = await Location.getForegroundPermissionsAsync();
	if (!granted) return false;
	if (FOREGROUND_ONLY) {
		openWatch?.remove();
		openWatch = await Location.watchPositionAsync({ ...(LEVELS[level] ?? LEVELS[2]), distanceInterval: 0 }, (position) => {
			void send(position).catch(() => null);
		});
		return true;
	}
	// Con servicio en primer plano (aviso fijo) no se pide el permiso de ubicación "siempre".
	await Location.startLocationUpdatesAsync(TASK, {
		...(LEVELS[level] ?? LEVELS[2]),
		distanceInterval: 0,
		// iOS: sigue con la app en segundo plano (indicador azul) y sin pausarse solo.
		showsBackgroundLocationIndicator: true,
		pausesUpdatesAutomatically: false,
		foregroundService: {
			notificationTitle: "Pedido en camino",
			notificationBody: "Coco comparte tu ubicación hasta que lo entregues.",
		},
	});
	// El primer punto del servicio tarda hasta un intervalo (30-60 s): se manda ya uno para que el cliente vea al repartidor al salir.
	void sendPreciseLocation();
	return true;
};

/** Punto preciso justo antes de confirmar la entrega (la base lo compara con el destino). No bloquea la entrega. */
export const sendPreciseLocation = async () => {
	const attempt = async () => {
		const { granted } = await Location.getForegroundPermissionsAsync();
		if (granted) await send(await currentPosition(Location.Accuracy.High));
	};
	await Promise.race([attempt().catch(() => null), new Promise((done) => setTimeout(done, 5000))]);
};
