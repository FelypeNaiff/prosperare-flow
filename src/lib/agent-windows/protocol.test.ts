import test from "node:test"
import assert from "node:assert/strict"
import { AGENT_OPERATIONS, createDeviceToken, createPairingCode, diagnosticResult, hashDeviceToken, isAgentOperation, isPairingCodeExpired, normalizeDeviceId } from "./protocol"

test("pairing code is temporary-shaped and device token is never deterministic", () => {
  const code = createPairingCode()
  const tokenA = createDeviceToken()
  const tokenB = createDeviceToken()
  assert.match(code, /^[A-F0-9]{10}$/)
  assert.match(tokenA, /^pfw_[A-Za-z0-9_-]{40,}$/)
  assert.notEqual(tokenA, tokenB)
  assert.notEqual(tokenA, hashDeviceToken(tokenA))
})

test("normalizes device identifiers without accepting arbitrary path characters", () => {
  assert.equal(normalizeDeviceId(" PC\\01 / Agent "), "pc01agent")
})

test("pairing expiration and explicit operation catalog are enforced", () => {
  assert.equal(isPairingCodeExpired("2026-12-23T09:59:00Z", new Date("2026-12-23T10:00:00Z")), true)
  assert.equal(isPairingCodeExpired("2026-12-23T10:01:00Z", new Date("2026-12-23T10:00:00Z")), false)
  assert.equal(isAgentOperation(AGENT_OPERATIONS[0]), true)
  assert.equal(isAgentOperation("RUN_SHELL"), false)
})

test("diagnostic result is safe and records no external or personal access", () => {
  const result = diagnosticResult({ flowReachable: true, agentVersion: "0.1.0", browserAvailable: true, canReceiveTasks: true })
  assert.equal(result.operation, "DIAGNOSTIC_DEVICE")
  assert.equal(result.externalPortalsAccessed, false)
  assert.equal(result.certificatesAccessed, false)
  assert.equal(result.personalFilesCollected, false)
})
