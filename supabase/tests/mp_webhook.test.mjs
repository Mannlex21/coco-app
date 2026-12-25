// Firma y referencia del aviso de Mercado Pago. Uso: node --test supabase/tests/*.test.mjs
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { externalAccount, validSignature } from "../functions/mp-webhook/mp.ts";

const secret = "secreto-de-prueba";
const sign = (manifest) => createHmac("sha256", secret).update(manifest).digest("hex");

test("acepta la firma de Mercado Pago y rechaza cualquier cambio", async () => {
	// El id va en minúsculas en el manifiesto aunque llegue en mayúsculas.
	const header = `ts=1700000000,v1=${sign("id:abc123;request-id:req-1;ts:1700000000;")}`;
	assert.equal(await validSignature(secret, header, "req-1", "ABC123"), true);
	assert.equal(await validSignature(secret, header, "req-1", "abc124"), false);
	assert.equal(await validSignature(secret, header, "req-2", "abc123"), false);
	assert.equal(await validSignature("otro", header, "req-1", "abc123"), false);
	assert.equal(await validSignature("", header, "req-1", "abc123"), false);
	assert.equal(await validSignature(secret, "ts=1700000000,v1=zz", "req-1", "abc123"), false);
});

test("lee a qué cuenta va el pago", () => {
	const id = "11111111-2222-3333-4444-555555555555";
	assert.deepEqual(externalAccount(`b:${id}`), { business: id, driver: null });
	assert.deepEqual(externalAccount(`d:${id}`), { business: null, driver: id });
	assert.equal(externalAccount(`x:${id}`), null);
	assert.equal(externalAccount(undefined), null);
});
