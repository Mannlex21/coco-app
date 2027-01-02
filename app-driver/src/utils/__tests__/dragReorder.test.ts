import { dragShift, dragTarget } from "@coco/shared/core/reorder";

test("arrastre en una columna: redondea al renglón y no se sale", () => {
	expect(dragTarget(0, 0, 70, 300, 60, 1, 4)).toBe(1);
	expect(dragTarget(2, 0, -500, 300, 60, 1, 4)).toBe(0);
	expect(dragTarget(1, 900, 500, 300, 60, 1, 4)).toBe(3);
});

test("arrastre en dos columnas", () => {
	expect(dragTarget(0, 300, 0, 300, 60, 2, 4)).toBe(1);
	expect(dragTarget(0, 0, 60, 300, 60, 2, 4)).toBe(2);
	expect(dragShift(1, 0, 2, 2)).toEqual({ columns: -1, rows: 0 });
	expect(dragShift(2, 0, 2, 2)).toEqual({ columns: 1, rows: -1 });
	expect(dragShift(3, 0, 2, 2)).toEqual({ columns: 0, rows: 0 });
});
