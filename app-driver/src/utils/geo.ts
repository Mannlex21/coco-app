import type { GeoLocation } from "@coco/shared/core/entities";


// Velocidad media supuesta para estimar tiempos en moto por el pueblo.
export const AVERAGE_SPEED_KMH = 25;

/** Distancia en línea recta, en km (haversine). */
export const haversineKm = (a: GeoLocation, b: GeoLocation) => {
	const rad = (d: number) => (d * Math.PI) / 180;
	const dLat = rad(b.lat - a.lat);
	const dLng = rad(b.lng - a.lng);
	const h =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
	return 6371 * 2 * Math.asin(Math.sqrt(h));
};

/** Minutos estimados para recorrer `km` a la velocidad media (mínimo 1). */
export const etaMinutes = (km: number) =>
	Math.max(1, Math.round((km / AVERAGE_SPEED_KMH) * 60));

export {
	appleMapsUrl,
	geoUrl,
	googleMapsUrl,
	isValidGeo,
	wazeUrl,
	whatsappUrl,
	type MapTarget,
} from "@coco/shared/utils/maps";
