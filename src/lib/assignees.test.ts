import assert from "node:assert/strict";
import test from "node:test";
import { buildAssigneeFilterGroups, buildAssigneeFilterOptions, buildAssignmentOptions, canUserAccessProcess, isAssignableUser, matchesAssigneeReference, resolveAssigneeName } from "./assignees";

const users = [
  { id: "u1", fullName: "CHARLES PEREIRA", email: "charles.1@teste.local", status: "ATIVO", profile: "ASSISTENTE" },
  { id: "u2", fullName: "CHARLES PEREIRA", email: "charles.2@teste.local", status: "ATIVO", profile: "CONTADOR/GESTOR" },
  { id: "u3", fullName: "MARRYETH ANTIGA", email: "marryeth@teste.local", status: "INATIVO", profile: "ASSISTENTE" },
  { id: "c1", fullName: "CLIENTE TESTE", status: "ATIVO", profile: "CLIENTE" },
];

test("cadastro de usuários alimenta Processos e Demandas pela mesma fonte", () => {
  const options = buildAssignmentOptions(users);
  assert.deepEqual(options.map((option) => option.id), ["u1", "u2"]);
  assert.equal(options.every((option) => option.label.includes("charles.") && option.label.includes("@teste.local")), true);
});

test("nome editado é resolvido pelo UID estável", () => {
  assert.equal(resolveAssigneeName("u1", [{ ...users[0], fullName: "CHARLES ATUALIZADO" }]), "CHARLES ATUALIZADO");
});

test("homônimos permanecem distintos e o mesmo UID não duplica", () => {
  const options = buildAssignmentOptions([...users, { ...users[0] }]);
  assert.deepEqual(options.map((option) => option.id), ["u1", "u2"]);
  assert.notEqual(options[0].label, options[1].label);
});

test("inativos e clientes não recebem nova atribuição", () => {
  assert.equal(isAssignableUser(users[2]), false);
  assert.equal(isAssignableUser(users[3]), false);
});

test("inativo referenciado e nome legado permanecem disponíveis no histórico", () => {
  const options = buildAssigneeFilterOptions(users, ["u3", "CHARLES  PEREIRA ANTIGO"]);
  assert.equal(options.some((option) => option.id === "u3" && option.label.includes("histórico")), true);
  const legacy = options.find((option) => option.legacy)!;
  assert.equal(matchesAssigneeReference("  charles pereira antigo ", legacy.id), true);
});

test("filtro por UID não associa automaticamente um nome legado homônimo", () => {
  assert.equal(matchesAssigneeReference("u1", "u1"), true);
  assert.equal(matchesAssigneeReference("CHARLES PEREIRA", "u1"), false);
});

test("filtro retorna somente registros do responsável selecionado", () => {
  const records = [{ responsibleId: "u1" }, { responsibleId: "u2" }, { responsibleId: "u1" }];
  assert.deepEqual(records.filter((record) => matchesAssigneeReference(record.responsibleId, "u2")), [{ responsibleId: "u2" }]);
});

test("perfil de cliente permanece fora das permissões de atribuição", () => {
  assert.equal(buildAssignmentOptions(users).some((option) => option.id === "c1"), false);
});

test("Processos e Demandas produzem opções idênticas a partir de users", () => {
  const processOptions = buildAssignmentOptions(users);
  const demandOptions = buildAssignmentOptions(users);
  assert.deepEqual(processOptions, demandOptions);
});

test("autorização por UID não concede acesso entre usuários homônimos", () => {
  assert.equal(canUserAccessProcess({ responsavelId: "u1" }, users[0]), true);
  assert.equal(canUserAccessProcess({ responsavelId: "u1" }, users[1]), false);
  assert.equal(canUserAccessProcess({ auxiliarId: "u2" }, users[0]), false);
});

test("nome legado não autoriza automaticamente nenhum usuário homônimo", () => {
  const legacyProcess = { responsavelId: "CHARLES PEREIRA" };
  assert.equal(canUserAccessProcess(legacyProcess, users[0]), false);
  assert.equal(canUserAccessProcess(legacyProcess, users[1]), false);
  assert.equal(canUserAccessProcess(legacyProcess, { ...users[0], profile: "ADMINISTRADOR" }), true);
});

test("usuário inativo não acessa processo por UID", () => {
  assert.equal(canUserAccessProcess({ responsavelId: "u3" }, users[2]), false);
  assert.equal(canUserAccessProcess({ responsavelId: "Geral" }, users[2]), false);
});

test("THALYSSON canônico fica ativo e cadastro aprovado como histórico permanece separado", () => {
  const thalyssonUsers = [
    { id: "IQd0FcRXSWUZdftKUl9ElQDrYwK2", fullName: "THALYSSON LUIZ", status: "ATIVO", profile: "ADMINISTRADOR" },
    { id: "xbm3sap8h", fullName: "THALYSSON LUIZ", status: "ATIVO", profile: "ADMINISTRADOR" },
  ];
  const groups = buildAssigneeFilterGroups(thalyssonUsers, ["IQd0FcRXSWUZdftKUl9ElQDrYwK2", "xbm3sap8h"]);
  assert.deepEqual(groups.active.map((option) => option.id), ["IQd0FcRXSWUZdftKUl9ElQDrYwK2"]);
  assert.deepEqual(groups.historical.map((option) => option.id), ["xbm3sap8h"]);
  assert.equal(buildAssignmentOptions(thalyssonUsers).some((option) => option.id === "xbm3sap8h"), false);
});

test("nome legado de CHARLES não duplica o usuário ativo no diretório principal", () => {
  const charles = [{ id: "1t72faxxl", fullName: "CHARLES PEREIRA", status: "ATIVO", profile: "ASSISTENTE" }];
  const groups = buildAssigneeFilterGroups(charles, ["CHARLES PEREIRA"]);
  assert.deepEqual(groups.active.map((option) => option.id), ["1t72faxxl"]);
  assert.deepEqual(groups.historical.map((option) => option.id), ["legacy:CHARLES PEREIRA"]);
  assert.equal(matchesAssigneeReference("CHARLES PEREIRA", groups.active[0].id), false);
  assert.equal(matchesAssigneeReference("CHARLES PEREIRA", groups.historical[0].id), true);
});

test("separar filtros não remove nem reatribui registros históricos", () => {
  const records = [
    { responsibleId: "IQd0FcRXSWUZdftKUl9ElQDrYwK2" },
    { responsibleId: "xbm3sap8h" },
    { responsibleId: "THALYSSON LUIZ" },
  ];
  const references = records.map((record) => record.responsibleId);
  const groups = buildAssigneeFilterGroups([
    { id: "IQd0FcRXSWUZdftKUl9ElQDrYwK2", fullName: "THALYSSON LUIZ", status: "ATIVO", profile: "ADMINISTRADOR" },
    { id: "xbm3sap8h", fullName: "THALYSSON LUIZ", status: "ATIVO", profile: "ADMINISTRADOR" },
  ], references);
  const optionIds = [...groups.active, ...groups.historical].map((option) => option.id);
  assert.equal(records.every((record) => optionIds.some((optionId) => matchesAssigneeReference(record.responsibleId, optionId))), true);
  assert.deepEqual(records.map((record) => record.responsibleId), references);
});
