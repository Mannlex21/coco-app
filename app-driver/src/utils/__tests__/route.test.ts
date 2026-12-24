import { buildRoute, isOnRoute } from "../route";
import type { DriverOrder } from "@/hooks/useDriverStore";

const at = (lat: number) => ({ lat, lng: -97 });

const order = (id: string, over: Partial<DriverOrder> = {}) =>
	({
		id,
		kind: "business",
		fulfillment: "delivery",
		status: "assigned",
		paymentMethod: "card",
		paymentStatus: "pending",
		driverType: "independent",
		total: 100,
		driverFee: 30,
		createdAt: new Date(2026, 0, id === "a" ? 1 : 2),
		businessAddress: "",
		deliveryAddress: "",
		...over,
	}) as DriverOrder;

const steps = (orders: DriverOrder[], from?: { lat: number; lng: number }) =>
	buildRoute(orders, from).map((s) => `${s.orderId}:${s.type}`);

test("recoge antes de entregar, aunque el cliente quede más cerca", () => {
	const a = order("a", { businessLocation: at(21), deliveryLocation: at(20.01) });
	expect(steps([a], at(20))).toEqual(["a:pickup", "a:delivery"]);
});

test("intercala dos pedidos por cercanía", () => {
	const a = order("a", { businessLocation: at(20.1), deliveryLocation: at(20.4) });
	const b = order("b", { businessLocation: at(20.2), deliveryLocation: at(20.3) });
	expect(steps([b, a], at(20))).toEqual(["a:pickup", "b:pickup", "b:delivery", "a:delivery"]);
});

test("efectivo: regresa al negocio salvo que ya se haya pagado por adelantado", () => {
	const a = order("a", { paymentMethod: "cash" });
	expect(steps([a])).toEqual(["a:pickup", "a:delivery", "a:return"]);
	expect(steps([{ ...a, cashHandedAt: new Date() }])).toEqual(["a:pickup", "a:delivery"]);
	expect(steps([{ ...a, status: "delivered", paymentStatus: "paid" }])).toEqual(["a:return"]);
});

test("los mandados y los pedidos terminados no entran", () => {
	expect(isOnRoute(order("a", { kind: "errand" }))).toBe(false);
	expect(isOnRoute(order("a", { status: "delivered" }))).toBe(false);
	expect(isOnRoute(order("a", { status: "cancelled" }))).toBe(false);
});
