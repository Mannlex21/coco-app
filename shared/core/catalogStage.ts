/**
 * Qué le falta al catálogo para que el cliente vea algo: 0 crear un producto, 1 crear una sección,
 * 2 poner productos en ella, "done" ya se ve algo (`hidden` = productos que quedaron fuera).
 */
export const catalogStage = (products: number, hidden: number, sections: number): 0 | 1 | 2 | "done" => {
	if (products === 0) return 0;
	if (hidden < products) return "done";
	return sections === 0 ? 1 : 2;
};
