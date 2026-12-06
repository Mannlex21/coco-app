import { useEffect } from "react";
import { Platform } from "react-native";
import * as Device from "expo-device";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

// Debe coincidir con channelId de supabase/functions/send-push.
const ANDROID_CHANNEL = "orders";

// Con la app abierta tambien se muestra el aviso.
Notifications.setNotificationHandler({
	handleNotification: async () => ({
		shouldShowBanner: true,
		shouldShowList: true,
		shouldPlaySound: true,
		shouldSetBadge: false,
	}),
});

// Token de este dispositivo, para borrarlo al cerrar sesion.
let currentToken: string | null = null;

const getExpoPushToken = async (): Promise<string | null> => {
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

/**
 * Registra el token de push del usuario con sesion y abre el pedido al tocar un aviso.
 * Montar una sola vez en el navegador principal (necesita Supabase y un usuario).
 * `onOpenOrder` recibe el orderId que viaja en `data` de la notificacion.
 */
export const usePushNotifications = (
	onOpenOrder: (orderId: string) => void,
) => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((state) => state.user?.id);

	useEffect(() => {
		if (!userId) return;
		let cancelled = false;

		(async () => {
			try {
				const token = await getExpoPushToken();
				if (!token || cancelled) return;
				currentToken = token;
				const { error } = await supabase.rpc("register_push_token", {
					p_token: token,
					p_platform: Platform.OS === "ios" ? "ios" : "android",
				});
				if (error) throw error;
			} catch (err) {
				console.error("Error registrando push:", err);
			}
		})();

		return () => {
			cancelled = true;
		};
	}, [supabase, userId]);

	// Cubre el toque con la app abierta, en segundo plano y al abrirla desde cerrada.
	const response = Notifications.useLastNotificationResponse();
	const orderId = response?.notification.request.content.data?.orderId;
	useEffect(() => {
		if (typeof orderId === "string") onOpenOrder(orderId);
		// Solo reacciona a un toque nuevo, no a cambios de identidad del callback.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [response?.notification.request.identifier]);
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
