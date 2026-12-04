import assert from "node:assert/strict";
import test from "node:test";
import { nfseDraftSchema } from "./validation";

const valid = { companyCnpj: "12345678000195", idempotencyKey: "flow-nfse-1234567890", environment: "homologacao", payload: { service: { description: "Serviço de consultoria", competence: "2026-12-01", national_tax_code: "010701" }, taker: { name: "Cliente Teste", document: "12345678901" }, amounts: { service_amount: 100 } } };

test("aceita rascunho de homologação e preserva códigos", () => {
  const parsed = nfseDraftSchema.parse(valid); assert.equal(parsed.payload.service.national_tax_code, "010701");
});

test("aceita competência retroativa e preserva a data civil", () => {
  const parsed = nfseDraftSchema.parse({ ...valid, payload: { ...valid.payload, service: { ...valid.payload.service, competence: "2024-02-29" } } });
  assert.equal(parsed.payload.service.competence, "2024-02-29");
});

test("rejeita competência vazia, formato incorreto e datas inexistentes", () => {
  for (const competence of ["", "01/12/2026", "2026-02-30", "2025-02-29"]) {
    assert.equal(nfseDraftSchema.safeParse({ ...valid, payload: { ...valid.payload, service: { ...valid.payload.service, competence } } }).success, false);
  }
});

test("contrato aceita produção; as travas produtivas ficam no servidor", () => {
  assert.equal(nfseDraftSchema.safeParse({ ...valid, environment: "producao" }).success, true);
  assert.equal(nfseDraftSchema.safeParse({ ...valid, payload: { ...valid.payload, service: { ...valid.payload.service, national_tax_code: "10701" } } }).success, false);
});

test("bloqueia descontos superiores ao valor bruto", () => {
  assert.equal(nfseDraftSchema.safeParse({ ...valid, payload: { ...valid.payload, amounts: { service_amount: 100, deductions: 101 } } }).success, false);
});

test("valida percentuais exigidos pelo padrão nacional", () => {
  const service = { ...valid.payload.service, approximate_tax_percentages: { federal: 0, state: 0, municipal: 0 } };
  assert.equal(nfseDraftSchema.safeParse({ ...valid, payload: { ...valid.payload, service } }).success, false);
  assert.equal(nfseDraftSchema.safeParse({ ...valid, payload: { ...valid.payload, service: { ...service, federal: undefined, approximate_tax_percentages: { federal: 8, state: 0, municipal: 2 } } } }).success, true);
});
