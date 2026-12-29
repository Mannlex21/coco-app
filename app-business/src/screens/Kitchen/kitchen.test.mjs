// node app-business/src/screens/Kitchen/kitchen.test.mjs  (Node 23.6+, importa el .ts tal cual)
import assert from "node:assert/strict";
import { codeFromQr, codeFromStaffLink, minutesSince, nextState, orderLabel, pendingCount, pendingIds, qrText, staffLink, totalsToPrepare, waitTone } from "./kitchen.ts";

const item = (name, quantity, extra = {}) => ({ id: name, name, quantity, modifiers: [], section: null, state: null, ...extra });
const order = (id, items, extra = {}) => ({ id, fulfillment: "delivery", done: false, cancelled: false, items, ...extra });

assert.equal(codeFromQr(qrText("K7M4QX")), "K7M4QX");
assert.equal(codeFromQr("https://ejemplo.mx/K7M4QX"), null);
assert.deepEqual([null, "prep", "ready"].map(nextState), ["prep", "ready", ""]);
assert.equal(orderLabel(order("abcdef12-0000", [])), "Envío #ABCDEF");
assert.equal(minutesSince("2026-01-01T00:00:00Z", Date.parse("2026-01-01T00:12:59Z")), 12);
assert.equal(minutesSince("2026-01-01T00:00:00Z", Date.parse("2025-12-31T23:59:00Z")), 0);
assert.deepEqual([0, 9, 10, 19, 20].map((m) => waitTone(m, 10, 20)), ["ok", "ok", "warn", "warn", "late"]);

const orders = [
	order("1", [item("Torta", 2), item("Agua", 1, { state: "ready" })]),
	order("2", [item("Torta", 1), item("Torta", 1, { modifiers: ["Sin cebolla"] })]),
	order("3", [item("Torta", 9)], { done: true }),
	order("4", [item("Torta", 9)], { cancelled: true }),
];
assert.deepEqual(totalsToPrepare(orders), [{ name: "Torta", quantity: 3 }, { name: "Torta (Sin cebolla)", quantity: 1 }]);
assert.deepEqual(pendingIds(orders), ["1", "2"]);
assert.equal(pendingCount(orders), 2);
const table = order("m", [item("Flan", 1), item("Té", 1, { removed: true })], { fulfillment: "table", table: 7 });
assert.equal(orderLabel(table), "Mesa 7");
assert.deepEqual(pendingIds([table]), ["Flan"], "en mesas suena por platillo");
assert.deepEqual(totalsToPrepare([table]), [{ name: "Flan", quantity: 1 }]);
assert.equal(codeFromStaffLink(staffLink("K7M4QX")), "K7M4QX");
assert.equal(codeFromStaffLink("https://otro.mx/link?c=K7M4QX"), null);
console.log("OK cocina (lógica)");
