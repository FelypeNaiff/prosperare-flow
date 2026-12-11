import assert from "node:assert/strict";
import test from "node:test";
import { isAdministrativeProfile, normalizeLoginEmail, resolveTeamAccessStatus } from "./team-access";

test("normaliza Gmail individual e recusa domínio diferente", () => {
  assert.equal(normalizeLoginEmail(" Pessoa.Teste@GMAIL.COM "), "pessoa.teste@gmail.com");
  assert.throws(() => normalizeLoginEmail("pessoa@empresa.com"));
});

test("estados de acesso distinguem cadastro, ativação, bloqueio e inatividade", () => {
  assert.equal(resolveTeamAccessStatus({ status: "ATIVO" }), "NAO_VINCULADO");
  assert.equal(resolveTeamAccessStatus({ status: "ATIVO", loginEmail: "pessoa@gmail.com" }), "AGUARDANDO_ATIVACAO");
  assert.equal(resolveTeamAccessStatus({ status: "ATIVO", loginEmail: "pessoa@gmail.com", authUid: "auth-1" }), "ATIVO");
  assert.equal(resolveTeamAccessStatus({ status: "ATIVO", accessStatus: "BLOQUEADO", authUid: "auth-1" }), "BLOQUEADO");
  assert.equal(resolveTeamAccessStatus({ status: "INATIVO", authUid: "auth-1" }), "INATIVO");
});

test("perfil administrativo é explícito e não promove funcionário", () => {
  assert.equal(isAdministrativeProfile("ADMINISTRADOR"), true);
  assert.equal(isAdministrativeProfile("SÓCIO"), true);
  assert.equal(isAdministrativeProfile("ASSISTENTE"), false);
});
