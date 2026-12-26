// Reintento de un pedido (shared): no dar por enviado lo de ahora si llegó lo de antes.
import { sameOrderChoices } from "@coco/shared/utils/previousOrder";

const sent = { fulfillment: "delivery", paymentMethod: "cash", addressId: "a", at: "2026-12-26T18:00:00+00:00" };

describe("sameOrderChoices", () => {
	it("la misma fecha en otro formato sigue siendo la misma", () => {
		expect(sameOrderChoices(sent, { ...sent, at: new Date("2026-12-26T18:00:00Z") })).toBe(true);
	});

	it("cambiar entrega, pago, dirección, lugar o fecha es otro pedido", () => {
		for (const change of [{ fulfillment: "pickup" }, { paymentMethod: "card" }, { addressId: "b" }, { place: "at_client" }, { at: null }]) {
			expect(sameOrderChoices(sent, { ...sent, ...change })).toBe(false);
		}
	});
});
