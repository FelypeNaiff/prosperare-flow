import assert from "node:assert/strict";
import test from "node:test";
import { reconcileWebhookStatus } from "./webhook-reconciliation";

test("evento antigo não regride documento autorizado", () => {
  assert.deepEqual(reconcileWebhookStatus("authorized", "document.processing_started", { status: "authorize_pending", processing_status: "processing" }), { apply: false, status: "queued" });
});

test("rejeição de cancelamento retorna nota ao estado autorizado", () => {
  assert.deepEqual(reconcileWebhookStatus("cancellation_requested", "document.cancellation_rejected", { status: "authorized" }), { apply: true, status: "authorized" });
});
