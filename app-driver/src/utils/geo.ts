import type { GeoLocation } from "@coco/shared/core/entities";

// Velocidad media supuesta para estimar tiempos en moto por el pueblo.
export const AVERAGE_SPEED_KMH = 25;

/** Una ubicación sirve si trae lat/lng numéricos y no es (0,0), que es el valor "vacío". */
export const isValidGeo = (
	geo: Partial<GeoLocation> | null | undefined,
): geo is GeoLocation =>
	!!geo &&
	typeof geo.lat === "number" &&
	typeof geo.lng === "number" &&
	Number.isFinite(geo.lat) &&
	Number.isFinite(geo.lng) &&
	!(geo.lat === 0 && geo.lng === 0);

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

/**
 * Destino para abrir en una app de mapas: coordenadas si las hay (más exactas) y, si no,
 * la dirección en texto.
 */
export interface MapTarget {
	location?: Partial<GeoLocation> | null;
	text?: string;
}

export const googleMapsUrl = ({ location, text }: MapTarget) =>
	isValidGeo(location)
		? `https://www.google.com/maps/dir/?api=1&destination=${location.lat},${location.lng}`
		: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text ?? "")}`;

export const wazeUrl = ({ location, text }: MapTarget) =>
	isValidGeo(location)
		? `https://waze.com/ul?ll=${location.lat},${location.lng}&navigate=yes`
		: `https://waze.com/ul?q=${encodeURIComponent(text ?? "")}&navigate=yes`;

export const appleMapsUrl = ({ location, text }: MapTarget) =>
	isValidGeo(location)
		? `https://maps.apple.com/?daddr=${location.lat},${location.lng}`
		: `https://maps.apple.com/?q=${encodeURIComponent(text ?? "")}`;

/** Esquema `geo:` de Android: el sistema deja elegir entre todas las apps de mapas instaladas. */
export const geoUrl = ({ location, text }: MapTarget) =>
	isValidGeo(location)
		? `geo:0,0?q=${location.lat},${location.lng}`
		: `geo:0,0?q=${encodeURIComponent(text ?? "")}`;

/** WhatsApp para un teléfono de México a 10 dígitos (acepta espacios o guiones). */
export const whatsappUrl = (phone: string) => {
	const digits = phone.replace(/\D/g, "");
	const national = digits.length > 10 ? digits.slice(-10) : digits;
	return `https://wa.me/52${national}`;
};
