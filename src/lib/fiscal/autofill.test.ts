import assert from "node:assert/strict";
import test from "node:test";
import { buildFlowAutofillPreview, mergeMissingAutofill, normalizeContoraCep, normalizeContoraCnpj, requiresResponsibleConfirmation } from "./autofill";

test("reaproveita os campos reais do cadastro de clientes do FLOW", () => {
  const preview = buildFlowAutofillPreview({ corporateName: "Empresa Exemplo", nomeFantasia: "Exemplo", taxRegime: "SIMPLES NACIONAL", cityRegistration: "123", primaryCnae: "6920601 - Contabilidade", address: "Rua A", numero: "10", complemento: "Sala 2", neighborhood: "Centro", city: "Macapá", state: "AP", zipCode: "68900-000" }, null);
  assert.equal(preview.values.legalName, "Empresa Exemplo"); assert.equal(preview.values.municipalRegistration, "123");
  assert.equal(preview.values.cnae, "6920601"); assert.equal(preview.values.street, "Rua A"); assert.equal(preview.origins.legalName, "cadastro_flow");
});

test("lista campos pendentes quando o cadastro FLOW está incompleto", () => {
  const preview = buildFlowAutofillPreview({ corporateName: "Empresa Parcial", cnpj: "61020600000100" }, null);
  assert.equal(preview.values.legalName, "Empresa Parcial");
  assert.equal(preview.pending.includes("taxRegime"), true); assert.equal(preview.pending.includes("municipalRegistration"), true); assert.equal(preview.pending.includes("cityCode"), true);
});

test("preserva configuração fiscal validada e registra divergência", () => {
  const preview = buildFlowAutofillPreview({ taxRegime: "SIMPLES NACIONAL", city: "Santana" }, { taxRegime: "LUCRO PRESUMIDO", city: "Macapá" });
  assert.equal(preview.values.taxRegime, "LUCRO PRESUMIDO"); assert.equal(preview.origins.taxRegime, "configuracao_fiscal");
  assert.equal(preview.divergences.length, 2);
});

test("consulta externa preenche apenas lacunas e nunca sobrescreve", () => {
  const merged = mergeMissingAutofill({ legalName: "Nome validado", city: "" }, { legalName: "Nome externo", city: "Macapá" }, "contora_cnpj");
  assert.equal(merged.next.legalName, "Nome validado"); assert.equal(merged.next.city, "Macapá");
  assert.deepEqual(merged.applied, ["city"]); assert.equal(merged.divergences[0].field, "legalName");
});

test("divergência Contora mantém valor fiscal validado e sua origem", () => {
  const merged = mergeMissingAutofill({ city: "Macapá" }, { city: "Santana" }, "contora_cnpj", { city: "configuracao_fiscal" });
  assert.equal(merged.next.city, "Macapá"); assert.equal(merged.applied.length, 0);
  assert.equal(merged.divergences[0].keptSource, "configuracao_fiscal"); assert.equal(merged.divergences[0].candidateSource, "contora_cnpj");
});

test("normaliza somente campos explicitamente presentes nas respostas Contora", () => {
  const cnpj = normalizeContoraCnpj({ data: { payload: { legal_name: "Empresa", address: { city: "Macapá", city_code: "1600303" } } } });
  assert.equal(cnpj.legalName, "Empresa"); assert.equal(cnpj.cityCode, "1600303"); assert.equal(cnpj.taxRegime, ""); assert.equal(cnpj.municipalRegistration, "");
  const cep = normalizeContoraCep({ data: { payload: { cep: "68900-000", street: "Rua B", city_name: "Macapá", state_code: "AP" } } });
  assert.equal(cep.street, "Rua B"); assert.equal(cep.city, "Macapá"); assert.equal(cep.state, "AP");
});

test("campos fiscais sensíveis exigem confirmação do responsável", () => {
  assert.equal(requiresResponsibleConfirmation("taxRegime"), true); assert.equal(requiresResponsibleConfirmation("municipalRegistration"), true);
  assert.equal(requiresResponsibleConfirmation("cityCode"), true); assert.equal(requiresResponsibleConfirmation("legalName"), false);
});
