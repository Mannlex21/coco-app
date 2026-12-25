import { changeFor } from "../money";
import { moneyInput, parseAmount } from "@coco/shared/utils/numberInput";
import { formatCountdown } from "../countdown";
import { clampGoal, goalProgress } from "../goals";
import {
	etaMinutes,
	googleMapsUrl,
	haversineKm,
	isValidGeo,
	wazeUrl,
	whatsappUrl,
} from "../geo";

describe("geo", () => {
	it("valida ubicaciones", () => {
		expect(isValidGeo({ lat: 21.95, lng: -105.3 })).toBe(true);
		expect(isValidGeo({ lat: 0, lng: 0 })).toBe(false);
		expect(isValidGeo(null)).toBe(false);
		expect(isValidGeo({ lat: NaN, lng: 1 })).toBe(false);
	});

	it("calcula distancia haversine", () => {
		const km = haversineKm(
			{ lat: 21.95, lng: -105.3 },
			{ lat: 21.97, lng: -105.28 },
		);
		expect(km).toBeGreaterThan(2.9);
		expect(km).toBeLessThan(3.2);
		expect(haversineKm({ lat: 1, lng: 1 }, { lat: 1, lng: 1 })).toBe(0);
	});

	it("estima minutos con mínimo de 1", () => {
		expect(etaMinutes(25)).toBe(60);
		expect(etaMinutes(0)).toBe(1);
	});

	it("usa coordenadas para los mapas y texto como respaldo", () => {
		const geo = { location: { lat: 21.9, lng: -105.2 }, text: "Calle 1" };
		expect(googleMapsUrl(geo)).toContain("destination=21.9,-105.2");
		expect(wazeUrl(geo)).toContain("ll=21.9,-105.2");
		const text = { location: { lat: 0, lng: 0 }, text: "Calle 1 #2" };
		expect(googleMapsUrl(text)).toContain("query=Calle%201%20%232");
		expect(wazeUrl(text)).toContain("q=Calle%201%20%232");
	});

	it("arma el enlace de WhatsApp a 10 dígitos", () => {
		expect(whatsappUrl("311 123-4567")).toBe("https://wa.me/523111234567");
		expect(whatsappUrl("+52 311 123 4567")).toBe(
			"https://wa.me/523111234567",
		);
	});
});

describe("money", () => {
	it("calcula el cambio", () => {
		expect(changeFor(185.5, 200)).toBe(14.5);
		expect(changeFor(100, 100)).toBe(0);
		expect(changeFor(100, 50)).toBeNull();
		expect(changeFor(100, NaN)).toBeNull();
	});
});

describe("countdown y metas", () => {
	it("formatea la cuenta regresiva", () => {
		expect(formatCountdown(90_000)).toBe("1:30");
		expect(formatCountdown(5_000)).toBe("0:05");
		expect(formatCountdown(-1000)).toBe("0:00");
	});

	it("acota la meta y calcula el avance", () => {
		expect(clampGoal(0)).toBe(1);
		expect(clampGoal(99)).toBe(50);
		expect(goalProgress(4, 8)).toBe(0.5);
		expect(goalProgress(10, 8)).toBe(1);
		expect(goalProgress(1, 0)).toBe(0);
	});
});

describe("parseAmount compartido", () => {
	it("distingue miles de decimales", () => {
		expect(parseAmount("1,500")).toBe(1500);
		expect(parseAmount("1,234,567.50")).toBe(1234567.5);
		expect(parseAmount("1,000.50")).toBe(1000.5);
		expect(parseAmount("12,5")).toBe(12.5);
		expect(parseAmount("45,50")).toBe(45.5);
		expect(parseAmount(" 200 ")).toBe(200);
		expect(parseAmount("abc")).toBeNaN();
	});

	it("moneyInput conserva la coma mientras se teclea", () => {
		const type = (keys: string) => [...keys].reduce((text, key) => moneyInput(text + key), "");
		expect(parseAmount(type("1,500"))).toBe(1500);
		expect(parseAmount(type("45,50"))).toBe(45.5);
		expect(type("1,5000")).toBe("1,500");
		expect(type("12.345")).toBe("12.34");

		// Un solo separador decimal.
		expect(type("12,5.5")).toBe("12,55");
		expect(type("1,5,5")).toBe("1,55");
		expect(type("12..5")).toBe("12.5");
		expect(type("1,500.505")).toBe("1,500.50");
		expect(type("$ 999999999")).toBe("99999999");
	});
});
