// Avisos de RevenueCat que mueven el saldo para anuncios. Uso: node --test supabase/tests/*.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { storeEvent } from "../functions/revenuecat-webhook/event.ts";

const business = "0b9f6c1e-1111-4222-8333-944455556666";
const event = (over) => ({
	event: { type: "NON_RENEWING_PURCHASE", app_user_id: business, product_id: "saldo_200", transaction_id: "T1", environment: "PRODUCTION", ...over },
});

test("abona el monto del paquete y marca el reembolso", () => {
	assert.deepEqual(storeEvent(event(), false), { business, type: "purchase", transaction: "T1", amount: 200 });
	assert.deepEqual(storeEvent(event({ type: "CANCELLATION" }), false), { business, type: "refund", transaction: "T1", amount: null });
});

test("no mueve saldo con compras de prueba, otros productos o usuarios que no son un negocio", () => {
	assert.equal(storeEvent(event({ environment: "SANDBOX" }), false), null);
	assert.equal(storeEvent(event({ environment: "SANDBOX" }), true).amount, 200);
	assert.equal(storeEvent(event({ environment: undefined }), true), null);
	assert.equal(storeEvent(event({ product_id: "otro_100" }), false), null);
	assert.equal(storeEvent(event({ product_id: "saldo_100x" }), false), null);
	assert.equal(storeEvent(event({ app_user_id: "$RCAnonymousID:abc" }), false), null);
	assert.equal(storeEvent(event({ transaction_id: "" }), false), null);
	assert.equal(storeEvent(event({ type: "TRANSFER" }), false), null);
	assert.equal(storeEvent({}, false), null);
});
