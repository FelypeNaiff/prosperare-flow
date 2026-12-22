import assert from "node:assert/strict";
import test from "node:test";
import { isValidCnpj, mapBrasilCnpj, mapViaCep } from "./lookup";

test("valida dígitos verificadores do CNPJ", () => {
  assert.equal(isValidCnpj("11.222.333/0001-81"), true);
  assert.equal(isValidCnpj("11.222.333/0001-82"), false);
  assert.equal(isValidCnpj("00.000.000/0000-00"), false);
});

test("mapeia CNPJ sem presumir regime quando a fonte não confirma", () => {
  const result = mapBrasilCnpj({ cnpj: "11222333000181", razao_social: "EMPRESA TESTE", cnaes_secundarios: [], municipio: "Macapá", uf: "AP", cep: "68900-000" });
  assert.equal(result.legalName, "EMPRESA TESTE"); assert.equal(result.simpleNational, null); assert.equal(result.mei, null);
});

test("mapeia ViaCEP com código IBGE", () => {
  const result = mapViaCep({ cep: "68900-000", logradouro: "Rua A", complemento: "", bairro: "Centro", localidade: "Macapá", uf: "AP", ibge: "1600303" });
  assert.equal(result.cityCode, "1600303"); assert.equal(result.state, "AP");
});
