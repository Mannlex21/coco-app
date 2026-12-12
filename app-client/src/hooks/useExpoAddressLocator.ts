import { useMemo } from "react";
import { Linking } from "react-native";
import * as Location from "expo-location";
import type { AddressLocator, LocateResult } from "@coco/shared/hooks/useAddressLocator";

/**
 * Localizador de direcciones con la ubicación del teléfono (expo-location). La geocodificación inversa usa el servicio
 * del sistema (Android / Apple): sin clave ni costo.
 */
const locate = async ({ ask }: { ask: boolean }): Promise<LocateResult> => {
	try {
		let permission = await Location.getForegroundPermissionsAsync();
		if (!permission.granted && permission.canAskAgain && ask) {
			permission = await Location.requestForegroundPermissionsAsync();
		}
		if (!permission.granted) return { status: "denied", canAskAgain: permission.canAskAgain };
		if (!(await Location.hasServicesEnabledAsync())) return { status: "disabled" };

		const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
		const { latitude, longitude } = position.coords;
		const [place] = await Location.reverseGeocodeAsync({ latitude, longitude });
		return {
			status: "ok",
			coords: { lat: latitude, lng: longitude },
			place: {
				postalCode: place?.postalCode,
				street: place?.street,
				streetNumber: place?.streetNumber,
				district: place?.district,
				name: place?.name,
				subregion: place?.subregion,
				city: place?.city,
				region: place?.region,
			},
		};
	} catch (err: any) {
		return { status: "error", message: err?.message ?? "No se pudo obtener tu ubicación." };
	}
};

export const useExpoAddressLocator = (): AddressLocator =>
	useMemo(() => ({ locate, openSettings: () => void Linking.openSettings() }), []);
