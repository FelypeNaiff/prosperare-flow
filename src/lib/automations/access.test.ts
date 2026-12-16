import assert from "node:assert/strict"
import test from "node:test"
import { isAutomationAdminProfile } from "./access"

test("autoriza somente administrador ou sócio ativo", () => {
  assert.equal(isAutomationAdminProfile({ status: "ATIVO", profile: "ADMINISTRADOR" }), true)
  assert.equal(isAutomationAdminProfile({ status: "ATIVO", profile: "SÓCIO" }), true)
  assert.equal(isAutomationAdminProfile({ status: "ATIVO", profile: "ASSISTENTE" }), false)
  assert.equal(isAutomationAdminProfile({ status: "INATIVO", profile: "ADMINISTRADOR" }), false)
  assert.equal(isAutomationAdminProfile(null), false)
})
