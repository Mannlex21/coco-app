import { useCallback, useState } from "react";
import * as Location from "expo-location";
import { currentPosition } from "@coco/shared/utils/location";
import type { GeoLocation } from "@coco/shared/core/entities";

/**
 * Ubicación GPS del repartidor, pedida solo cuando la necesita (no hay seguimiento continuo).
 * Devuelve null si niega el permiso o el GPS no responde.
 */
export const useMyLocation = () => {
	const [location, setLocation] = useState<GeoLocation | null>(null);

	const locate = useCallback(async () => {
		try {
			const { status } = await Location.requestForegroundPermissionsAsync();
			if (status !== "granted") return null;
			const pos = await currentPosition(Location.Accuracy.Balanced);
			const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
			setLocation(here);
			return here;
		} catch {
			return null;
		}
	}, []);

	return { location, locate };
};
