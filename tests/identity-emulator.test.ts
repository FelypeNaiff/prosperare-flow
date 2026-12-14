import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { FieldValue, Timestamp } from "firebase-admin/firestore";

process.env.FIREBASE_USE_EMULATORS = "true";
process.env.FIREBASE_PROJECT_ID = "demo-prosperare-flow-identity";

let adminAuth: any;
let adminDb: any;
let AuthenticatedIdentityError: any;
let resolveIdentityForToken: any;
let authenticateFiscalRequest: any;
let identityRouteGet: any;
let activateIdentityLink: any;
let rollbackIdentityLink: any;
let IdentityLinkAdminError: any;
let teamAccessPost: any;
let teamAccessGet: any;
let accessRequestPost: any;
let sessionPost: any;
let authenticateOperationalSession: any;
let canAccessTeamManagement: any;
let operationalDirectoryGet: any;
let claimProcessPost: any;
let adminExecutorToken: string;
let felypeBootstrapToken: string;

const felypeId = "ZmkUQH6UULeieOeQqrmpJARK76B2";
const thalyssonCanonicalId = "IQd0FcRXSWUZdftKUl9ElQDrYwK2";
const thalyssonHistoricalId = "xbm3sap8h";
const authUids = ["auth-admin", "auth-admin-no-claim", "auth-a", "auth-b", "auth-inactive", "auth-unlinked", "auth-client", "auth-conflict", felypeId, thalyssonCanonicalId];
const operationalIds = ["operational-admin", "operational-admin-no-claim", "employee-a", "employee-b", "inactive-user", "client-user", "conflict-a", "conflict-b", felypeId, thalyssonCanonicalId, thalyssonHistoricalId];

function approvalWindow(minutes = 15) {
  const now = Date.now();
  return { createdAt: Timestamp.fromMillis(now - 1_000), expiresAt: Timestamp.fromMillis(now + minutes * 60_000 - 1_000) };
}

before(async () => {
  ({ adminAuth, adminDb } = await import("../src/lib/fiscal/firebase-admin"));
  ({ AuthenticatedIdentityError, resolveIdentityForToken, authenticateOperationalSession } = await import("../src/lib/auth/server-identity"));
  ({ canAccessTeamManagement } = await import("../src/lib/auth/team-route-access"));
  ({ authenticateFiscalRequest } = await import("../src/lib/fiscal/access"));
  ({ GET: identityRouteGet } = await import("../src/app/api/auth/identity/route"));
  ({ activateIdentityLink, rollbackIdentityLink, IdentityLinkAdminError } = await import("../src/lib/auth/identity-link-admin"));
  ({ POST: teamAccessPost, GET: teamAccessGet } = await import("../src/app/api/auth/team-access/route"));
  ({ POST: accessRequestPost } = await import("../src/app/api/auth/access-request/route"));
  ({ POST: sessionPost } = await import("../src/app/api/auth/session/route"));
  ({ GET: operationalDirectoryGet } = await import("../src/app/api/auth/operational-directory/route"));
  ({ POST: claimProcessPost } = await import("../src/app/api/processes/[processId]/claim/route"));
  for (const uid of authUids) await adminAuth.createUser({ uid, email: `${uid}@example.test`, password: "Test-only-123!" });
  await adminAuth.setCustomUserClaims("auth-admin", { identityLinkAdmin: true, operationalUserId: "operational-admin" });
  await adminAuth.setCustomUserClaims(felypeId, { identityLinkAdmin: true, operationalUserId: felypeId, preservedClaim: "kept" });
  const grantWindow = approvalWindow();
  await Promise.all([
    adminDb.collection("users").doc("operational-admin").set({ authUid: "auth-admin", status: "ATIVO", profile: "ADMINISTRADOR", pin: "1234" }),
    adminDb.collection("users").doc("operational-admin-no-claim").set({ authUid: "auth-admin-no-claim", status: "ATIVO", profile: "ADMINISTRADOR" }),
    adminDb.collection("users").doc("employee-a").set({ authUid: "auth-a", status: "ATIVO", profile: "ASSISTENTE", fullName: "MESMO NOME" }),
    adminDb.collection("users").doc("employee-b").set({ authUid: "auth-b", status: "ATIVO", profile: "ASSISTENTE", fullName: "MESMO NOME" }),
    adminDb.collection("users").doc("inactive-user").set({ authUid: "auth-inactive", status: "INATIVO", profile: "ASSISTENTE" }),
    adminDb.collection("users").doc("client-user").set({ authUid: "auth-client", status: "ATIVO", profile: "CLIENTE", allowedCnpjs: ["00000000000100"] }),
    adminDb.collection("users").doc("conflict-a").set({ authUid: "auth-conflict", status: "ATIVO", profile: "ASSISTENTE" }),
    adminDb.collection("users").doc("conflict-b").set({ authUid: "auth-other", status: "ATIVO", profile: "ASSISTENTE" }),
    adminDb.collection("users").doc(felypeId).set({ status: "ATIVO", profile: "ADMINISTRADOR", fullName: "FELYPE NAIFF" }),
    adminDb.collection("users").doc(thalyssonCanonicalId).set({ authUid: thalyssonCanonicalId, status: "ATIVO", profile: "ADMINISTRADOR", fullName: "THALYSSON LUIZ" }),
    adminDb.collection("users").doc(thalyssonHistoricalId).set({ status: "ATIVO", profile: "ADMINISTRADOR", fullName: "THALYSSON LUIZ", historicalMarker: true }),
    adminDb.collection("authIdentityLinks").doc("auth-admin").set({ operationalUserId: "operational-admin" }),
    adminDb.collection("authIdentityLinks").doc("auth-admin-no-claim").set({ operationalUserId: "operational-admin-no-claim" }),
    adminDb.collection("authIdentityLinks").doc("auth-a").set({ operationalUserId: "employee-a" }),
    adminDb.collection("authIdentityLinks").doc("auth-b").set({ operationalUserId: "employee-b" }),
    adminDb.collection("authIdentityLinks").doc("auth-inactive").set({ operationalUserId: "inactive-user" }),
    adminDb.collection("authIdentityLinks").doc("auth-client").set({ operationalUserId: "client-user" }),
    adminDb.collection("authIdentityLinks").doc("auth-conflict").set({ operationalUserId: "conflict-b" }),
    adminDb.collection("authIdentityLinks").doc(thalyssonCanonicalId).set({ operationalUserId: thalyssonCanonicalId }),
    adminDb.collection("identityLinkAdminGrants").doc("auth-admin").set({
      ...grantWindow, status: "ACTIVE", executorAuthUid: "auth-admin", operationalUserId: "operational-admin",
      allowedActions: ["CREATE_IDENTITY_LINK", "DEACTIVATE_IDENTITY_LINK", "ROLLBACK_IDENTITY_LINK"],
      approvedByAuthUid: "owner-auth", approvalReference: "emulator-admin-grant",
    }),
    adminDb.collection("identityLinkAdminGrants").doc(felypeId).set({
      ...grantWindow, status: "ACTIVE", executorAuthUid: felypeId, operationalUserId: felypeId,
      allowedActions: ["CREATE_IDENTITY_LINK", "DEACTIVATE_IDENTITY_LINK", "ROLLBACK_IDENTITY_LINK"],
      approvedByAuthUid: felypeId, approvalReference: "emulator-felype-bootstrap",
    }),
  ]);
  const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
  const response = await fetch(`http://${authEmulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "auth-admin@example.test", password: "Test-only-123!", returnSecureToken: true }),
  });
  adminExecutorToken = String((await response.json()).idToken || "");
  assert.ok(adminExecutorToken);
  const felypeResponse = await fetch(`http://${authEmulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: `${felypeId}@example.test`, password: "Test-only-123!", returnSecureToken: true }),
  });
  felypeBootstrapToken = String((await felypeResponse.json()).idToken || "");
  assert.ok(felypeBootstrapToken);
});

after(async () => {
  await Promise.all(operationalIds.map((id) => adminDb.collection("users").doc(id).delete()));
  await Promise.all(authUids.map((uid) => adminDb.collection("authIdentityLinks").doc(uid).delete()));
  await Promise.all(["auth-admin", felypeId].map((uid) => adminDb.collection("identityLinkAdminGrants").doc(uid).delete()));
  await Promise.all(authUids.map((uid) => adminAuth.deleteUser(uid)));
});

test("emulador resolve administrador, funcionário homônimo e cliente individualmente", async () => {
  const admin = await resolveIdentityForToken({ uid: "auth-admin" } as never);
  const first = await resolveIdentityForToken({ uid: "auth-a" } as never);
  const second = await resolveIdentityForToken({ uid: "auth-b" } as never);
  const client = await resolveIdentityForToken({ uid: "auth-client" } as never);
  assert.equal(admin.id, "operational-admin");
  assert.equal("pin" in admin, false);
  assert.equal(first.id, "employee-a");
  assert.equal(second.id, "employee-b");
  assert.equal(client.profile, "CLIENTE");
});

test("emulador bloqueia inativo, conta sem vínculo e ponteiro sem reciprocidade", async () => {
  await assert.rejects(() => resolveIdentityForToken({ uid: "auth-inactive" } as never), AuthenticatedIdentityError);
  await assert.rejects(() => resolveIdentityForToken({ uid: "auth-unlinked" } as never), AuthenticatedIdentityError);
  await assert.rejects(() => resolveIdentityForToken({ uid: "auth-conflict" } as never), AuthenticatedIdentityError);
});

test("sessão server-side bloqueia ASSISTENTE e permite ADMINISTRADOR em Gestão de Equipes", async () => {
  const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
  async function sessionFor(email: string) {
    const signIn = await fetch(`http://${authEmulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "Test-only-123!", returnSecureToken: true }),
    });
    const token = String((await signIn.json()).idToken || "");
    const response = await sessionPost(new Request("http://localhost/api/auth/session", {
      method: "POST", headers: { Authorization: `Bearer ${token}` },
    }));
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie")?.match(/prosperare_operational_session=([^;]+)/)?.[1];
    assert.ok(cookie);
    return { token, session: decodeURIComponent(cookie) };
  }

  const assistant = await sessionFor("auth-a@example.test");
  const assistantIdentity = await authenticateOperationalSession(assistant.session);
  assert.equal(canAccessTeamManagement(assistantIdentity.profile), false);

  const admin = await sessionFor("auth-admin@example.test");
  const adminIdentity = await authenticateOperationalSession(admin.session);
  assert.equal(canAccessTeamManagement(adminIdentity.profile), true);

  const directoryResponse = await operationalDirectoryGet(new Request("http://localhost/api/auth/operational-directory", {
    headers: { Authorization: `Bearer ${assistant.token}` },
  }));
  assert.equal(directoryResponse.status, 200);
  const directoryPayload = await directoryResponse.json();
  assert.ok(directoryPayload.users.length > 0);
  assert.equal(directoryPayload.users.some((item: any) => item.authUid || item.loginEmail || item.pin), false);
});

test("assunção server-side é atômica, auditada e identifica o executor real", async () => {
  const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
  async function tokenFor(email: string) {
    const response = await fetch(`http://${authEmulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "Test-only-123!", returnSecureToken: true }),
    });
    return String((await response.json()).idToken || "");
  }
  await adminDb.collection("processes").doc("claim-race").set({ responsavelId: "Geral", clienteId: "company-test" });
  const [tokenA, tokenB] = await Promise.all([tokenFor("auth-a@example.test"), tokenFor("auth-b@example.test")]);
  const requestFor = (token: string) => claimProcessPost(new Request("http://localhost/api/processes/claim-race/claim", {
    method: "POST", headers: { Authorization: `Bearer ${token}` },
  }), { params: Promise.resolve({ processId: "claim-race" }) });
  const responses = await Promise.all([requestFor(tokenA), requestFor(tokenB)]);
  assert.equal(responses.filter((response: Response) => response.status === 200).length, 1);
  assert.equal(responses.filter((response: Response) => response.status === 409).length, 1);
  const claimedProcess = (await adminDb.collection("processes").doc("claim-race").get()).data();
  assert.ok(["employee-a", "employee-b"].includes(claimedProcess?.responsavelId));
  const audits = await adminDb.collection("processAuditLogs").where("processId", "==", "claim-race").get();
  assert.equal(audits.size, 1);
  assert.equal(audits.docs[0].data().actorId, claimedProcess?.responsavelId);
  await Promise.all(audits.docs.map((item: any) => item.ref.delete()));
  await adminDb.collection("processes").doc("claim-race").delete();
});

test("primeiro login e login repetido sem vínculo não criam nem promovem users", async () => {
  await assert.rejects(() => resolveIdentityForToken({ uid: "auth-unlinked" } as never), AuthenticatedIdentityError);
  await assert.rejects(() => resolveIdentityForToken({ uid: "auth-unlinked" } as never), AuthenticatedIdentityError);
  const snapshot = await adminDb.collection("users").doc("auth-unlinked").get();
  assert.equal(snapshot.exists, false);
});

test("THALYSSON resolve somente o cadastro canônico e preserva o histórico", async () => {
  const identity = await resolveIdentityForToken({ uid: thalyssonCanonicalId } as never);
  assert.equal(identity.id, thalyssonCanonicalId);
  const historical = await adminDb.collection("users").doc(thalyssonHistoricalId).get();
  assert.equal(historical.exists, true);
  assert.equal(historical.data()?.historicalMarker, true);
  assert.equal(historical.data()?.authUid, undefined);
});

test("rota fiscal server-side usa a mesma identidade vinculada e não expõe PIN", async () => {
  const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
  const signInResponse = await fetch(`http://${authEmulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "auth-admin@example.test", password: "Test-only-123!", returnSecureToken: true }),
  });
  const signIn = await signInResponse.json() as { idToken: string };
  assert.ok(signIn.idToken);
  const request = new Request("http://localhost/api/auth/identity", { headers: { Authorization: `Bearer ${signIn.idToken}` } });
  const actor = await authenticateFiscalRequest(request);
  assert.equal(actor.profile.id, "operational-admin");
  assert.equal("pin" in actor.profile, false);
  const response = await identityRouteGet(request);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") || "", /private, no-store/);
});

test("bootstrap fictício de FELYPE cria os dois lados, consome aprovação e é idempotente", async () => {
  await adminDb.collection("identityLinkApprovals").doc("approval-felype").set({
    ...approvalWindow(),
    status: "APPROVED",
    action: "CREATE_IDENTITY_LINK",
    authUid: felypeId,
    operationalUserId: felypeId,
    approvedByAuthUid: felypeId,
    approvedByOperationalUserId: felypeId,
    approvalReference: "owner-approval-felype-emulator",
  });
  const input = {
    authUid: felypeId,
    operationalUserId: felypeId,
    executorIdToken: felypeBootstrapToken,
    approvalId: "approval-felype",
    operationId: "link-felype-001",
  };
  const created = await activateIdentityLink(adminDb, adminAuth, input);
  const repeated = await activateIdentityLink(adminDb, adminAuth, input);
  assert.equal(created.status, "CREATED");
  assert.equal(repeated.status, "ALREADY_LINKED");
  assert.equal((await adminDb.collection("authIdentityLinks").doc(felypeId).get()).data()?.operationalUserId, felypeId);
  assert.equal((await adminDb.collection("users").doc(felypeId).get()).data()?.authUid, felypeId);
  assert.equal((await adminDb.collection("identityLinkAuditLogs").doc("link-felype-001").get()).exists, true);
  const approval = (await adminDb.collection("identityLinkApprovals").doc("approval-felype").get()).data();
  assert.equal(approval?.status, "CONSUMED");
  assert.equal(approval?.consumedByOperationId, "link-felype-001");
  assert.equal(approval?.executorAuthUid, felypeId);
  await assert.rejects(() => activateIdentityLink(adminDb, adminAuth, { ...input, operationId: "link-felype-reuse" }), IdentityLinkAdminError);
  await adminDb.collection("identityLinkAuditLogs").doc("link-felype-001").delete();
  await adminDb.collection("identityLinkApprovals").doc("approval-felype").delete();
  await adminDb.collection("authIdentityLinks").doc(felypeId).delete();
  await adminDb.collection("users").doc(felypeId).update({ authUid: FieldValue.delete() });
});

test("ativação bloqueia conflitos nos dois sentidos sem escrita parcial", async () => {
  await adminAuth.createUser({ uid: "auth-conflicting", email: "auth-conflicting@example.test", password: "Test-only-123!" });
  await adminDb.collection("users").doc("employee-conflicting").set({ authUid: "another-auth", status: "ATIVO", profile: "ASSISTENTE" });
  await adminDb.collection("identityLinkApprovals").doc("approval-conflict").set({
    ...approvalWindow(),
    status: "APPROVED",
    action: "CREATE_IDENTITY_LINK",
    authUid: "auth-conflicting",
    operationalUserId: "employee-conflicting",
    approvedByAuthUid: "owner-auth",
    approvedByOperationalUserId: "owner-operational",
  });
  await assert.rejects(() => activateIdentityLink(adminDb, adminAuth, {
    authUid: "auth-conflicting",
    operationalUserId: "employee-conflicting",
    executorIdToken: adminExecutorToken,
    approvalId: "approval-conflict",
    operationId: "link-conflict-001",
  }), (error: any) => error instanceof IdentityLinkAdminError && error.code === "CONFLICT");
  assert.equal((await adminDb.collection("authIdentityLinks").doc("auth-conflicting").get()).exists, false);
  assert.equal((await adminDb.collection("identityLinkAuditLogs").doc("link-conflict-001").get()).exists, false);
  await adminDb.collection("identityLinkApprovals").doc("approval-conflict").delete();
  await adminDb.collection("users").doc("employee-conflicting").delete();
  await adminAuth.deleteUser("auth-conflicting");
});

test("rollback restaura o estado anterior e bloqueia recuperação sobre estado divergente", async () => {
  await adminAuth.createUser({ uid: "auth-rollback", email: "auth-rollback@example.test", password: "Test-only-123!" });
  await adminDb.collection("users").doc("employee-rollback").set({ status: "ATIVO", profile: "ASSISTENTE" });
  await adminDb.collection("identityLinkApprovals").doc("approval-rollback-create").set({
    ...approvalWindow(),
    status: "APPROVED",
    action: "CREATE_IDENTITY_LINK",
    authUid: "auth-rollback",
    operationalUserId: "employee-rollback",
    approvedByAuthUid: "owner-auth",
    approvedByOperationalUserId: "owner-operational",
  });
  await activateIdentityLink(adminDb, adminAuth, {
    authUid: "auth-rollback",
    operationalUserId: "employee-rollback",
    executorIdToken: adminExecutorToken,
    approvalId: "approval-rollback-create",
    operationId: "link-rollback-001",
  });
  await adminDb.collection("identityLinkApprovals").doc("approval-rollback").set({
    ...approvalWindow(),
    status: "APPROVED",
    action: "ROLLBACK_IDENTITY_LINK",
    authUid: "auth-rollback",
    operationalUserId: "employee-rollback",
    sourceOperationId: "link-rollback-001",
    approvedByAuthUid: "owner-auth",
    approvedByOperationalUserId: "owner-operational",
  });
  const rollbackInput = {
    executorIdToken: adminExecutorToken,
    approvalId: "approval-rollback",
    operationId: "link-rollback-001",
    rollbackOperationId: "rollback-001",
  };
  const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
  const commonResponse = await fetch(`http://${authEmulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "auth-a@example.test", password: "Test-only-123!", returnSecureToken: true }),
  });
  const commonUserToken = String((await commonResponse.json()).idToken || "");
  await assert.rejects(
    () => rollbackIdentityLink(adminDb, adminAuth, { ...rollbackInput, executorIdToken: commonUserToken }),
    (error: any) => error instanceof IdentityLinkAdminError && error.code === "UNAUTHORIZED",
  );
  const rolledBack = await rollbackIdentityLink(adminDb, adminAuth, rollbackInput);
  assert.equal(rolledBack.status, "ROLLED_BACK");
  assert.equal((await adminDb.collection("authIdentityLinks").doc("auth-rollback").get()).exists, false);
  assert.equal((await adminDb.collection("users").doc("employee-rollback").get()).data()?.authUid, undefined);
  assert.equal((await rollbackIdentityLink(adminDb, adminAuth, rollbackInput)).status, "ROLLED_BACK");
  await adminDb.collection("identityLinkAuditLogs").doc("link-rollback-001").delete();
  await adminDb.collection("identityLinkAuditLogs").doc("rollback-001").delete();
  await adminDb.collection("identityLinkApprovals").doc("approval-rollback-create").delete();
  await adminDb.collection("identityLinkApprovals").doc("approval-rollback").delete();
  await adminDb.collection("users").doc("employee-rollback").delete();
  await adminAuth.deleteUser("auth-rollback");
});

test("migração interrompida pode ser retomada e revertida sem trocar o ID operacional ou históricos", async () => {
  const authUid = "auth-resumable";
  const operationalUserId = "employee-resumable";
  await adminAuth.createUser({ uid: authUid, email: "auth-resumable@example.test", password: "Test-only-123!" });
  await adminDb.collection("users").doc(operationalUserId).set({
    status: "ATIVO",
    profile: "ASSISTENTE",
    fullName: "FUNCIONÁRIO LEGADO RETOMÁVEL",
    loginEmail: "auth-resumable@example.test",
  });
  await Promise.all([
    adminDb.collection("processes").doc("process-resumable-history").set({ responsavelId: operationalUserId, clienteId: "company-test" }),
    adminDb.collection("internalDemands").doc("demand-resumable-history").set({ responsavelId: operationalUserId, criadorId: operationalUserId }),
  ]);
  const backup = (await adminDb.collection("users").doc(operationalUserId).get()).data();
  await adminDb.collection("identityLinkApprovals").doc("approval-resumable-create").set({
    ...approvalWindow(),
    status: "APPROVED",
    action: "CREATE_IDENTITY_LINK",
    authUid,
    operationalUserId,
    approvedByAuthUid: "owner-auth",
    approvedByOperationalUserId: "owner-operational",
    approvalReference: "resume-after-checkpoint-emulator",
  });

  assert.equal((await adminDb.collection("authIdentityLinks").doc(authUid).get()).exists, false);
  assert.equal((await adminDb.collection("users").doc(operationalUserId).get()).data()?.authUid, undefined);
  assert.deepEqual((await adminDb.collection("users").doc(operationalUserId).get()).data(), backup);

  const activationInput = {
    authUid,
    operationalUserId,
    executorIdToken: adminExecutorToken,
    approvalId: "approval-resumable-create",
    operationId: "link-resumable-001",
  };
  assert.equal((await activateIdentityLink(adminDb, adminAuth, activationInput)).status, "CREATED");
  assert.equal((await activateIdentityLink(adminDb, adminAuth, activationInput)).status, "ALREADY_LINKED");
  assert.equal((await adminDb.collection("users").doc(operationalUserId).get()).data()?.authUid, authUid);
  assert.equal((await adminDb.collection("authIdentityLinks").doc(authUid).get()).data()?.operationalUserId, operationalUserId);
  assert.equal((await adminDb.collection("processes").doc("process-resumable-history").get()).data()?.responsavelId, operationalUserId);
  assert.equal((await adminDb.collection("internalDemands").doc("demand-resumable-history").get()).data()?.responsavelId, operationalUserId);

  await adminDb.collection("identityLinkApprovals").doc("approval-resumable-rollback").set({
    ...approvalWindow(),
    status: "APPROVED",
    action: "ROLLBACK_IDENTITY_LINK",
    authUid,
    operationalUserId,
    sourceOperationId: "link-resumable-001",
    approvedByAuthUid: "owner-auth",
    approvedByOperationalUserId: "owner-operational",
    approvalReference: "independent-rollback-emulator",
  });
  assert.equal((await rollbackIdentityLink(adminDb, adminAuth, {
    executorIdToken: adminExecutorToken,
    approvalId: "approval-resumable-rollback",
    operationId: "link-resumable-001",
    rollbackOperationId: "rollback-resumable-001",
  })).status, "ROLLED_BACK");
  const restoredUser = (await adminDb.collection("users").doc(operationalUserId).get()).data();
  assert.equal(restoredUser?.authUid, undefined);
  assert.equal(restoredUser?.fullName, backup?.fullName);
  assert.equal((await adminDb.collection("authIdentityLinks").doc(authUid).get()).exists, false);
  assert.equal((await adminDb.collection("processes").doc("process-resumable-history").get()).data()?.responsavelId, operationalUserId);
  assert.equal((await adminDb.collection("internalDemands").doc("demand-resumable-history").get()).data()?.responsavelId, operationalUserId);

  await Promise.all([
    adminDb.collection("identityLinkAuditLogs").doc("link-resumable-001").delete(),
    adminDb.collection("identityLinkAuditLogs").doc("rollback-resumable-001").delete(),
    adminDb.collection("identityLinkApprovals").doc("approval-resumable-create").delete(),
    adminDb.collection("identityLinkApprovals").doc("approval-resumable-rollback").delete(),
    adminDb.collection("processes").doc("process-resumable-history").delete(),
    adminDb.collection("internalDemands").doc("demand-resumable-history").delete(),
    adminDb.collection("users").doc(operationalUserId).delete(),
  ]);
  await adminAuth.deleteUser(authUid);
});

test("usuário comum não executa vínculo mesmo com aprovação compatível", async () => {
  const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
  const response = await fetch(`http://${authEmulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "auth-a@example.test", password: "Test-only-123!", returnSecureToken: true }),
  });
  const commonUserToken = String((await response.json()).idToken || "");
  await adminAuth.createUser({ uid: "auth-denied", email: "auth-denied@example.test", password: "Test-only-123!" });
  await adminDb.collection("users").doc("employee-denied").set({ status: "ATIVO", profile: "ASSISTENTE" });
  await adminDb.collection("identityLinkApprovals").doc("approval-denied").set({
    ...approvalWindow(),
    status: "APPROVED",
    action: "CREATE_IDENTITY_LINK",
    authUid: "auth-denied",
    operationalUserId: "employee-denied",
    approvedByAuthUid: "owner-auth",
    approvedByOperationalUserId: "owner-operational",
  });
  await assert.rejects(() => activateIdentityLink(adminDb, adminAuth, {
    authUid: "auth-denied",
    operationalUserId: "employee-denied",
    executorIdToken: commonUserToken,
    approvalId: "approval-denied",
    operationId: "link-denied-001",
  }), (error: any) => error instanceof IdentityLinkAdminError && error.code === "UNAUTHORIZED");
  assert.equal((await adminDb.collection("authIdentityLinks").doc("auth-denied").get()).exists, false);
  await adminDb.collection("identityLinkApprovals").doc("approval-denied").delete();
  await adminDb.collection("users").doc("employee-denied").delete();
  await adminAuth.deleteUser("auth-denied");
});

test("aprovação vencida ou revogada é recusada sem escrita", async () => {
  await adminAuth.createUser({ uid: "auth-expired", email: "auth-expired@example.test", password: "Test-only-123!" });
  await adminDb.collection("users").doc("employee-expired").set({ status: "ATIVO", profile: "ASSISTENTE" });
  for (const [approvalId, status] of [["approval-expired", "APPROVED"], ["approval-revoked", "REVOKED"]] as const) {
    const now = Date.now();
    await adminDb.collection("identityLinkApprovals").doc(approvalId).set({
      status,
      action: "CREATE_IDENTITY_LINK",
      authUid: "auth-expired",
      operationalUserId: "employee-expired",
      approvedByAuthUid: "owner-auth",
      approvedByOperationalUserId: "owner-operational",
      createdAt: Timestamp.fromMillis(now - 20 * 60_000),
      expiresAt: Timestamp.fromMillis(now - 5 * 60_000),
    });
    await assert.rejects(() => activateIdentityLink(adminDb, adminAuth, {
      authUid: "auth-expired",
      operationalUserId: "employee-expired",
      executorIdToken: adminExecutorToken,
      approvalId,
      operationId: `link-${approvalId}`,
    }), (error: any) => error instanceof IdentityLinkAdminError && error.code === "UNAUTHORIZED");
    await adminDb.collection("identityLinkApprovals").doc(approvalId).delete();
  }
  assert.equal((await adminDb.collection("authIdentityLinks").doc("auth-expired").get()).exists, false);
  assert.equal((await adminDb.collection("users").doc("employee-expired").get()).data()?.authUid, undefined);
  await adminDb.collection("users").doc("employee-expired").delete();
  await adminAuth.deleteUser("auth-expired");
});

test("duas ativações concorrentes consomem a aprovação uma única vez", async () => {
  await adminAuth.createUser({ uid: "auth-concurrent", email: "auth-concurrent@example.test", password: "Test-only-123!" });
  await adminDb.collection("users").doc("employee-concurrent").set({ status: "ATIVO", profile: "ASSISTENTE" });
  await adminDb.collection("identityLinkApprovals").doc("approval-concurrent").set({
    ...approvalWindow(),
    status: "APPROVED",
    action: "CREATE_IDENTITY_LINK",
    authUid: "auth-concurrent",
    operationalUserId: "employee-concurrent",
    approvedByAuthUid: "owner-auth",
    approvedByOperationalUserId: "owner-operational",
  });
  const base = {
    authUid: "auth-concurrent",
    operationalUserId: "employee-concurrent",
    executorIdToken: adminExecutorToken,
    approvalId: "approval-concurrent",
  };
  const results = await Promise.allSettled([
    activateIdentityLink(adminDb, adminAuth, { ...base, operationId: "link-concurrent-a" }),
    activateIdentityLink(adminDb, adminAuth, { ...base, operationId: "link-concurrent-b" }),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.filter((result) => result.status === "rejected").length, 1);
  const approval = (await adminDb.collection("identityLinkApprovals").doc("approval-concurrent").get()).data();
  assert.equal(approval?.status, "CONSUMED");
  assert.ok(["link-concurrent-a", "link-concurrent-b"].includes(approval?.consumedByOperationId));
  await adminDb.collection("identityLinkAuditLogs").doc(approval?.consumedByOperationId).delete();
  await adminDb.collection("identityLinkApprovals").doc("approval-concurrent").delete();
  await adminDb.collection("authIdentityLinks").doc("auth-concurrent").delete();
  await adminDb.collection("users").doc("employee-concurrent").delete();
  await adminAuth.deleteUser("auth-concurrent");
});

test("bootstrap preserva claims anteriores e a revogação remove o privilégio temporário", async () => {
  const beforeClaims = (await adminAuth.getUser(felypeId)).customClaims || {};
  assert.equal(beforeClaims.preservedClaim, "kept");
  assert.equal(beforeClaims.identityLinkAdmin, true);
  const restoredClaims = { ...beforeClaims };
  delete restoredClaims.identityLinkAdmin;
  delete restoredClaims.operationalUserId;
  await adminAuth.setCustomUserClaims(felypeId, restoredClaims);
  const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
  const response = await fetch(`http://${authEmulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: `${felypeId}@example.test`, password: "Test-only-123!", returnSecureToken: true }),
  });
  const tokenAfterRevocation = String((await response.json()).idToken || "");
  await assert.rejects(() => activateIdentityLink(adminDb, adminAuth, {
    authUid: felypeId,
    operationalUserId: felypeId,
    executorIdToken: tokenAfterRevocation,
    approvalId: "not-used",
    operationId: "not-used",
  }), (error: any) => error instanceof IdentityLinkAdminError && error.code === "UNAUTHORIZED");
  assert.deepEqual((await adminAuth.getUser(felypeId)).customClaims, { preservedClaim: "kept" });
});

test("Gestão de Equipes configura Gmail, impede duplicidade e ativa somente após confirmação", async () => {
  await adminAuth.createUser({ uid: "auth-team-access", email: "funcionario.flow@gmail.com", password: "Test-only-123!", emailVerified: true });
  await adminDb.collection("users").doc("employee-team-access").set({ status: "ATIVO", profile: "ASSISTENTE", fullName: "FUNCIONÁRIO TESTE" });
  await adminDb.collection("users").doc("employee-team-duplicate").set({ status: "ATIVO", profile: "ASSISTENTE", fullName: "HOMÔNIMO TESTE" });
  const adminRequest = (body: Record<string, unknown>) => new Request("http://localhost/api/auth/team-access", {
    method: "POST", headers: { Authorization: `Bearer ${adminExecutorToken}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const createdResponse = await teamAccessPost(adminRequest({
    action: "CREATE_USER", fullName: "NOVO FUNCIONÁRIO", loginEmail: "novo.cadastro@gmail.com",
    profile: "ASSISTENTE", departmentIds: ["Fiscal"],
  }));
  assert.equal(createdResponse.status, 201);
  const createdPayload = await createdResponse.json() as { operationalUserId: string };
  const createdUser = await adminDb.collection("users").doc(createdPayload.operationalUserId).get();
  assert.equal(createdUser.data()?.profile, "ASSISTENTE");
  const duplicateCreate = await teamAccessPost(adminRequest({
    action: "CREATE_USER", fullName: "NÃO DEVE EXISTIR", loginEmail: "novo.cadastro@gmail.com",
    profile: "ADMINISTRADOR", departmentIds: [],
  }));
  assert.equal(duplicateCreate.status, 400);
  assert.equal((await adminDb.collection("users").where("loginEmail", "==", "novo.cadastro@gmail.com").get()).size, 1);
  const configured = await teamAccessPost(adminRequest({ action: "CONFIGURE_EMAIL", operationalUserId: "employee-team-access", loginEmail: "funcionario.flow@gmail.com" }));
  assert.equal(configured.status, 200);
  const duplicate = await teamAccessPost(adminRequest({ action: "CONFIGURE_EMAIL", operationalUserId: "employee-team-duplicate", loginEmail: "funcionario.flow@gmail.com" }));
  assert.equal(duplicate.status, 400);

  const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
  const signIn = await fetch(`http://${authEmulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "funcionario.flow@gmail.com", password: "Test-only-123!", returnSecureToken: true }),
  });
  const employeeToken = String((await signIn.json()).idToken || "");
  const requested = await accessRequestPost(new Request("http://localhost/api/auth/access-request", {
    method: "POST", headers: { Authorization: `Bearer ${employeeToken}` },
  }));
  assert.equal(requested.status, 202);
  const repeatedRequest = await accessRequestPost(new Request("http://localhost/api/auth/access-request", {
    method: "POST", headers: { Authorization: `Bearer ${employeeToken}` },
  }));
  assert.equal(repeatedRequest.status, 202);
  assert.equal((await adminDb.collection("users").doc("auth-team-access").get()).exists, false);

  const activated = await teamAccessPost(adminRequest({
    action: "ACTIVATE", operationalUserId: "employee-team-access", authUid: "auth-team-access", confirmedIdentity: true,
  }));
  assert.equal(activated.status, 200);
  const identity = await resolveIdentityForToken({ uid: "auth-team-access" } as never);
  assert.equal(identity.id, "employee-team-access");
  assert.equal(identity.profile, "ASSISTENTE");

  const blocked = await teamAccessPost(adminRequest({ action: "BLOCK", operationalUserId: "employee-team-access", confirmedIdentity: true }));
  assert.equal(blocked.status, 200);
  await assert.rejects(() => resolveIdentityForToken({ uid: "auth-team-access" } as never), AuthenticatedIdentityError);
  const deactivationAudit = (await adminDb.collection("identityLinkAuditLogs")
    .where("operationalUserId", "==", "employee-team-access").where("type", "==", "IDENTITY_LINK_DEACTIVATED").limit(1).get()).docs[0];
  await adminDb.collection("identityLinkApprovals").doc("approval-team-rollback").set({
    ...approvalWindow(), status: "APPROVED", action: "ROLLBACK_IDENTITY_LINK",
    authUid: "auth-team-access", operationalUserId: "employee-team-access", sourceOperationId: deactivationAudit.id,
    approvedByAuthUid: "owner-auth", approvedByOperationalUserId: "owner-operational",
  });
  const restored = await rollbackIdentityLink(adminDb, adminAuth, {
    executorIdToken: adminExecutorToken, approvalId: "approval-team-rollback",
    operationId: deactivationAudit.id, rollbackOperationId: "team-rollback-001",
  });
  assert.equal(restored.status, "ROLLED_BACK");
  assert.equal((await resolveIdentityForToken({ uid: "auth-team-access" } as never)).id, "employee-team-access");
  const blockedAgain = await teamAccessPost(adminRequest({ action: "BLOCK", operationalUserId: "employee-team-access", confirmedIdentity: true }));
  assert.equal(blockedAgain.status, 200);
  const reconfigured = await teamAccessPost(adminRequest({ action: "CONFIGURE_EMAIL", operationalUserId: "employee-team-access", loginEmail: "novo.funcionario@gmail.com" }));
  assert.equal(reconfigured.status, 200);
  const preservedUser = await adminDb.collection("users").doc("employee-team-access").get();
  assert.equal(preservedUser.exists, true);
  assert.equal(preservedUser.data()?.fullName, "FUNCIONÁRIO TESTE");

  const audits = await adminDb.collection("identityLinkAuditLogs").where("operationalUserId", "==", "employee-team-access").get();
  await Promise.all(audits.docs.map((item: any) => item.ref.delete()));
  const approvals = await adminDb.collection("identityLinkApprovals").where("operationalUserId", "==", "employee-team-access").get();
  await Promise.all(approvals.docs.map((item: any) => item.ref.delete()));
  const accessAudits = await adminDb.collection("identityAccessAuditLogs").where("operationalUserId", "==", "employee-team-access").get();
  await Promise.all(accessAudits.docs.map((item: any) => item.ref.delete()));
  await adminDb.collection("identityAccessRequests").doc("auth-team-access").delete();
  await adminDb.collection("identityAccessAuditLogs").where("operationalUserId", "==", createdPayload.operationalUserId).get()
    .then((snapshot: any) => Promise.all(snapshot.docs.map((item: any) => item.ref.delete())));
  await adminDb.collection("users").doc(createdPayload.operationalUserId).delete();
  await adminDb.collection("users").doc("employee-team-access").delete();
  await adminDb.collection("users").doc("employee-team-duplicate").delete();
  await adminAuth.deleteUser("auth-team-access");
});

test("claim sem concessão ativa e concessão revogada não autorizam a interface", async () => {
  const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
  const noClaimSignIn = await fetch(`http://${authEmulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "auth-admin-no-claim@example.test", password: "Test-only-123!", returnSecureToken: true }),
  });
  const noClaimToken = String((await noClaimSignIn.json()).idToken || "");
  const withoutClaim = await teamAccessGet(new Request("http://localhost/api/auth/team-access", {
    headers: { Authorization: `Bearer ${noClaimToken}` },
  }));
  assert.equal(withoutClaim.status, 200);
  assert.equal((await withoutClaim.json()).administrativeAuthorization, false);
  const grantRef = adminDb.collection("identityLinkAdminGrants").doc("auth-admin");
  const original = (await grantRef.get()).data();
  await grantRef.update({ status: "REVOKED" });
  const response = await teamAccessGet(new Request("http://localhost/api/auth/team-access", {
    headers: { Authorization: `Bearer ${adminExecutorToken}` },
  }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).administrativeAuthorization, false);
  await grantRef.set(original);
});

test("procedimento recusa ambiente administrativo não habilitado", async () => {
  const previousEmulatorMode = process.env.FIREBASE_USE_EMULATORS;
  const previousAdminMode = process.env.IDENTITY_LINK_ADMIN_ENABLED;
  process.env.FIREBASE_USE_EMULATORS = "false";
  delete process.env.IDENTITY_LINK_ADMIN_ENABLED;
  try {
    await assert.rejects(() => activateIdentityLink(adminDb, adminAuth, {
      authUid: "auth-a",
      operationalUserId: "employee-a",
      executorIdToken: adminExecutorToken,
      approvalId: "not-used",
      operationId: "not-used",
    }), (error: any) => error instanceof IdentityLinkAdminError && error.code === "UNAUTHORIZED");
  } finally {
    process.env.FIREBASE_USE_EMULATORS = previousEmulatorMode;
    if (previousAdminMode === undefined) delete process.env.IDENTITY_LINK_ADMIN_ENABLED;
    else process.env.IDENTITY_LINK_ADMIN_ENABLED = previousAdminMode;
  }
});
