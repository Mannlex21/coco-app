import { businessList } from "@coco/shared/utils/businessLimit";

const list = ["Delta", "Álamo", "Cero", "Beta"].map((name) => ({ id: name, name }));
const names = (rows: { name: string }[]) => rows.map((b) => b.name);

describe("businessList", () => {
	it("completa: por nombre, con acentos en su lugar", () => {
		expect(names(businessList(list))).toEqual(["Álamo", "Beta", "Cero", "Delta"]);
	});
	it("en Perfil: tres, con el activo primero aunque quede fuera por nombre", () => {
		expect(names(businessList(list, "Delta", true))).toEqual(["Delta", "Álamo", "Beta"]);
	});
	it("con tres o menos no cambia el orden por el activo", () => {
		expect(names(businessList(list.slice(0, 3), "Delta", true))).toEqual(["Álamo", "Cero", "Delta"]);
	});
});
