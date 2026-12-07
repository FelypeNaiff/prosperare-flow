import assert from "node:assert/strict";
import test from "node:test";
import { canAccessCompany, canAdministerFiscalIntegration } from "./access";

test("cliente só acessa CNPJ próprio ou explicitamente vinculado", () => {
  const profile = { profile: "CLIENTE", cnpj: "12.345.678/0001-95", empresasVinculadas: [{ cnpj: "04.536.819/0001-90" }] };
  assert.equal(canAccessCompany(profile, "12345678000195"), true);
  assert.equal(canAccessCompany(profile, "04536819000190"), true);
  assert.equal(canAccessCompany(profile, "99999999000199"), false);
});

test("empresa não autorizada permanece bloqueada antes da integração fiscal", () => {
  const profile = { profile: "CLIENTE", cnpj: "12.345.678/0001-95", empresasVinculadas: [] };
  assert.equal(canAccessCompany(profile, "61020600000100"), false);
});

test("cliente não administra integração; escritório autorizado administra", () => {
  assert.equal(canAdministerFiscalIntegration("CLIENTE"), false);
  assert.equal(canAdministerFiscalIntegration("ASSISTENTE"), false);
  assert.equal(canAdministerFiscalIntegration("ADMINISTRADOR"), true);
  assert.equal(canAdministerFiscalIntegration("CONTADOR/GESTOR"), true);
});
