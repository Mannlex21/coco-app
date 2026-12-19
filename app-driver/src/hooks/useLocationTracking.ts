import { useEffect } from "react";
import { AppState } from "react-native";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useDialog } from "@coco/shared/providers";
import { useDriverStore } from "@/hooks/useDriverStore";
import { startLocationUpdates, stopLocationUpdates } from "@/services/locationTask";

/** Comparte la ubicación solo mientras hay un pedido a domicilio en camino y el mapa está activado. */
export const useLocationTracking = () => {
	const { showDialog } = useDialog();
	const onTheWay = useDriverStore((s) => s.orders.some((o) => o.status === "in_transit" && o.fulfillment === "delivery"));
	const loaded = useDriverStore((s) => s.loaded);
	const map = usePlatformSettings("map_");
	const tracking = usePlatformSettings("tracking_");
	const level = tracking?.tracking_accuracy ?? 2;
	const active = onTheWay && map?.map_enabled === 1;
	const ready = loaded && !!map && !!tracking;

	useEffect(() => {
		if (!ready) return;
		if (!active) {
			void stopLocationUpdates().catch(() => null);
			return;
		}
		let warned = false;
		const start = () =>
			startLocationUpdates(level)
				.then((granted) => {
					if (granted || warned) return;
					warned = true;
					showDialog({
						title: "Sin permiso de ubicación",
						message: "El cliente no podrá ver por dónde vas. Actívalo en los ajustes del teléfono.",
						intent: "error",
					});
				})
				.catch((err) => console.error("No se pudo compartir la ubicación:", err));
		void start();
		// Android solo deja iniciar el servicio con la app abierta: se reintenta al volver a ella.
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") void start();
		});
		return () => sub.remove();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ready, active, level]);
};
