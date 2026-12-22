import test from "node:test"
import assert from "node:assert/strict"
import { resolveCertificateSituation } from "./status"

const now = new Date("2026-12-22T16:00:00Z")

test("não presume tipos sem aplicabilidade e mantém Federal como baseline", () => {
  const result = resolveCertificateSituation({ id: "empresa" }, [], now)
  assert.deepEqual(result.applicableTypes, ["Federal"])
  assert.equal(result.isPending, true)
  assert.equal(result.missingCount, 1)
  assert.equal(result.situations.Municipal.status, "NAO_APLICAVEL")
})

test("identifica empresa 100% regular com os tipos explicitamente obrigatórios", () => {
  const result = resolveCertificateSituation(
    { certidoesObrigatorias: ["Federal", "Estadual"] },
    [
      { tipo: "Federal", validade: "2027-02-01", status: "REGULAR" },
      { tipo: "Estadual", validade: "2027-01-30", status: "REGULAR" },
    ],
    now,
  )
  assert.equal(result.isRegular, true)
  assert.equal(result.statusGeral, "REGULAR")
  assert.equal(result.missingCount, 0)
})

test("vencimento hoje continua válido até o fim do dia em America/Belem", () => {
  const result = resolveCertificateSituation({ certidoesObrigatorias: ["Federal"] }, [{ tipo: "Federal", validade: "2026-12-22", status: "REGULAR" }], now)
  assert.equal(result.isIrregular, false)
  assert.equal(result.isExpiringSoon, true)
  assert.equal(result.situations.Federal.status, "VENCENDO")
})

test("janela de vencendo é de 15 dias e não inclui vencidas", () => {
  const within = resolveCertificateSituation({ certidoesObrigatorias: ["Federal"] }, [{ tipo: "Federal", validade: "2027-01-06", status: "REGULAR" }], now)
  const outside = resolveCertificateSituation({ certidoesObrigatorias: ["Federal"] }, [{ tipo: "Federal", validade: "2027-01-07", status: "REGULAR" }], now)
  const expired = resolveCertificateSituation({ certidoesObrigatorias: ["Federal"] }, [{ tipo: "Federal", validade: "2026-12-21", status: "REGULAR" }], now)
  assert.equal(within.isExpiringSoon, true)
  assert.equal(outside.isExpiringSoon, false)
  assert.equal(expired.isExpiringSoon, false)
  assert.equal(expired.isIrregular, true)
})

test("uma empresa pode acumular pendência, vencimento e irregularidade sem duplicar o registro", () => {
  const result = resolveCertificateSituation(
    { certidoesObrigatorias: ["Federal", "FGTS", "Municipal"] },
    [
      { id: "federal", tipo: "Federal", validade: "2027-01-01", status: "REGULAR" },
      { id: "fgts", tipo: "FGTS", validade: "2026-12-21", status: "REGULAR" },
    ],
    now,
  )
  assert.equal(result.isPending, true)
  assert.equal(result.isIrregular, true)
  assert.equal(result.isExpiringSoon, true)
  assert.equal(new Set(Object.values(result.certsByType).filter(Boolean).map((cert) => cert?.id)).size, 2)
})
