import { amountToCollect, canPrepay, isErrand, orderTitle } from "@/utils/orderUi";
import {
	isActive,
	isFinished,
	isOffer,
	useDriverStore,
	type DriverOrder,
} from "../useDriverStore";

const make = (over: Partial<DriverOrder>): DriverOrder => ({
	id: "o1",
	kind: "business",
	fulfillment: "delivery",
	depositAmount: 0,
	noShow: false,
	pinRequired: true,
	totalIsEstimate: false,
	businessId: "b1",
	status: "accepted",
	clientId: "",
	clientName: "",
	clientPhone: "",
	items: [],
	offeredCount: 0,
	deliveryAddress: "",
	subtotal: 100,
	stampDiscount: 0,
	deliveryCost: 20,
	driverFee: 20,
	driverFeeExtra: 0,
	paymentMethod: "cash",
	freeShipping: false,
	shippingCredit: 0,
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
		s.setOrders([make({ id: "a" })], true);
		s.appendOrders([make({ id: "a", total: 1 }), make({ id: "b" })]);
		const orders = useDriverStore.getState().orders;
		expect(orders.map((o) => o.id).sort()).toEqual(["a", "b"]);
		expect(orders.find((o) => o.id === "a")?.total).toBe(120);
	});

	it("recargar la primera página no borra el historial ya bajado", () => {
		const done = (id: string, hour: number) =>
			make({ id, status: "delivered", createdAt: new Date(Date.UTC(2026, 11, 6, hour)) });
		const s = useDriverStore.getState();
		s.setOrders([done("c", 11), done("b", 10)], false);
		s.appendOrders([done("a", 9)]);
		s.setHistoryDone(true);

		// Llega una entrega nueva: la página ya no alcanza a "b".
		s.setOrders([done("d", 12), done("c", 11)], false);
		expect(useDriverStore.getState().orders.map((o) => o.id)).toEqual(["d", "c", "b", "a"]);
		expect(useDriverStore.getState().historyDone).toBe(true);

		// Si la página trae todo el historial, manda la base.
		s.setOrders([done("d", 12)], true);
		expect(useDriverStore.getState().orders.map((o) => o.id)).toEqual(["d"]);
	});

	it("expireOffers quita solo ofertas vencidas", () => {
		const now = Date.parse("2026-12-06T12:00:00Z");
		const s = useDriverStore.getState();
		s.setOrders([
			make({ id: "vencida", offerExpiresAt: new Date(now - 1000) }),
			make({ id: "vigente", offerExpiresAt: new Date(now + 60_000) }),
			make({ id: "mia", status: "assigned", driverId: "d1", offerExpiresAt: new Date(now - 1000) }),
		], true);
		s.expireOffers(now);
		const ids = useDriverStore.getState().orders.map((o) => o.id).sort();
		expect(ids).toEqual(["mia", "vigente"]);
	});

	it("reset deja el estado inicial", () => {
		const s = useDriverStore.getState();
		s.setAvailability(true, true);
		s.setOrders([make({})], true);
		s.reset();
		const after = useDriverStore.getState();
		expect(after.orders).toHaveLength(0);
		expect(after.isOnline).toBe(false);
	});
});

describe("mandados", () => {
	const errand = (over: Partial<DriverOrder> = {}) =>
		make({
			kind: "errand",
			businessId: "",
			businessName: "Mandado",
			errandType: "with_wait",
			errandPayment: "driver_advances",
			subtotal: 200,
			deliveryCost: 50,
			total: 250,
			...over,
		});

	it("distingue mandados y los titula por tipo", () => {
		expect(isErrand(errand())).toBe(true);
		expect(isErrand(make({}))).toBe(false);
		expect(orderTitle(errand(), (id) => `tipo ${id}`)).toBe("tipo with_wait");
		expect(orderTitle(make({}))).toBe("Taquería");
	});

	it("calcula cuánto cobrar al entregar", () => {
		// El repartidor adelanta: cobra dinero + tarifa.
		expect(amountToCollect(errand())).toBe(250);
		// Pasó por el dinero antes: ya lo tiene, solo cobra la tarifa.
		expect(amountToCollect(errand({ errandPayment: "driver_picks_up" }))).toBe(50);
		// Sin dinero de por medio: todo es tarifa.
		expect(
			amountToCollect(errand({ errandPayment: "driver_picks_up", subtotal: 0, total: 50 })),
		).toBe(50);
		// Pedido de negocio: el total.
		expect(amountToCollect(make({ total: 120 }))).toBe(120);
		expect(amountToCollect(make({ total: 120, paymentMethod: "card" }))).toBe(0);
		// Mandado con tarjeta: la tarifa ya está pagada, las compras se cobran en efectivo.
		expect(amountToCollect(errand({ paymentMethod: "card", cardAmount: 50 }))).toBe(200);
		expect(amountToCollect(errand({ paymentMethod: "card", cardAmount: 50, errandPayment: "driver_picks_up" }))).toBe(0);
	});
});

test("«Yo lo pago»: solo un independiente con pedido en efectivo que aún no recoge", () => {
	const order = make({
		status: "assigned",
		fulfillment: "delivery",
		paymentMethod: "cash",
		driverType: "independent",
		total: 120,
		driverFee: 30,
	});
	expect(canPrepay(order)).toBe(true);
	expect(canPrepay({ ...order, status: "in_transit" })).toBe(false);
	expect(canPrepay({ ...order, driverType: "business" })).toBe(false);
	expect(canPrepay({ ...order, paymentMethod: "card" })).toBe(false);
	expect(canPrepay({ ...order, cashHandedAt: new Date() })).toBe(false);
});
