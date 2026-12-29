import { useMemo } from "react";
import { Linking, Platform } from "react-native";
import * as Location from "expo-location";
import { currentPosition } from "@coco/shared/utils/location";
import type { AddressLocator, LocateResult } from "@coco/shared/hooks/useAddressLocator";

/**
 * Localizador de direcciones con la ubicación del teléfono (expo-location). La geocodificación inversa usa el servicio
 * del sistema (Android / Apple): sin clave ni costo.
 */
const LOCATE_TIMEOUT_MS = 20000;

/** Sin respuesta del GPS o de la geocodificación en `ms`, falla para que el botón no se quede cargando. */
const withTimeout = <T>(work: Promise<T>, ms: number): Promise<T> =>
	new Promise<T>((resolve, reject) => {
		const timer = setTimeout(
			() => reject(new Error("Tardó demasiado en obtener tu ubicación. Inténtalo de nuevo o llena los campos a mano.")),
			ms,
		);
		work.then(
			(value) => {
				clearTimeout(timer);
				resolve(value);
			},
			(err) => {
				clearTimeout(timer);
				reject(err);
			},
		);
	});

const locate = async ({ ask }: { ask: boolean }): Promise<LocateResult> => {
	try {
		let permission = await Location.getForegroundPermissionsAsync();
		if (!permission.granted && permission.canAskAgain && ask) {
			permission = await Location.requestForegroundPermissionsAsync();
		}
		if (!permission.granted) return { status: "denied", canAskAgain: permission.canAskAgain };
		if (!(await Location.hasServicesEnabledAsync())) return { status: "disabled" };

		const { latitude, longitude, place } = await withTimeout(
			(async () => {
				const position = await currentPosition(Location.Accuracy.Balanced);
				const { latitude, longitude } = position.coords;
				// Web no tiene geocodificación inversa: se guarda el punto y los campos se llenan a mano.
				const [found] = Platform.OS === "web" ? [] : await Location.reverseGeocodeAsync({ latitude, longitude });
				return { latitude, longitude, place: found };
			})(),
			LOCATE_TIMEOUT_MS,
		);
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
	useMemo(() => ({ locate, openSettings: () => void (Platform.OS !== "web" && Linking.openSettings()) }), []);
