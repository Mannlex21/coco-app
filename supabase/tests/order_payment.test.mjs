// Quién puede pagar un pedido y cuánto. Uso: node --test supabase/tests/*.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { orderCharge } from "../functions/_shared/orderPayment.ts";

const order = { client_id: "ana", kind: "business", total: "140", delivery_cost: "40", status: "pending", payment_method: "card", card_paid_at: null };

test("cobra el total del pedido, o solo la tarifa de un mandado", () => {
	assert.deepEqual(orderCharge(order, "ana"), { amount: 140, errand: false });
	assert.deepEqual(orderCharge({ ...order, kind: "errand", status: "assigned" }, "ana"), { amount: 40, errand: true });
});

test("no deja pagar lo ajeno, lo de efectivo ni lo que ya cambió de estado", () => {
	assert.equal(orderCharge(order, "beto").status, 404);
	assert.equal(orderCharge(null, "ana").status, 404);
	assert.equal(orderCharge({ ...order, payment_method: "cash" }, "ana").status, 404);
	assert.equal(orderCharge({ ...order, status: "cancelled" }, "ana").status, 409);
	assert.equal(orderCharge({ ...order, kind: "errand" }, "ana").status, 409);
	assert.deepEqual(orderCharge({ ...order, card_paid_at: "2026-01-01" }, "ana"), { paid: true });
});
