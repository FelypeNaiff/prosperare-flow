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

const thalyssonCanonicalId = "IQd0FcRXSWUZdftKUl9ElQDrYwK2";
const thalyssonHistoricalId = "xbm3sap8h";
const authUids = ["auth-admin", "auth-a", "auth-b", "auth-inactive", "auth-unlinked", "auth-client", "auth-conflict", thalyssonCanonicalId];
const operationalIds = ["operational-admin", "employee-a", "employee-b", "inactive-user", "client-user", "conflict-a", "conflict-b", thalyssonCanonicalId, thalyssonHistoricalId];

before(async () => {
  ({ adminAuth, adminDb } = await import("../src/lib/fiscal/firebase-admin"));
  ({ AuthenticatedIdentityError, resolveIdentityForToken } = await import("../src/lib/auth/server-identity"));
  ({ authenticateFiscalRequest } = await import("../src/lib/fiscal/access"));
  ({ GET: identityRouteGet } = await import("../src/app/api/auth/identity/route"));
  for (const uid of authUids) await adminAuth.createUser({ uid, email: `${uid}@example.test`, password: "Test-only-123!" });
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
