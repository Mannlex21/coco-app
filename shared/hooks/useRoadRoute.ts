import { useEffect, useState } from "react";
import { drivingRoute, type Coordinate } from "@coco/shared/utils/routing";

/**
 * Línea por calles entre los puntos. Mientras llega (o si no se pudo) devuelve los mismos puntos: la línea recta.
 * `enabled` en false no pide nada.
 */
export const useRoadRoute = (points: Coordinate[], enabled = true) => {
	const key = points.map(([lng, lat]) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join("|");
	const [road, setRoad] = useState<{ key: string; line: Coordinate[] } | null>(null);

	useEffect(() => {
		if (!enabled || points.length < 2) return;
		let current = true;
		void drivingRoute(points).then((line) => {
			if (current && line) setRoad({ key, line });
		});
		return () => {
			current = false;
		};
		// `key` resume el contenido de `points`.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [key, enabled]);

	return road?.key === key ? road.line : points;
};
