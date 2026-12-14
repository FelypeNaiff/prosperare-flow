import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { readFile } from "node:fs/promises";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  or,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";

let environment: RulesTestEnvironment;

const users = {
  admin: { fullName: "ADMIN", profile: "ADMINISTRADOR", status: "ATIVO" },
  staffA: { fullName: "NOME IGUAL", profile: "ASSISTENTE", status: "ATIVO" },
  staffB: { fullName: "NOME IGUAL", profile: "ASSISTENTE", status: "ATIVO" },
  manager: { fullName: "GESTOR", profile: "CONTADOR/GESTOR", status: "ATIVO" },
  supervisor: { fullName: "SUPERVISOR", profile: "SUPERVISOR", status: "ATIVO" },
  inactive: { fullName: "INATIVO", profile: "ASSISTENTE", status: "INATIVO" },
  clientA: { fullName: "CLIENTE A", profile: "CLIENTE", status: "ATIVO", cnpj: "111", allowedCnpjs: ["111"] },
  clientB: { fullName: "CLIENTE B", profile: "CLIENTE", status: "ATIVO", cnpj: "222", allowedCnpjs: ["222"] },
};

const authUids = Object.fromEntries(Object.keys(users).map((id) => [id, `auth-${id}`])) as Record<keyof typeof users, string>;

before(async () => {
  environment = await initializeTestEnvironment({
    projectId: "demo-prosperare-flow",
    firestore: { rules: await readFile("firestore.rules", "utf8") },
  });
});

beforeEach(async () => {
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const [id, data] of Object.entries(users)) {
      const authUid = authUids[id as keyof typeof users];
      await setDoc(doc(db, "users", id), { id, authUid, ...data });
      await setDoc(doc(db, "authIdentityLinks", authUid), { operationalUserId: id });
    }
    await Promise.all([
      setDoc(doc(db, "clients", "company-a"), { cnpj: "111", corporateName: "EMPRESA A" }),
      setDoc(doc(db, "clients", "company-b"), { cnpj: "222", corporateName: "EMPRESA B" }),
      setDoc(doc(db, "processes", "own"), { responsavelId: "staffA", auxiliarId: "Nenhum", clienteId: "company-a", prazo: "2026-12-01" }),
      setDoc(doc(db, "processes", "other"), { responsavelId: "staffB", auxiliarId: "Nenhum", clienteId: "company-b", prazo: "2026-12-02" }),
      setDoc(doc(db, "processes", "general"), { responsavelId: "Geral", auxiliarId: "Nenhum", clienteId: "company-a", prazo: "2026-12-03" }),
      setDoc(doc(db, "processes", "legacy"), { responsavelId: "NOME IGUAL", auxiliarId: "Nenhum", clienteId: "company-a", prazo: "2026-12-04" }),
      setDoc(doc(db, "processes", "unassigned"), { clienteId: "company-a", prazo: "2026-12-05" }),
      setDoc(doc(db, "tasks", "public"), { restrita: false, criadorId: "staffA", responsibleId: "staffB", clientId: "company-a" }),
      setDoc(doc(db, "tasks", "private-a"), { restrita: true, criadorId: "staffA", responsibleId: "staffA", clientId: "company-a" }),
      setDoc(doc(db, "tasks", "private-b"), { restrita: true, criadorId: "staffB", responsibleId: "staffB", clientId: "company-b" }),
      setDoc(doc(db, "tasks", "portal-a"), { restrita: false, criadorId: "clientA", responsibleId: "Geral", clientId: "111", origem: "PORTAL_CLIENTE" }),
      setDoc(doc(db, "processAuditLogs", "other-log"), { id: "other-log", processId: "other", actorId: "staffB" }),
      setDoc(doc(db, "taskAuditLogs", "other-task-log"), { id: "other-task-log", taskId: "private-b", actorId: "staffB" }),
      setDoc(doc(db, "fiscalCompanyConfigs", "111"), { clientId: "company-a" }),
      setDoc(doc(db, "payables", "payable-a"), { clientId: "company-a" }),
      setDoc(doc(db, "unknownCollection", "unknown"), { value: true }),
    ]);
  });
});

after(async () => environment.cleanup());

function dbFor(uid: keyof typeof users) {
  return environment.authenticatedContext(authUids[uid]).firestore();
}

function dbForAuthUid(authUid: string) {
  return environment.authenticatedContext(authUid).firestore();
}

test("administrador acessa módulos operacionais autorizados", async () => {
  await assertSucceeds(getDoc(doc(dbFor("admin"), "processes", "other")));
  await assertSucceeds(getDoc(doc(dbFor("admin"), "tasks", "private-b")));
  await assertSucceeds(getDoc(doc(dbFor("admin"), "payables", "payable-a")));
});

test("funcionário ativo acessa processo próprio e processo geral", async () => {
  await assertSucceeds(getDoc(doc(dbFor("staffA"), "processes", "own")));
  await assertSucceeds(getDoc(doc(dbFor("staffA"), "processes", "general")));
});

test("funcionário visualiza processo de outro UID", async () => {
  await assertSucceeds(getDoc(doc(dbFor("staffA"), "processes", "other")));
});

test("referência histórica por nome permanece visível sem conceder edição por homônimo", async () => {
  await assertSucceeds(getDoc(doc(dbFor("staffA"), "processes", "legacy")));
  await assertSucceeds(getDoc(doc(dbFor("staffB"), "processes", "legacy")));
  await assertFails(updateDoc(doc(dbFor("staffA"), "processes", "legacy"), { situacao: "concluido" }));
  await assertFails(updateDoc(doc(dbFor("staffB"), "processes", "legacy"), { situacao: "concluido" }));
});

test("usuário inativo não acessa nem processo geral", async () => {
  await assertFails(getDoc(doc(dbFor("inactive"), "processes", "general")));
});

test("conta sem ponteiro, ponteiro falsificado e vínculo duplicado falham fechados", async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "authIdentityLinks", "auth-forged"), { operationalUserId: "staffA" });
    await setDoc(doc(db, "authIdentityLinks", "auth-duplicate"), { operationalUserId: "staffA" });
  });
  await assertFails(getDoc(doc(dbForAuthUid("auth-unlinked"), "processes", "general")));
  await assertFails(getDoc(doc(dbForAuthUid("auth-forged"), "processes", "own")));
  await assertFails(getDoc(doc(dbForAuthUid("auth-duplicate"), "processes", "own")));
});

test("documento users com ID igual ao Auth UID não substitui vínculo administrativo", async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "users", "auth-legacy"), {
      id: "auth-legacy",
      status: "ATIVO",
      profile: "ADMINISTRADOR",
    });
  });
  await assertFails(getDoc(doc(dbForAuthUid("auth-legacy"), "processes", "general")));
});

test("ponteiros de identidade não podem ser lidos nem alterados pelo SDK cliente", async () => {
  const link = doc(dbFor("admin"), "authIdentityLinks", authUids.admin);
  await assertFails(getDoc(link));
  await assertFails(updateDoc(link, { operationalUserId: "staffA" }));
});

test("aprovações e auditorias de identidade são inacessíveis pelo SDK cliente", async () => {
  const db = dbFor("admin");
  await assertFails(setDoc(doc(db, "identityLinkApprovals", "forged"), { status: "APPROVED" }));
  await assertFails(setDoc(doc(db, "identityLinkAdminGrants", "forged"), { status: "ACTIVE" }));
  await assertFails(setDoc(doc(db, "identityLinkAuditLogs", "forged"), { type: "IDENTITY_LINK_CREATED" }));
  await assertFails(getDoc(doc(db, "identityLinkApprovals", "forged")));
  await assertFails(getDoc(doc(db, "identityLinkAdminGrants", "forged")));
  await assertFails(getDoc(doc(db, "identityLinkAuditLogs", "forged")));
  await assertFails(setDoc(doc(db, "identityAccessRequests", "forged"), { status: "PENDING" }));
  await assertFails(setDoc(doc(db, "identityAccessAuditLogs", "forged"), { type: "LOGIN_EMAIL_CONFIGURED" }));
});

test("administrador não altera Gmail ou estado de acesso diretamente pelo SDK", async () => {
  const user = doc(dbFor("admin"), "users", "staffA");
  await assertFails(updateDoc(user, { loginEmail: "forged@gmail.com" }));
  await assertFails(updateDoc(user, { accessStatus: "ATIVO" }));
});

test("cliente lê somente empresa vinculada", async () => {
  await assertSucceeds(getDoc(doc(dbFor("clientA"), "clients", "company-a")));
  await assertFails(getDoc(doc(dbFor("clientA"), "clients", "company-b")));
});

test("cliente acessa somente demanda de portal da própria empresa", async () => {
  await assertSucceeds(getDoc(doc(dbFor("clientA"), "tasks", "portal-a")));
  await assertFails(getDoc(doc(dbFor("clientB"), "tasks", "portal-a")));
});

test("criação e reatribuição exigem UID de colaborador ativo", async () => {
  const db = dbFor("staffA");
  await assertFails(setDoc(doc(db, "processes", "new-other"), { clienteId: "company-a", responsavelId: "staffB", auxiliarId: "Nenhum" }));
  await assertSucceeds(setDoc(doc(db, "processes", "new-own"), { clienteId: "company-a", responsavelId: "staffA", auxiliarId: "Nenhum" }));
  await assertSucceeds(setDoc(doc(db, "processes", "new-general"), { clienteId: "company-a", responsavelId: "Geral", auxiliarId: "Nenhum" }));
  await assertFails(setDoc(doc(db, "processes", "new-other-aux"), { clienteId: "company-a", responsavelId: "staffA", auxiliarId: "staffB" }));
  await assertFails(setDoc(doc(db, "processes", "invalid"), { clienteId: "company-a", responsavelId: "inactive", auxiliarId: "Nenhum" }));
  await assertFails(updateDoc(doc(db, "processes", "own"), { responsavelId: "staffB" }));
  await assertFails(updateDoc(doc(dbFor("manager"), "processes", "general"), { responsavelId: "staffB" }));
  await assertSucceeds(updateDoc(doc(dbFor("admin"), "processes", "general"), { responsavelId: "staffB" }));
});

test("funcionário altera próprio, Geral e sem responsável, mas não processo alheio", async () => {
  const db = dbFor("staffA");
  await assertSucceeds(updateDoc(doc(db, "processes", "own"), { situacao: "em_progresso" }));
  await assertSucceeds(updateDoc(doc(db, "processes", "general"), { situacao: "em_progresso" }));
  await assertSucceeds(updateDoc(doc(db, "processes", "unassigned"), { situacao: "em_progresso" }));
  await assertFails(updateDoc(doc(db, "processes", "other"), { situacao: "em_progresso" }));
  await assertFails(deleteDoc(doc(db, "processes", "own")));
});

test("SDK cliente não assume processo diretamente nem atribui terceiro", async () => {
  await assertFails(updateDoc(doc(dbFor("staffA"), "processes", "general"), { responsavelId: "staffA" }));
  await assertFails(updateDoc(doc(dbFor("staffA"), "processes", "unassigned"), { responsavelId: "staffB" }));
});

test("funcionário sem autorização não exclui cliente", async () => {
  await assertFails(deleteDoc(doc(dbFor("staffA"), "clients", "company-a")));
});

test("supervisor pode excluir cliente conforme perfil padrão", async () => {
  await assertSucceeds(deleteDoc(doc(dbFor("supervisor"), "clients", "company-b")));
});

test("funcionário não altera empresa nem campos imutáveis do processo", async () => {
  const process = doc(dbFor("staffA"), "processes", "own");
  await assertFails(updateDoc(process, { clienteId: "company-b" }));
  await assertFails(updateDoc(process, { criadoEm: "alterado" }));
  await assertFails(updateDoc(process, { duplicateKey: "forjado" }));
});

test("assistente não acessa financeiro e gestor autorizado preserva acesso", async () => {
  await assertFails(getDoc(doc(dbFor("staffA"), "payables", "payable-a")));
  await assertSucceeds(getDoc(doc(dbFor("manager"), "payables", "payable-a")));
});

test("logs de auditoria exigem identidade autenticada e são imutáveis", async () => {
  const db = dbFor("staffA");
  await assertFails(setDoc(doc(db, "processAuditLogs", "forged"), {
    id: "forged",
    processId: "own",
    actorId: "staffB",
  }));
  await assertSucceeds(setDoc(doc(db, "processAuditLogs", "valid"), {
    id: "valid",
    processId: "own",
    actorId: "staffA",
  }));
  await assertFails(updateDoc(doc(db, "processAuditLogs", "valid"), { actorId: "staffB" }));
  await assertSucceeds(getDoc(doc(db, "processAuditLogs", "other-log")));
  await assertFails(getDoc(doc(db, "taskAuditLogs", "other-task-log")));
});

test("auditoria financeira exige perfil financeiro e UID autenticado", async () => {
  await assertFails(setDoc(doc(dbFor("staffA"), "financeAuditLogs", "assistant-log"), {
    id: "assistant-log",
    actorId: "staffA",
  }));
  await assertFails(setDoc(doc(dbFor("manager"), "financeAuditLogs", "forged-finance-log"), {
    id: "forged-finance-log",
    actorId: "staffA",
  }));
  await assertSucceeds(setDoc(doc(dbFor("manager"), "financeAuditLogs", "manager-log"), {
    id: "manager-log",
    actorId: "manager",
  }));
  await assertFails(updateDoc(doc(dbFor("manager"), "financeAuditLogs", "manager-log"), { actorId: "staffA" }));
});

test("cofre e configurações respeitam os perfis padrão comprovados", async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "clientAccesses", "secret-a"), { clientId: "company-a" });
    await setDoc(doc(context.firestore(), "settings", "office"), { name: "office" });
  });
  await assertFails(getDoc(doc(dbFor("staffA"), "clientAccesses", "secret-a")));
  await assertSucceeds(getDoc(doc(dbFor("manager"), "clientAccesses", "secret-a")));
  await assertFails(getDoc(doc(dbFor("manager"), "settings", "office")));
  await assertSucceeds(getDoc(doc(dbFor("supervisor"), "settings", "office")));
});

test("demanda não permite troca de empresa, criador ou responsável por assistente", async () => {
  const task = doc(dbFor("staffA"), "tasks", "private-a");
  await assertFails(updateDoc(task, { clientId: "company-b" }));
  await assertFails(updateDoc(task, { criadorId: "staffB" }));
  await assertFails(updateDoc(task, { responsibleId: "staffB" }));
  await assertSucceeds(updateDoc(doc(dbFor("manager"), "tasks", "public"), { responsibleId: "staffA" }));
});

test("demanda não restrita é da equipe e restrita limita criador e responsável", async () => {
  const db = dbFor("staffA");
  await assertSucceeds(getDoc(doc(db, "tasks", "public")));
  await assertSucceeds(getDoc(doc(db, "tasks", "private-a")));
  await assertFails(getDoc(doc(db, "tasks", "private-b")));
});

test("consultas filtradas e ordenadas são compatíveis", async () => {
  const db = dbFor("staffA");
  const snapshot = await assertSucceeds(getDocs(query(collection(db, "processes"), where("responsavelId", "==", "staffA"), orderBy("prazo", "asc"))));
  assert.deepEqual(snapshot.docs.map((item) => item.id), ["own"]);
});

test("consulta composta de processos retorna somente UIDs autorizados e Geral", async () => {
  const db = dbFor("staffA");
  const snapshot = await assertSucceeds(getDocs(query(collection(db, "processes"), or(
    where("responsavelId", "==", "staffA"),
    where("auxiliarId", "==", "staffA"),
    where("responsavelId", "==", "Geral"),
  ))));
  assert.deepEqual(snapshot.docs.map((item) => item.id).sort(), ["general", "own"]);
});

test("consulta composta de demandas exclui demanda privada de outro UID", async () => {
  const db = dbFor("staffA");
  const snapshot = await assertSucceeds(getDocs(query(collection(db, "tasks"), or(
    where("restrita", "==", false),
    where("criadorId", "==", "staffA"),
    where("responsibleId", "==", "staffA"),
  ))));
  assert.deepEqual(snapshot.docs.map((item) => item.id).sort(), ["portal-a", "private-a", "public"]);
});

test("usuário não altera o próprio perfil", async () => {
  await assertFails(updateDoc(doc(dbFor("staffA"), "users", "staffA"), { profile: "ADMINISTRADOR" }));
});

test("assistente não lê dados administrativos de outros usuários", async () => {
  await assertFails(getDoc(doc(dbFor("staffA"), "users", "admin")));
  await assertSucceeds(getDoc(doc(dbFor("staffA"), "users", "staffA")));
  await assertFails(getDocs(collection(dbFor("staffA"), "users")));
  await assertSucceeds(getDocs(collection(dbFor("admin"), "users")));
});

test("administrador não vincula authUid pelo SDK cliente", async () => {
  await assertFails(updateDoc(doc(dbFor("admin"), "users", "staffA"), { authUid: authUids.admin }));
});

test("board_configs é legível pela equipe e gravável somente por perfil de configuração", async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "board_configs", "legalizacoes"), { columns: [] });
  });
  await assertSucceeds(getDoc(doc(dbFor("staffA"), "board_configs", "legalizacoes")));
  await assertFails(updateDoc(doc(dbFor("staffA"), "board_configs", "legalizacoes"), { columns: [{ id: "x" }] }));
  await assertSucceeds(updateDoc(doc(dbFor("supervisor"), "board_configs", "legalizacoes"), { columns: [{ id: "x" }] }));
});

test("acesso direto pelo SDK continua sujeito às regras", async () => {
  await assertSucceeds(getDoc(doc(dbFor("staffA"), "processes", "other")));
  await assertFails(updateDoc(doc(dbFor("staffA"), "processes", "other"), { situacao: "concluido" }));
});

test("coleções fiscais são bloqueadas para SDK cliente", async () => {
  await assertFails(getDoc(doc(dbFor("admin"), "fiscalCompanyConfigs", "111")));
});

test("coleção não inventariada é negada por padrão", async () => {
  await assertFails(getDoc(doc(dbFor("admin"), "unknownCollection", "unknown")));
});
