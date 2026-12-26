// Reintento de un pedido (shared): no dar por enviado lo de ahora si llegó lo de antes.
import { changedSinceSent, rememberSent } from "@coco/shared/utils/previousOrder";

const order = { cart: [{ productId: "a", quantity: 1 }], notes: "" };

describe("changedSinceSent", () => {
	it("el primer envío y el reintento idéntico no cambian nada", () => {
		expect(changedSinceSent("1", order)).toBe(false);
		rememberSent("1", order);
		expect(changedSinceSent("1", { ...order })).toBe(false);
	});

	it("agregar un producto o una nota es otro envío", () => {
		rememberSent("2", order);
		expect(changedSinceSent("2", { ...order, cart: [...order.cart, { productId: "b", quantity: 1 }] })).toBe(true);
		expect(changedSinceSent("2", { ...order, notes: "sin cebolla" })).toBe(true);
	});
});
