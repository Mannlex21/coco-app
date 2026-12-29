import { Platform } from "react-native";
import * as Device from "expo-device";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useIsOwner } from "@coco/shared/hooks/useStaffAccess";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import { kitchenClient } from "./kitchenApi";
import type { KitchenFeed } from "./kitchen";
import { readPairing, savePairing, type Pairing } from "./pairing";

/**
 * Abre la cocina en este aparato. El dueño la vincula de una vez (cuenta como una de sus pantallas); un empleado ve
 * el código para que el dueño lo escanee.
 */
export const useOpenKitchen = (navigation: { navigate: (name: string) => void }) => {
	const supabase = useSupabaseContext();
	const business = useAppStore((s) => s.activeBusiness);
	const owner = useIsOwner();
	const { showDialog } = useDialog();

	return async () => {
		if (!owner || !business) return navigation.navigate("Kitchen");
		try {
			const saved = await readPairing();
			const feed = saved ? ((await kitchenClient.rpc("kitchen_feed", { p_token: saved.token })).data as unknown as KitchenFeed | null) : null;
			if (!(saved?.businessId === business.id && feed?.state === "ok")) {
				const created = await kitchenClient.rpc("kitchen_screen_new");
				if (created.error) throw new Error(created.error.message);
				const pairing = created.data as unknown as Pairing;
				const name = Platform.OS === "web" ? "Navegador" : (Device.modelName ?? "Este aparato");
				const linked = await supabase.rpc("kitchen_screen_link", { p_code: pairing.code, p_business: business.id, p_name: name });
				if (linked.error) throw new Error(linked.error.message);
				await savePairing({ ...pairing, businessId: business.id });
			}
			navigation.navigate("Kitchen");
		} catch (e) {
			showDialog({
				title: "No se pudo abrir la cocina",
				message: friendlyMessage(e instanceof Error ? e.message : "", "Inténtalo de nuevo."),
				intent: "error",
			});
		}
	};
};
