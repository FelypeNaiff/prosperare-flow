import assert from "node:assert/strict";
import test from "node:test";
import { mapContoraStatus } from "./service";

test("separa processamento técnico de autorização fiscal", () => {
  assert.equal(mapContoraStatus({ lifecycle: { status: "authorize_pending", processing_status: "pending" } }), "queued");
  assert.equal(mapContoraStatus({ lifecycle: { status: "authorized", processing_status: "completed" } }), "authorized");
  assert.equal(mapContoraStatus({ lifecycle: { status: "error", processing_status: "failed" } }), "technical_error");
});

test("cancelamento só conclui após confirmação", () => {
  assert.equal(mapContoraStatus({ status: "authorized", cancellation: { status: "pending" } }), "cancellation_requested");
  assert.equal(mapContoraStatus({ status: "authorized", cancellation: { status: "cancelled" } }), "cancelled");
});
