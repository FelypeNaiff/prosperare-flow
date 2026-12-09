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
  inactive: { fullName: "INATIVO", profile: "ASSISTENTE", status: "INATIVO" },
  clientA: { fullName: "CLIENTE A", profile: "CLIENTE", status: "ATIVO", cnpj: "111", allowedCnpjs: ["111"] },
  clientB: { fullName: "CLIENTE B", profile: "CLIENTE", status: "ATIVO", cnpj: "222", allowedCnpjs: ["222"] },
};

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
    for (const [id, data] of Object.entries(users)) await setDoc(doc(db, "users", id), { id, ...data });
    await Promise.all([
      setDoc(doc(db, "clients", "company-a"), { cnpj: "111", corporateName: "EMPRESA A" }),
      setDoc(doc(db, "clients", "company-b"), { cnpj: "222", corporateName: "EMPRESA B" }),
      setDoc(doc(db, "processes", "own"), { responsavelId: "staffA", auxiliarId: "Nenhum", clienteId: "company-a", prazo: "2026-12-01" }),
      setDoc(doc(db, "processes", "other"), { responsavelId: "staffB", auxiliarId: "Nenhum", clienteId: "company-b", prazo: "2026-12-02" }),
      setDoc(doc(db, "processes", "general"), { responsavelId: "Geral", auxiliarId: "Nenhum", clienteId: "company-a", prazo: "2026-12-03" }),
      setDoc(doc(db, "processes", "legacy"), { responsavelId: "NOME IGUAL", auxiliarId: "Nenhum", clienteId: "company-a", prazo: "2026-12-04" }),
      setDoc(doc(db, "tasks", "public"), { restrita: false, criadorId: "staffA", responsibleId: "staffB", clientId: "company-a" }),
      setDoc(doc(db, "tasks", "private-a"), { restrita: true, criadorId: "staffA", responsibleId: "staffA", clientId: "company-a" }),
      setDoc(doc(db, "tasks", "private-b"), { restrita: true, criadorId: "staffB", responsibleId: "staffB", clientId: "company-b" }),
      setDoc(doc(db, "tasks", "portal-a"), { restrita: false, criadorId: "clientA", responsibleId: "Geral", clientId: "111", origem: "PORTAL_CLIENTE" }),
      setDoc(doc(db, "fiscalCompanyConfigs", "111"), { clientId: "company-a" }),
      setDoc(doc(db, "payables", "payable-a"), { clientId: "company-a" }),
      setDoc(doc(db, "unknownCollection", "unknown"), { value: true }),
    ]);
  });
});

after(async () => environment.cleanup());

function dbFor(uid: keyof typeof users) {
  return environment.authenticatedContext(uid).firestore();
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

test("funcionário não acessa processo de outro UID", async () => {
  await assertFails(getDoc(doc(dbFor("staffA"), "processes", "other")));
});

test("homônimos e referência histórica por nome não concedem acesso", async () => {
  await assertFails(getDoc(doc(dbFor("staffA"), "processes", "legacy")));
  await assertFails(getDoc(doc(dbFor("staffB"), "processes", "legacy")));
});

test("usuário inativo não acessa nem processo geral", async () => {
  await assertFails(getDoc(doc(dbFor("inactive"), "processes", "general")));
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
  await assertSucceeds(setDoc(doc(db, "processes", "new"), { responsavelId: "staffB", auxiliarId: "Nenhum" }));
  await assertFails(setDoc(doc(db, "processes", "invalid"), { responsavelId: "inactive", auxiliarId: "Nenhum" }));
  await assertSucceeds(updateDoc(doc(db, "processes", "own"), { responsavelId: "staffB" }));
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

test("acesso direto pelo SDK continua sujeito às regras", async () => {
  await assertFails(getDoc(doc(dbFor("staffA"), "processes", "other")));
});

test("coleções fiscais são bloqueadas para SDK cliente", async () => {
  await assertFails(getDoc(doc(dbFor("admin"), "fiscalCompanyConfigs", "111")));
});

test("coleção não inventariada é negada por padrão", async () => {
  await assertFails(getDoc(doc(dbFor("admin"), "unknownCollection", "unknown")));
});
