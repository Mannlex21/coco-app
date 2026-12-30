import { amountChips, measuredLine, priceFactor, roundMoney, stepsForAmount, stepsForMoney } from "@coco/shared/core/productOptions";

test("un renglón por peso suma sus pasos con el paso del nombre", () => {
	expect(measuredLine("Bistec de res (50 g)", 11, "kg")).toEqual({ amount: "550 g", name: "Bistec de res" });
	expect(measuredLine("Arrachera · Marinada (250 g)", 5, "kg")).toEqual({ amount: "1.25 kg", name: "Arrachera · Marinada" });
	expect(measuredLine("Vitropiso (1 m)", 3, "m")).toEqual({ amount: "3 m", name: "Vitropiso" });
});

test("una pieza con peso en el nombre no se suma", () => {
	expect(measuredLine("Salsa (250 g)", 2, "piece")).toBeUndefined();
	expect(measuredLine("Salsa (250 g)", 2, undefined)).toBeUndefined();
	expect(measuredLine("Aceite (1 l)", 2, "kg")).toBeUndefined();
});

test("por cantidad va al paso más cercano; por dinero nunca cobra de más", () => {
	expect(stepsForAmount(750, "kg", 0.05)).toBe(15);
	expect(stepsForAmount(20, "kg", 0.05)).toBe(0);
	const total = (n: number) => 9 * n;
	expect(stepsForMoney(100, total, 999)).toBe(11);
	expect(stepsForMoney(99, total, 999)).toBe(11);
	expect(stepsForMoney(8, total, 999)).toBe(0);
	expect(stepsForMoney(1000, total, 20)).toBe(20);
});

test("precio por kilo y de vuelta sin moverse", () => {
	for (const [stored, step] of [[9.15, 0.05], [95, 0.25], [16, 0.5], [0.35, 0.03]] as const) {
		const perUnit = roundMoney(stored / priceFactor("kg", step));
		expect(roundMoney(perUnit * priceFactor("kg", step))).toBe(stored);
	}
	expect(priceFactor("m", 1)).toBe(1);
	expect(priceFactor("piece", 0.5)).toBe(1);
});

test("atajos en pasos exactos", () => {
	expect(amountChips("kg", 0.05)).toEqual([250, 500, 1000]);
	expect(amountChips("kg", 0.1)).toEqual([500, 1000]);
	expect(amountChips("l", 1)).toEqual([1, 2, 5]);
});
