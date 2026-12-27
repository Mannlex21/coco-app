import type { GeoLocation } from "@coco/shared/core/entities";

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

/** Kilómetros en línea recta (haversine). */
export const kmBetween = (a: GeoLocation, b: GeoLocation) => {
	const rad = Math.PI / 180;
	const h =
		Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
		Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
	return 12742 * Math.asin(Math.sqrt(h));
};
