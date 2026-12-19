import type { GeoLocation } from "@coco/shared/core/entities";

export const MAPBOX_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN ?? "";

/**
 * Ubica en México la dirección escrita, solo para enfocar el mapa. Es una búsqueda temporal (gratis hasta el tope
 * mensual): su resultado NO se puede guardar; lo que se guarda es el punto que marca la persona.
 * `isAddress`: dio con el número, no solo con la calle o la colonia.
 */
export const findAddress = async (
	query: string,
	{ near, signal }: { near?: GeoLocation | null; signal?: AbortSignal } = {},
): Promise<{ location: GeoLocation; isAddress: boolean } | null> => {
	const proximity = near ? `&proximity=${near.lng},${near.lat}` : "";
	const res = await fetch(
		`https://api.mapbox.com/search/geocode/v6/forward?q=${encodeURIComponent(query)}&country=mx&language=es&limit=1${proximity}&access_token=${MAPBOX_TOKEN}`,
		{ signal },
	);
	if (!res.ok) throw new Error(`El buscador respondió ${res.status}`);
	const feature = (await res.json()).features?.[0];
	if (!feature) return null;
	const [lng, lat] = feature.geometry.coordinates;
	return { location: { lat, lng }, isAddress: feature.properties.feature_type === "address" };
};
