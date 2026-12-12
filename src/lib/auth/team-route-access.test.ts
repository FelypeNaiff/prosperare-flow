import assert from "node:assert/strict";
import test from "node:test";
import { canAccessTeamManagement } from "./team-route-access";

test("somente perfis administrativos ativos acessam Gestão de Equipes", () => {
  assert.equal(canAccessTeamManagement({ profile: "ADMINISTRADOR", status: "ATIVO" }), true);
  assert.equal(canAccessTeamManagement({ profile: "SÓCIO", status: "ATIVO" }), true);
  assert.equal(canAccessTeamManagement({ profile: "ASSISTENTE", status: "ATIVO" }), false);
  assert.equal(canAccessTeamManagement({ profile: "ADMINISTRADOR", status: "INATIVO" }), false);
  assert.equal(canAccessTeamManagement(null), false);
});
