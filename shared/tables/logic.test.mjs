// node shared/tables/logic.test.mjs  (Node 23.6+, importa el .ts tal cual)
import assert from "node:assert/strict";
import { addLine, change, lineKey, linesCount, linesTotal, money, setQuantity, tableState, toItems } from "./logic.ts";

const line = (extra = {}) => ({ productId: "p", variantId: null, name: "Torta", note: "", modifiers: [], quantity: 1, unitPrice: 30, max: 5, ...extra });

let lines = addLine([], line());
lines = addLine(lines, line({ quantity: 2 }));
assert.equal(lines.length, 1);
assert.equal(lines[0].quantity, 3);
lines = addLine(lines, line({ note: "sin chile" }));
assert.equal(lines.length, 2);
assert.equal(linesCount(lines), 4);
assert.equal(linesTotal(lines), 120);
assert.equal(addLine(lines, line({ quantity: 9 }))[0].quantity, 5, "no pasa del máximo");
assert.equal(setQuantity(lines, lineKey(line()), 0).length, 1);
assert.deepEqual(toItems([line({ modifiers: [{ name: "Queso", groupId: "g", price: 5 }] })])[0], {
	product_id: "p", variant_id: null, quantity: 1, note: "", modifiers: [{ name: "Queso", group: "g" }],
});

const account = { pending_client: 0, ready: 0, bill_requested: false, in_kitchen: 0 };
assert.equal(tableState(null), "free");
assert.equal(tableState(account), "busy");
assert.equal(tableState({ ...account, in_kitchen: 1, ready: 1 }), "ready");
assert.equal(tableState({ ...account, ready: 1, pending_client: 1 }), "confirm");

assert.equal(change(88, 100), 12);
assert.equal(change(88, 80), null);
assert.equal(change(88, NaN), null);
assert.equal(money(12.5), "$12.50");
{
	const { signsHtml, tableUrl } = await import("./logic.ts");
	assert.equal(tableUrl("abc"), "https://coco.mannlex21.dev/store/customer/mesa?c=abc");
	const html = signsHtml('<img src=x> "Tacos"', [{ number: 4, size: 21, path: "M0 0h1v1h-1z" }]);
	assert.ok(!html.includes("<img"), "el nombre del negocio se escapa");
	assert.ok(html.includes("Mesa 4") && html.includes('viewBox="-2 -2 25 25"'));
}
console.log("OK mesas (lógica)");
