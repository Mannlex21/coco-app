import { catalogStage } from "@coco/shared/core/catalogStage";

test("el paso que falta para que el cliente vea el catálogo", () => {
	expect(catalogStage(0, 0, 0)).toBe(0);
	expect(catalogStage(0, 0, 2)).toBe(0);
	expect(catalogStage(2, 2, 0)).toBe(1);
	expect(catalogStage(2, 2, 1)).toBe(2);
	expect(catalogStage(3, 2, 1)).toBe("done");
});
