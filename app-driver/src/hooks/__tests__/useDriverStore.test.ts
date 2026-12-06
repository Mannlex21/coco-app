import {
	isActive,
	isFinished,
	isOffer,
	useDriverStore,
	type DriverOrder,
} from "../useDriverStore";

const make = (over: Partial<DriverOrder>): DriverOrder => ({
	id: "o1",
	businessId: "b1",
	status: "accepted",
	clientId: "",
	clientName: "",
	clientPhone: "",
	items: [],
	offeredCount: 0,
	deliveryAddress: "",
	subtotal: 100,
	deliveryCost: 20,
	platformFee: 0,
	total: 120,
	paymentStatus: "pending",
	createdAt: new Date("2026-12-06T10:00:00Z"),
	updatedAt: new Date("2026-12-06T10:00:00Z"),
	businessName: "Taquería",
	businessAddress: "",
	businessPhone: "",
	...over,
});

beforeEach(() => useDriverStore.getState().reset());

describe("derivados de pedido", () => {
	it("distingue oferta, en curso y terminado", () => {
		expect(isOffer(make({}))).toBe(true);
		expect(isOffer(make({ driverId: "d1" }))).toBe(false);
		expect(isActive(make({ status: "assigned", driverId: "d1" }))).toBe(true);
		expect(isActive(make({ status: "in_transit", driverId: "d1" }))).toBe(true);
		expect(isFinished(make({ status: "delivered" }))).toBe(true);
		expect(isFinished(make({ status: "cancelled" }))).toBe(true);
		expect(isFinished(make({ status: "assigned", driverId: "d1" }))).toBe(false);
	});
});

describe("store", () => {
	it("ordena del más nuevo al más viejo y reemplaza por id", () => {
		const s = useDriverStore.getState();
		s.upsertOrder(make({ id: "a", createdAt: new Date("2026-12-06T09:00:00Z") }));
		s.upsertOrder(make({ id: "b", createdAt: new Date("2026-12-06T11:00:00Z") }));
		s.upsertOrder(make({ id: "a", createdAt: new Date("2026-12-06T09:00:00Z"), total: 999 }));
		const ids = useDriverStore.getState().orders.map((o) => o.id);
		expect(ids).toEqual(["b", "a"]);
		expect(useDriverStore.getState().orders[1].total).toBe(999);
	});

	it("appendOrders no duplica pedidos existentes", () => {
		const s = useDriverStore.getState();
		s.setOrders([make({ id: "a" })]);
		s.appendOrders([make({ id: "a", total: 1 }), make({ id: "b" })]);
		const orders = useDriverStore.getState().orders;
		expect(orders.map((o) => o.id).sort()).toEqual(["a", "b"]);
		expect(orders.find((o) => o.id === "a")?.total).toBe(120);
	});

	it("expireOffers quita solo ofertas vencidas", () => {
		const now = Date.parse("2026-12-06T12:00:00Z");
		const s = useDriverStore.getState();
		s.setOrders([
			make({ id: "vencida", offerExpiresAt: new Date(now - 1000) }),
			make({ id: "vigente", offerExpiresAt: new Date(now + 60_000) }),
			make({ id: "mia", status: "assigned", driverId: "d1", offerExpiresAt: new Date(now - 1000) }),
		]);
		s.expireOffers(now);
		const ids = useDriverStore.getState().orders.map((o) => o.id).sort();
		expect(ids).toEqual(["mia", "vigente"]);
	});

	it("reset deja el estado inicial", () => {
		const s = useDriverStore.getState();
		s.setAvailability(true, true);
		s.setOrders([make({})]);
		s.reset();
		const after = useDriverStore.getState();
		expect(after.orders).toHaveLength(0);
		expect(after.isOnline).toBe(false);
	});
});
