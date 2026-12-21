import { MAPBOX_TOKEN } from "@coco/shared/utils/geocoding";

/** [lng, lat], como GeoJSON y el mapa. */
export type Coordinate = [number, number];

/**
 * Ruta por calles que une los puntos en orden. Devuelve null si no se pudo (sin red, sin ruta, servicio caído):
 * quien la pide dibuja entonces la línea recta.
 */
type RouteProvider = (points: Coordinate[], signal: AbortSignal) => Promise<Coordinate[] | null>;

const path = (points: Coordinate[]) => points.map(([lng, lat]) => `${lng},${lat}`).join(";");

type DirectionsReply = { code?: string; routes?: { geometry?: { coordinates?: Coordinate[] } }[] };

const geometryOf = async (url: string, signal: AbortSignal) => {
	const response = await fetch(url, { signal });
	if (!response.ok) return null;
	const reply = (await response.json()) as DirectionsReply;
	const line = reply.routes?.[0]?.geometry?.coordinates;
	return line && line.length > 1 ? line : null;
};

/** Servidor público de OSRM (OpenStreetMap): gratis y sin llave, pero sin garantía y de uso ligero. */
const osrm: RouteProvider = (points, signal) =>
	geometryOf(`https://router.project-osrm.org/route/v1/driving/${path(points)}?overview=full&geometries=geojson`, signal);

/** Mapbox Directions: mismo formato de respuesta; cuenta contra la cuota de Mapbox (ver la regla de no pagar). */
const mapbox: RouteProvider = (points, signal) =>
	MAPBOX_TOKEN
		? geometryOf(
				`https://api.mapbox.com/directions/v5/mapbox/driving/${path(points)}?overview=full&geometries=geojson&access_token=${MAPBOX_TOKEN}`,
				signal,
		  )
		: Promise.resolve(null);

/**
 * Para cambiar de servicio basta `EXPO_PUBLIC_ROUTING_PROVIDER=mapbox` en el .env de la app y compilar de nuevo.
 * Otro servicio (GraphHopper, uno propio…) es un `RouteProvider` más aquí.
 */
const PROVIDERS: Record<string, RouteProvider> = { osrm, mapbox };
const provider = PROVIDERS[process.env.EXPO_PUBLIC_ROUTING_PROVIDER ?? "osrm"] ?? osrm;

const TIMEOUT_MS = 8000;
const cache = new Map<string, Promise<Coordinate[] | null>>();

/** La misma ruta se pide una sola vez por sesión (las pantallas se abren y cierran seguido); un fallo no se guarda. */
export const drivingRoute = (points: Coordinate[]): Promise<Coordinate[] | null> => {
	if (points.length < 2) return Promise.resolve(null);
	const key = points.map(([lng, lat]) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join("|");
	const cached = cache.get(key);
	if (cached) return cached;
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
	const request = provider(points, controller.signal)
		.catch(() => null)
		.finally(() => clearTimeout(timer));
	cache.set(key, request);
	void request.then((line) => {
		if (!line) cache.delete(key);
	});
	return request;
};
