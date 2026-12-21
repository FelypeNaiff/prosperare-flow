import assert from "node:assert/strict"
import test from "node:test"
import { AUTOPILOT_SKILL_CATALOG, analyzeCertificateDeadlines, canExecuteAutomation, idempotencyKey, isCompanyAuthorized, requiresHumanApproval, sanitizeExecutionError } from "./domain"

test("catálogo inicial contém somente os 12 metadados não configurados", () => {
  assert.equal(AUTOPILOT_SKILL_CATALOG.length, 12)
  assert.ok(AUTOPILOT_SKILL_CATALOG.every((skill) => skill.status === "NAO_CONFIGURADA" && skill.instructions === null))
})

test("analisa vencimentos sem alterar os registros de certidões", () => {
  const input = [
    { id: "vencida", validade: "2026-01-01", status: "REGULAR" },
    { id: "proxima", validade: "2026-12-20", status: "REGULAR" },
    { id: "regular", validade: "2027-03-01", status: "REGULAR" },
    { id: "invalida", validade: "sem-data", status: "REGULAR" },
  ]
  const original = structuredClone(input)
  const result = analyzeCertificateDeadlines(input, new Date("2026-12-16T00:00:00Z"), 30)
  assert.deepEqual({ expired: result.expired, expiringSoon: result.expiringSoon, regular: result.regular, invalidDates: result.invalidDates }, { expired: 1, expiringSoon: 1, regular: 1, invalidDates: 1 })
  assert.deepEqual(input, original)
})

test("bloqueia automação externa, desativada ou sob parada emergencial", () => {
  assert.equal(canExecuteAutomation({ status: "DESATIVADA" }).allowed, false)
  assert.equal(canExecuteAutomation({ status: "ATIVA", external: true }).allowed, false)
  assert.equal(canExecuteAutomation({ status: "ATIVA", emergencyStop: true }).allowed, false)
  assert.equal(canExecuteAutomation({ status: "ATIVA" }).allowed, true)
})

test("gera chave idempotente estável", () => {
  assert.equal(idempotencyKey(["CERTIDOES", "Empresa-A", "2026-12"]), "certidoes:empresa-a:2026-12")
})

test("mantém isolamento explícito entre empresas", () => {
  assert.equal(isCompanyAuthorized(["empresa-a"], "empresa-a"), true)
  assert.equal(isCompanyAuthorized(["empresa-a"], "empresa-b"), false)
})

test("exige aprovação para riscos sensíveis", () => {
  assert.equal(requiresHumanApproval("PAGAMENTO"), true)
  assert.equal(requiresHumanApproval("CONSULTA"), false)
})

test("redige segredos de erros de execução", () => {
  assert.equal(sanitizeExecutionError(new Error("token=abc123 senha:segredo")), "token=[REDACTED] senha=[REDACTED]")
})
