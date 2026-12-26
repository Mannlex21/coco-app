// Guardado del catálogo (shared): no pisar las ventas ni repetir variantes.
import { matchVariantIds, stockToSave } from "@coco/shared/core/productOptions";

describe("stockToSave", () => {
	it("no manda el inventario que no cambió", () => {
		expect(stockToSave(10, 10)).toBeUndefined();
		expect(stockToSave(null, null)).toBeUndefined();
	});

	it("manda lo que cambió y lo de un producto nuevo", () => {
		expect(stockToSave(15, 10)).toBe(15);
		expect(stockToSave(null, 10)).toBeNull();
		expect(stockToSave(5, undefined)).toBe(5);
	});
});

describe("matchVariantIds", () => {
	const saved = [{ id: "1", value1: "Chica", value2: null }];

	it("reconoce la variante que quedó guardada en un intento fallido", () => {
		expect(matchVariantIds([{ value1: "Chica" }, { value1: "Grande" }], saved).map((v) => v.id)).toEqual(["1", undefined]);
	});

	it("no reutiliza el id que ya trae otra variante", () => {
		expect(matchVariantIds([{ id: "1", value1: "Mini" }, { value1: "Chica" }], saved).map((v) => v.id)).toEqual(["1", undefined]);
	});
});
