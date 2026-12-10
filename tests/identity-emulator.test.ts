import assert from "node:assert/strict";
import test, { after, before } from "node:test";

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
let adminExecutorToken: string;

const thalyssonCanonicalId = "IQd0FcRXSWUZdftKUl9ElQDrYwK2";
const thalyssonHistoricalId = "xbm3sap8h";
const authUids = ["auth-admin", "auth-a", "auth-b", "auth-inactive", "auth-unlinked", "auth-client", "auth-conflict", thalyssonCanonicalId];
const operationalIds = ["operational-admin", "employee-a", "employee-b", "inactive-user", "client-user", "conflict-a", "conflict-b", thalyssonCanonicalId, thalyssonHistoricalId];

before(async () => {
  ({ adminAuth, adminDb } = await import("../src/lib/fiscal/firebase-admin"));
  ({ AuthenticatedIdentityError, resolveIdentityForToken } = await import("../src/lib/auth/server-identity"));
  ({ authenticateFiscalRequest } = await import("../src/lib/fiscal/access"));
  ({ GET: identityRouteGet } = await import("../src/app/api/auth/identity/route"));
  ({ activateIdentityLink, rollbackIdentityLink, IdentityLinkAdminError } = await import("../src/lib/auth/identity-link-admin"));
  for (const uid of authUids) await adminAuth.createUser({ uid, email: `${uid}@example.test`, password: "Test-only-123!" });
  await adminAuth.setCustomUserClaims("auth-admin", { identityLinkAdmin: true, operationalUserId: "operational-admin" });
  await Promise.all([
    adminDb.collection("users").doc("operational-admin").set({ authUid: "auth-admin", status: "ATIVO", profile: "ADMINISTRADOR", pin: "1234" }),
    adminDb.collection("users").doc("employee-a").set({ authUid: "auth-a", status: "ATIVO", profile: "ASSISTENTE", fullName: "MESMO NOME" }),
    adminDb.collection("users").doc("employee-b").set({ authUid: "auth-b", status: "ATIVO", profile: "ASSISTENTE", fullName: "MESMO NOME" }),
    adminDb.collection("users").doc("inactive-user").set({ authUid: "auth-inactive", status: "INATIVO", profile: "ASSISTENTE" }),
    adminDb.collection("users").doc("client-user").set({ authUid: "auth-client", status: "ATIVO", profile: "CLIENTE", allowedCnpjs: ["00000000000100"] }),
    adminDb.collection("users").doc("conflict-a").set({ authUid: "auth-conflict", status: "ATIVO", profile: "ASSISTENTE" }),
    adminDb.collection("users").doc("conflict-b").set({ authUid: "auth-other", status: "ATIVO", profile: "ASSISTENTE" }),
    adminDb.collection("users").doc(thalyssonCanonicalId).set({ authUid: thalyssonCanonicalId, status: "ATIVO", profile: "ADMINISTRADOR", fullName: "THALYSSON LUIZ" }),
    adminDb.collection("users").doc(thalyssonHistoricalId).set({ status: "ATIVO", profile: "ADMINISTRADOR", fullName: "THALYSSON LUIZ", historicalMarker: true }),
    adminDb.collection("authIdentityLinks").doc("auth-admin").set({ operationalUserId: "operational-admin" }),
    adminDb.collection("authIdentityLinks").doc("auth-a").set({ operationalUserId: "employee-a" }),
    adminDb.collection("authIdentityLinks").doc("auth-b").set({ operationalUserId: "employee-b" }),
    adminDb.collection("authIdentityLinks").doc("auth-inactive").set({ operationalUserId: "inactive-user" }),
    adminDb.collection("authIdentityLinks").doc("auth-client").set({ operationalUserId: "client-user" }),
    adminDb.collection("authIdentityLinks").doc("auth-conflict").set({ operationalUserId: "conflict-b" }),
    adminDb.collection("authIdentityLinks").doc(thalyssonCanonicalId).set({ operationalUserId: thalyssonCanonicalId }),
  ]);
  const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
  const response = await fetch(`http://${authEmulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "auth-admin@example.test", password: "Test-only-123!", returnSecureToken: true }),
  });
  adminExecutorToken = String((await response.json()).idToken || "");
  assert.ok(adminExecutorToken);
});

after(async () => {
  await Promise.all(operationalIds.map((id) => adminDb.collection("users").doc(id).delete()));
  await Promise.all(authUids.map((uid) => adminDb.collection("authIdentityLinks").doc(uid).delete()));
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

test("ativação administrativa cria os dois lados, é idempotente e auditável", async () => {
  await adminAuth.createUser({ uid: "auth-new", email: "auth-new@example.test", password: "Test-only-123!" });
  await adminDb.collection("users").doc("employee-new").set({ status: "ATIVO", profile: "ASSISTENTE" });
  await adminDb.collection("identityLinkApprovals").doc("approval-new").set({
    status: "APPROVED",
    action: "CREATE_IDENTITY_LINK",
    authUid: "auth-new",
    operationalUserId: "employee-new",
    approvedByAuthUid: "owner-auth",
    approvedByOperationalUserId: "owner-operational",
    approvalReference: "owner-approval-test",
  });
  const input = {
    authUid: "auth-new",
    operationalUserId: "employee-new",
    executorIdToken: adminExecutorToken,
    approvalId: "approval-new",
    operationId: "link-new-001",
  };
  const created = await activateIdentityLink(adminDb, adminAuth, input);
  const repeated = await activateIdentityLink(adminDb, adminAuth, { ...input, operationId: "link-new-repeat" });
  assert.equal(created.status, "CREATED");
  assert.equal(repeated.status, "ALREADY_LINKED");
  assert.equal((await adminDb.collection("authIdentityLinks").doc("auth-new").get()).data()?.operationalUserId, "employee-new");
  assert.equal((await adminDb.collection("users").doc("employee-new").get()).data()?.authUid, "auth-new");
  assert.equal((await adminDb.collection("identityLinkAuditLogs").doc("link-new-001").get()).exists, true);
  assert.equal((await adminDb.collection("identityLinkAuditLogs").doc("link-new-repeat").get()).exists, false);
  await adminDb.collection("identityLinkAuditLogs").doc("link-new-001").delete();
  await adminDb.collection("identityLinkApprovals").doc("approval-new").delete();
  await adminDb.collection("authIdentityLinks").doc("auth-new").delete();
  await adminDb.collection("users").doc("employee-new").delete();
  await adminAuth.deleteUser("auth-new");
});

test("ativação bloqueia conflitos nos dois sentidos sem escrita parcial", async () => {
  await adminAuth.createUser({ uid: "auth-conflicting", email: "auth-conflicting@example.test", password: "Test-only-123!" });
  await adminDb.collection("users").doc("employee-conflicting").set({ authUid: "another-auth", status: "ATIVO", profile: "ASSISTENTE" });
  await adminDb.collection("identityLinkApprovals").doc("approval-conflict").set({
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
  await assert.rejects(
    () => rollbackIdentityLink(adminDb, adminAuth, { ...rollbackInput, rollbackOperationId: "rollback-002" }),
    (error: any) => error instanceof IdentityLinkAdminError && error.code === "CONFLICT",
  );
  await adminDb.collection("identityLinkAuditLogs").doc("link-rollback-001").delete();
  await adminDb.collection("identityLinkAuditLogs").doc("rollback-001").delete();
  await adminDb.collection("identityLinkApprovals").doc("approval-rollback-create").delete();
  await adminDb.collection("identityLinkApprovals").doc("approval-rollback").delete();
  await adminDb.collection("users").doc("employee-rollback").delete();
  await adminAuth.deleteUser("auth-rollback");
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
