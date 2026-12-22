import assert from "node:assert/strict";
import test from "node:test";
import { signContoraWebhook, verifyContoraWebhook } from "./webhook-security";

test("valida assinatura oficial timestamp.body", () => {
  const timestamp = "2026-11-30T12:00:00.000Z"; const body = '{"event":"document.authorized"}'; const secret = "segredo-teste";
  assert.equal(verifyContoraWebhook(timestamp, body, signContoraWebhook(timestamp, body, secret), secret, Date.parse(timestamp)), true);
  assert.equal(verifyContoraWebhook(timestamp, `${body}x`, signContoraWebhook(timestamp, body, secret), secret, Date.parse(timestamp)), false);
});

test("rejeita replay acima de cinco minutos", () => {
  const timestamp = "2026-11-30T12:00:00.000Z"; const signature = signContoraWebhook(timestamp, "{}", "s");
  assert.equal(verifyContoraWebhook(timestamp, "{}", signature, "s", Date.parse(timestamp) + 300_001), false);
});
