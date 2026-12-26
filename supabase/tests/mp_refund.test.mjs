import assert from "node:assert/strict";
import { test } from "node:test";
import { refundOutcome } from "../functions/mp-refund/outcome.ts";

test("la devolución se cierra, se reintenta o falla", () => {
	assert.equal(refundOutcome(true, 201), "refunded");
	for (const status of [500, 503, 429, 401]) assert.equal(refundOutcome(false, status), null);
	for (const status of [400, 403, 404]) assert.equal(refundOutcome(false, status), "refund_failed");
});
