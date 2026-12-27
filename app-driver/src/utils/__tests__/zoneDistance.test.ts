// Distancia entre centros de zona (aviso de zona lejana).
import { kmBetween } from "@coco/shared/utils/maps";

describe("kmBetween", () => {
	it("mide en kilómetros en línea recta", () => {
		const tuxpan = { lat: 21.9396, lng: -105.3007 };
		expect(kmBetween(tuxpan, tuxpan)).toBe(0);
		// Un grado de latitud son unos 111 km.
		expect(kmBetween(tuxpan, { ...tuxpan, lat: tuxpan.lat + 1 })).toBeCloseTo(111.2, 0);
	});
});
