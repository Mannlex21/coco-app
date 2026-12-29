import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { useDevNotificationFeed } from "@coco/shared/native/DevNotifications";
import { Notifications, PUSH_SUPPORTED } from "@coco/shared/native/notifications";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

import { createToneChannels, getTone, saveTone, type ToneRole } from "./useTones";

// Debe coincidir con channelId de supabase/functions/send-push.
const ANDROID_CHANNEL = "orders";

// Con la app abierta tambien se muestra el aviso. Las ofertas de repartidor suenan con su propio tono dentro de la app
// (useOfferSound de app-driver): si sonara tambien el aviso, sonarian dos veces.
Notifications.setNotificationHandler({
	handleNotification: async (notification) => ({
		shouldShowBanner: true,
		shouldShowList: true,
		shouldPlaySound: notification.request.content.data?.type !== "order_offer",
		shouldSetBadge: false,
	}),
});

export { PUSH_SUPPORTED };

// Token de este dispositivo, para borrarlo al cerrar sesion.
let currentToken: string | null = null;

const getExpoPushToken = async (): Promise<string | null> => {
	if (!PUSH_SUPPORTED) return null;
	// El simulador de iOS no recibe push. El emulador Android con Google Play si.
	if (Platform.OS === "ios" && !Device.isDevice) return null;

	if (Platform.OS === "android") {
		await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
			name: "Pedidos",
			importance: Notifications.AndroidImportance.MAX,
			vibrationPattern: [0, 300, 150, 300],
		});
	}

	let { status } = await Notifications.getPermissionsAsync();
	if (status !== "granted") {
		({ status } = await Notifications.requestPermissionsAsync());
	}
	if (status !== "granted") return null;

	const projectId =
		Constants.expoConfig?.extra?.eas?.projectId ??
		Constants.easConfig?.projectId;
	if (!projectId) {
		console.warn("Push: falta extra.eas.projectId (ejecuta `eas init`).");
		return null;
	}
	return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
};

/** Lo que viaja en `data` de cada aviso (lo arma public.send_push en la base). */
export interface PushData {
	type?: string;
	orderId?: string;
	[key: string]: unknown;
}

type PushRoute = string | { name: string; params?: Record<string, unknown> };

/**
 * Abre la pantalla de un aviso: los de un pedido van al detalle y el resto a la pantalla que
 * `routes` asigne a su `type`. Un tipo sin ruta solo abre la app.
 */
export const openFromPush = (
	navigation: { navigate: (name: string, params?: any) => void },
	data: PushData,
	routes: Record<string, PushRoute> = {},
) => {
	if (typeof data.orderId === "string") {
		return navigation.navigate("OrderDetail", { orderId: data.orderId });
	}
	// Avisos de mesa (solo llegan a la app de negocios).
	if (typeof data.accountId === "string") {
		return navigation.navigate("TableAccount", { accountId: data.accountId, businessId: data.businessId });
	}
	const route = data.type ? routes[data.type] : undefined;
	if (!route) return;
	if (typeof route === "string") navigation.navigate(route);
	else navigation.navigate(route.name, route.params);
};

/**
 * Registra el token de push del usuario con sesion y reacciona al toque de un aviso.
 * Montar una sola vez en el navegador principal (necesita Supabase y un usuario).
 *
 * Si el usuario niega el permiso o el token no se obtiene (por ejemplo, aun no hay
 * google-services.json en la compilacion), se reintenta cada vez que la app vuelve a primer plano.
 */
export const usePushNotifications = (onOpen: (data: PushData, action?: string) => void, toneRole?: ToneRole) => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((state) => state.user?.id);
	useDevNotificationFeed(userId);

	useEffect(() => {
		if (!userId) return;
		let cancelled = false;
		let registering = false;
		// Por sesión, no por proceso: otra cuenta u otro inicio de sesión sin cerrar la app vuelve a registrar.
		let registered = false;

		const register = async () => {
			// Sin token tras un cierre de sesión que falló: se registra otra vez.
			if (registering || (registered && currentToken)) return;
			registering = true;
			try {
				const token = await getExpoPushToken();
				if (!token || cancelled) return;
				const { error } = await supabase.rpc("register_push_token", {
					p_token: token,
					p_platform: Platform.OS === "ios" || Platform.OS === "web" ? Platform.OS : "android",
					p_app: useAppStore.getState().appRole ?? undefined,
				});
				if (error) throw error;
				currentToken = token;
				registered = true;
				if (toneRole) {
					await createToneChannels(toneRole);
					await setPushTone(supabase, toneRole, await getTone(toneRole));
				}
			} catch (err) {
				console.error("Error registrando push:", err);
			} finally {
				registering = false;
			}
		};

		register();
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") register();
		});
		// Confirmar la contraseña abre una sesión nueva del mismo usuario; el token debe quedar ligado a ella.
		// setTimeout: llamar a Supabase dentro de onAuthStateChange lo bloquea.
		const { data: auth } = supabase.auth.onAuthStateChange((event) => {
			if (event !== "SIGNED_IN") return;
			setTimeout(() => {
				registered = false;
				register();
			}, 0);
		});
		return () => {
			cancelled = true;
			sub.remove();
			auth.subscription.unsubscribe();
		};
	}, [supabase, userId, toneRole]);

	// Cubre el toque con la app abierta, en segundo plano y al abrirla desde cerrada.
	const response = Notifications.useLastNotificationResponse();
	useEffect(() => {
		const data = response?.notification.request.content.data;
		if (!data) return;
		onOpen(data as PushData, response.actionIdentifier);
		// Con un botón Android deja el aviso puesto.
		if (response.actionIdentifier === "accept" || response.actionIdentifier === "reject") {
			void Notifications.dismissNotificationAsync(response.notification.request.identifier);
		}
		// Solo reacciona a un toque nuevo, no a cambios de identidad del callback.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [response?.notification.request.identifier]);
};

/** Guarda el tono en el teléfono y se lo dice al servidor para este token. */
export const setPushTone = async (supabase: SupabaseClient, role: ToneRole, tone: string) => {
	if (currentToken) {
		const { error } = await supabase.rpc("set_push_tone", { p_token: currentToken, p_tone: tone });
		if (error) throw error;
	}
	await saveTone(role, tone);
};

/** Quita el token de este dispositivo; llamar antes de signOut (RLS necesita la sesion). */
export const unregisterPushToken = async (supabase: SupabaseClient) => {
	if (!currentToken) return;
	const token = currentToken;
	currentToken = null;
	const { error } = await supabase
		.from("push_tokens")
		.delete()
		.eq("token", token);
	if (error) console.error("Error quitando token de push:", error);
};
