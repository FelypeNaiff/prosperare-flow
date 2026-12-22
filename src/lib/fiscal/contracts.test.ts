import assert from "node:assert/strict";
import test from "node:test";
import { certificateOwnership, formatCivilDatePtBr, normalizeMunicipalAgreement, normalizeRejection, todayInFiscalTimeZone } from "./contracts";

test("preserva competência sem deslocamento UTC e formata para revisão", () => {
  assert.equal(formatCivilDatePtBr("2026-12-01"), "01/12/2026");
  assert.equal(todayInFiscalTimeZone("America/Belem", new Date("2026-12-01T02:30:00Z")), "2026-11-30");
});

test("separa consultas municipais e não interpreta verified false como indisponível", () => {
  const macapa = normalizeMunicipalAgreement({ data: { verified: false } }, { cityCode: "1600303", environment: "homologacao", companyId: "empresa-a", checkedAt: "2026-12-01T00:00:00Z" });
  const santana = normalizeMunicipalAgreement({ data: { status: "consultado" } }, { cityCode: "1600600", environment: "homologacao", companyId: "empresa-a", checkedAt: "2026-12-01T00:00:00Z" });
  assert.equal(macapa.municipality, "Macapá/AP"); assert.equal(macapa.availability, null); assert.equal(macapa.verified, false);
  assert.equal(santana.municipality, "Santana/AP"); assert.notEqual(macapa.cityCode, santana.cityCode);
});

test("mantém isolamento multiempresa na resposta normalizada", () => {
  const a = normalizeMunicipalAgreement({}, { cityCode: "1600303", environment: "homologacao", companyId: "empresa-a", checkedAt: "x" });
  const b = normalizeMunicipalAgreement({}, { cityCode: "1600303", environment: "homologacao", companyId: "empresa-b", checkedAt: "x" });
  assert.notEqual(a.companyId, b.companyId);
});

test("aceita certificado da mesma raiz e identifica raiz diferente", () => {
  assert.equal(certificateOwnership("12345678000195", "12345678000276"), "same_root");
  assert.equal(certificateOwnership("12345678000195", "98765432000110"), "different_root");
  assert.equal(certificateOwnership("12345678000195", undefined), "unknown");
});

test("preserva rejeição oficial sem inventar interpretação", () => {
  const rejection = normalizeRejection({ error: { code: "E0037", message: "Mensagem oficial" }, id: "op-1" }, { environment: "homologacao", municipality: "Macapá/AP" });
  assert.deepEqual(rejection, { code: "E0037", description: "Mensagem oficial", environment: "homologacao", municipality: "Macapá/AP", operationId: "op-1" });
});
