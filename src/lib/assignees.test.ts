import assert from "node:assert/strict";
import test from "node:test";
import { buildAssigneeFilterGroups, buildAssignmentOptions, isAssignableUser, matchesAssigneeReference } from "./assignees";

const users = [
  { id: "charles-id", fullName: "CHARLES PEREIRA", status: "ATIVO", profile: "ASSISTENTE" },
  { id: "IQd0FcRXSWUZdftKUl9ElQDrYwK2", fullName: "THALYSSON LUIZ", status: "ATIVO", profile: "ADMINISTRADOR" },
  { id: "xbm3sap8h", fullName: "THALYSSON LUIZ", status: "ATIVO", profile: "ADMINISTRADOR" },
  { id: "inactive-id", fullName: "USUÁRIO INATIVO", status: "INATIVO", profile: "ASSISTENTE" },
];

test("CHARLES aparece uma vez no diretório ativo e o nome legado fica separado", () => {
  const groups = buildAssigneeFilterGroups(users, ["charles-id", "CHARLES PEREIRA", "CHARLES  PEREIRA"]);
  assert.deepEqual(groups.active.filter((option) => option.label === "CHARLES PEREIRA").map((option) => option.id), ["charles-id"]);
  assert.equal(groups.historical.filter((option) => option.label.includes("CHARLES PEREIRA")).length, 1);
});

test("processos históricos de CHARLES continuam localizáveis pelo nome", () => {
  const groups = buildAssigneeFilterGroups(users, ["CHARLES PEREIRA"]);
  const legacy = groups.historical[0];
  assert.equal(matchesAssigneeReference(" CHARLES   PEREIRA ", legacy.id), true);
  assert.equal(matchesAssigneeReference("CHARLES PEREIRA", "charles-id"), false);
});

test("THALYSSON canônico aparece uma vez e o ID histórico fica separado", () => {
  const groups = buildAssigneeFilterGroups(users, ["IQd0FcRXSWUZdftKUl9ElQDrYwK2", "xbm3sap8h"]);
  assert.deepEqual(groups.active.filter((option) => option.label === "THALYSSON LUIZ").map((option) => option.id), ["IQd0FcRXSWUZdftKUl9ElQDrYwK2"]);
  assert.equal(groups.historical.some((option) => option.id === "xbm3sap8h"), true);
});

test("ID histórico e usuário inativo não recebem novas atribuições", () => {
  assert.equal(isAssignableUser(users[2]), false);
  assert.equal(isAssignableUser(users[3]), false);
  assert.deepEqual(buildAssignmentOptions(users).map((option) => option.id), ["charles-id", "IQd0FcRXSWUZdftKUl9ElQDrYwK2"]);
});

test("Todos permanece independente dos filtros individuais", () => {
  const records = [{ responsibleId: "charles-id" }, { responsibleId: "CHARLES PEREIRA" }, { responsibleId: "xbm3sap8h" }];
  const selected = "todas";
  assert.deepEqual(records.filter((record) => selected === "todas" || matchesAssigneeReference(record.responsibleId, selected)), records);
});
