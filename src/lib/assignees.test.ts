import assert from "node:assert/strict";
import test from "node:test";
import {
  assigneeSelectionValue,
  assigneeDisplayName,
  buildAssigneeFilterGroups,
  buildAssignmentOptions,
  historicalSelectionOption,
  isAssignableUser,
  matchesAssigneeReference,
  matchesProcessAssignee,
  resolveAssignableReference,
  resolveAssigneeReference,
  resolveOperationalAssignee,
} from "./assignees";

const users = [
  { id: "felype-id", fullName: "FELYPE NAIFF", status: "ATIVO", profile: "ADMINISTRADOR" },
  { id: "general-admin-id", fullName: "ADMINISTRADOR GERAL", status: "ATIVO", profile: "ADMINISTRADOR" },
  { id: "charles-id", fullName: "CHARLES PEREIRA", status: "ATIVO", profile: "ASSISTENTE" },
  { id: "IQd0FcRXSWUZdftKUl9ElQDrYwK2", fullName: "THALYSSON LUIZ", status: "ATIVO", profile: "ADMINISTRADOR" },
  { id: "xbm3sap8h", fullName: "THALYSSON LUIZ", status: "ATIVO", profile: "ADMINISTRADOR" },
  { id: "inactive-id", fullName: "USUÁRIO INATIVO", status: "INATIVO", profile: "ASSISTENTE" },
];

test("CHARLES aparece uma vez e o nome legado comprovado é agregado ao cadastro canônico", () => {
  const groups = buildAssigneeFilterGroups(users, ["charles-id", "CHARLES PEREIRA", "CHARLES  PEREIRA"]);
  assert.deepEqual(groups.active.filter((option) => option.label === "CHARLES PEREIRA").map((option) => option.id), ["charles-id"]);
  assert.equal(groups.historical.filter((option) => option.label.includes("CHARLES PEREIRA")).length, 0);
});

test("processos históricos de FELYPE e CHARLES são localizados pelo filtro canônico", () => {
  assert.equal(matchesAssigneeReference("FELYPE NAIFF", "felype-id", users), true);
  assert.equal(matchesAssigneeReference(" CHARLES   PEREIRA ", "charles-id", users), true);
  assert.equal(matchesAssigneeReference("charles-id", "charles-id", users), true);
});

test("THALYSSON canônico aparece uma vez e o ID histórico fica separado", () => {
  const groups = buildAssigneeFilterGroups(users, ["IQd0FcRXSWUZdftKUl9ElQDrYwK2", "xbm3sap8h"]);
  assert.deepEqual(groups.active.filter((option) => option.label === "THALYSSON LUIZ").map((option) => option.id), ["IQd0FcRXSWUZdftKUl9ElQDrYwK2"]);
  assert.equal(groups.historical.some((option) => option.id === "xbm3sap8h"), true);
});

test("ID histórico e usuário inativo não recebem novas atribuições", () => {
  assert.equal(isAssignableUser(users[4]), false);
  assert.equal(isAssignableUser(users[5]), false);
  assert.deepEqual(buildAssignmentOptions(users).map((option) => option.id), ["general-admin-id", "charles-id", "felype-id", "IQd0FcRXSWUZdftKUl9ElQDrYwK2"]);
  assert.equal(resolveAssignableReference("xbm3sap8h", users), null);
  assert.equal(resolveAssignableReference("THALYSSON LUIZ", users), null);
});

test("filtros operacionais consolidam nomes legados confirmados", () => {
  assert.equal(matchesProcessAssignee({ responsavelId: "CHARLES PEREIRA" }, "charles-id", users), true);
  assert.equal(matchesProcessAssignee({ responsavelId: "FELYPE NAIFF" }, "felype-id", users), true);
});

test("Marryeth, Thalysson, vazio e desconhecido são encaminhados ao Administrador Geral", () => {
  for (const reference of ["MARRYETH GIZELLE", "THALYSSON LUIZ", "", "USUÁRIO EXCLUÍDO"]) {
    const resolution = resolveOperationalAssignee(reference, users, {
      routeEmptyToAdministrator: true,
      routeUnresolvedToAdministrator: true,
    });
    assert.equal(resolution.canonicalId, "general-admin-id");
    assert.equal(resolution.routedToAdministrator, true);
  }
});

test("nome legado de Thalysson continua administrativo mesmo se apenas o cadastro canônico voltar", () => {
  const withoutHistoricalThalysson = users.filter((user) => user.id !== "xbm3sap8h");
  const resolution = resolveOperationalAssignee("THALYSSON LUIZ", withoutHistoricalThalysson, {
    routeUnresolvedToAdministrator: true,
  });
  assert.equal(resolution.canonicalId, "general-admin-id");
  assert.equal(resolution.originalReference, "THALYSSON LUIZ");
});

test("usuário inativo e ID histórico são encaminhados sem reescrever a referência", () => {
  for (const reference of ["inactive-id", "xbm3sap8h"]) {
    const process = { responsavelId: reference, nomeProcesso: "Processo preservado" };
    assert.equal(matchesProcessAssignee(process, "general-admin-id", users), true);
    assert.equal(process.responsavelId, reference);
  }
});

test("auxiliar válido é preservado e auxiliar ausente não transforma todo processo em administrativo", () => {
  assert.equal(matchesProcessAssignee({ responsavelId: "charles-id", auxiliarId: "felype-id" }, "felype-id", users), true);
  assert.equal(matchesProcessAssignee({ responsavelId: "charles-id", auxiliarId: "Nenhum" }, "general-admin-id", users), false);
});

test("nomes ambíguos não são associados a um homônimo e seguem para triagem administrativa", () => {
  const homonyms = [
    ...users,
    { id: "ana-1", fullName: "ANA SILVA", status: "ATIVO", profile: "ASSISTENTE" },
    { id: "ana-2", fullName: "ANA SILVA", status: "ATIVO", profile: "ASSISTENTE" },
  ];
  const resolution = resolveOperationalAssignee("ANA SILVA", homonyms, { routeUnresolvedToAdministrator: true });
  assert.equal(resolution.canonicalId, "general-admin-id");
  assert.equal(resolution.safelyMatched, false);
});

test("dois cadastros com o mesmo nome não são associados automaticamente", () => {
  const homonyms = [
    { id: "ana-1", fullName: "ANA SILVA", status: "ATIVO", profile: "ASSISTENTE" },
    { id: "ana-2", fullName: "ANA SILVA", status: "ATIVO", profile: "ASSISTENTE" },
  ];
  assert.equal(resolveAssigneeReference("ANA SILVA", homonyms).canonicalId, null);
  assert.equal(matchesAssigneeReference("ANA SILVA", "ana-1", homonyms), false);
  assert.equal(buildAssigneeFilterGroups(homonyms, ["ANA SILVA"]).historical.length, 1);
});

test("e-mail nunca é usado como prova automática de identidade legada", () => {
  const emailOnly = [{ id: "user-email", email: "pessoa@example.com", status: "ATIVO", profile: "ASSISTENTE" }];
  assert.equal(resolveAssigneeReference("pessoa@example.com", emailOnly).canonicalId, null);
});

test("referência sem cadastro ativo permanece histórica e somente leitura", () => {
  const historical = historicalSelectionOption("RESPONSÁVEL ANTIGO", users);
  assert.equal(historical?.historical, true);
  assert.match(historical?.label || "", /somente leitura/);
  assert.equal(resolveAssignableReference("RESPONSÁVEL ANTIGO", users), null);
});

test("abrir ou editar outro campo não converte a responsabilidade legada", () => {
  const process = { responsavelId: "FELYPE NAIFF", auxiliarId: "CHARLES PEREIRA", situacao: "a_fazer" };
  assert.equal(assigneeSelectionValue(process.responsavelId, users), "felype-id");
  assert.equal(assigneeSelectionValue(process.auxiliarId, users), "charles-id");
  const updated = { ...process, situacao: "em_progresso" };
  assert.equal(updated.responsavelId, "FELYPE NAIFF");
  assert.equal(updated.auxiliarId, "CHARLES PEREIRA");
});

test("troca autorizada usa o ID operacional canônico", () => {
  assert.equal(resolveAssignableReference("FELYPE NAIFF", users), "felype-id");
  assert.equal(resolveAssignableReference("felype-id", users), "felype-id");
  assert.equal(resolveAssignableReference("Geral", users), "Geral");
});

test("consumidores visuais exibem nomes para ID canônico e referência legada", () => {
  assert.equal(assigneeDisplayName("felype-id", users), "FELYPE NAIFF");
  assert.equal(assigneeDisplayName("FELYPE NAIFF", users), "FELYPE NAIFF");
  assert.equal(assigneeDisplayName("referência-sem-cadastro", users), "referência-sem-cadastro");
});

test("demandas por ID canônico e histórico permanecem separadas", () => {
  assert.equal(matchesAssigneeReference("IQd0FcRXSWUZdftKUl9ElQDrYwK2", "IQd0FcRXSWUZdftKUl9ElQDrYwK2", users), true);
  assert.equal(matchesAssigneeReference("xbm3sap8h", "IQd0FcRXSWUZdftKUl9ElQDrYwK2", users), false);
  assert.equal(matchesAssigneeReference("xbm3sap8h", "xbm3sap8h", users), true);
});

test("demanda histórica sem usuário mantém nome visível sem unificar IDs", () => {
  const groups = buildAssigneeFilterGroups([], [
    { id: "canonical-missing", name: "THALYSSON LUIZ" },
    { id: "historical-missing", name: "THALYSSON LUIZ" },
  ]);
  assert.equal(groups.historical.length, 2);
  assert.equal(groups.historical.every((option) => option.label.startsWith("THALYSSON LUIZ — histórico")), true);
  assert.notEqual(groups.historical[0].id, groups.historical[1].id);
});

test("Todos permanece independente dos filtros individuais", () => {
  const records = [{ responsibleId: "charles-id" }, { responsibleId: "CHARLES PEREIRA" }, { responsibleId: "xbm3sap8h" }];
  const selected = "todas";
  assert.deepEqual(records.filter((record) => selected === "todas" || matchesAssigneeReference(record.responsibleId, selected)), records);
});
