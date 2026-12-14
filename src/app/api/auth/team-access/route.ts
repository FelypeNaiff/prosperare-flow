import { randomUUID } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { activateIdentityLink, deactivateIdentityLink, IdentityLinkAdminError, isUsableIdentityLinkAdminGrant } from "@/lib/auth/identity-link-admin";
import { AuthenticatedIdentityError, authenticateOperationalRequest } from "@/lib/auth/server-identity";
import { isAdministrativeProfile, normalizeLoginEmail } from "@/lib/auth/team-access";
import { adminAuth, adminDb } from "@/lib/fiscal/firebase-admin";

const headers = { "Cache-Control": "private, no-store, max-age=0" };

function bearer(request: Request) {
  const value = request.headers.get("authorization") || "";
  return value.startsWith("Bearer ") ? value.slice(7) : "";
}

async function administrator(request: Request) {
  const actor = await authenticateOperationalRequest(request);
  if (!isAdministrativeProfile(actor.profile.profile || actor.profile.role)) {
    throw new AuthenticatedIdentityError("Apenas administradores gerenciam acessos individuais.", 403);
  }
  return actor;
}

export async function GET(request: Request) {
  try {
    const actor = await administrator(request);
    const snapshot = await adminDb.collection("identityAccessRequests").where("status", "==", "PENDING").limit(100).get();
    const grant = await adminDb.collection("identityLinkAdminGrants").doc(actor.token.uid).get();
    const administrativeAuthorization = actor.token.identityLinkAdmin === true
      && String(actor.token.operationalUserId || "") === actor.profile.id
      && isUsableIdentityLinkAdminGrant(grant.data(), { authUid: actor.token.uid, operationalUserId: actor.profile.id }, "CREATE_IDENTITY_LINK");
    const requests = snapshot.docs.map((item) => ({
      authUid: item.id,
      email: String(item.data().email || ""),
      status: "PENDING",
    }));
    return Response.json({ requests, administrativeAuthorization }, { headers });
  } catch (error) {
    if (error instanceof AuthenticatedIdentityError) return Response.json({ error: error.message }, { status: error.status, headers });
    return Response.json({ error: "Não foi possível consultar as ativações." }, { status: 500, headers });
  }
}

export async function POST(request: Request) {
  let approvalRef: FirebaseFirestore.DocumentReference | null = null;
  try {
    const actor = await administrator(request);
    const input = await request.json() as Record<string, unknown>;
    const action = String(input.action || "");
    if (action === "CREATE_USER") {
      const fullName = String(input.fullName || "").trim().toUpperCase();
      const loginEmail = normalizeLoginEmail(input.loginEmail);
      const profile = String(input.profile || "ASSISTENTE").trim().toUpperCase();
      const departmentIds = Array.isArray(input.departmentIds) ? input.departmentIds.map(String) : [];
      if (!fullName || !["SÓCIO", "ADMINISTRADOR", "SUPERVISOR", "CONTADOR/GESTOR", "ASSISTENTE"].includes(profile)) {
        throw new Error("Dados do cadastro operacional inválidos.");
      }
      if (loginEmail === "pscsucesso@gmail.com") throw new Error("A conta corporativa é reservada à contingência.");
      const newOperationalUserId = randomUUID();
      const newUserRef = adminDb.collection("users").doc(newOperationalUserId);
      await adminDb.runTransaction(async (transaction) => {
        const duplicate = await transaction.get(adminDb.collection("users").where("loginEmail", "==", loginEmail).limit(1));
        if (!duplicate.empty) throw new Error("Este Gmail já está reservado para outro funcionário.");
        transaction.create(newUserRef, {
          id: newOperationalUserId, fullName, loginEmail, profile, role: profile,
          departmentIds, status: "ATIVO", accessStatus: "AGUARDANDO_ATIVACAO",
          createdAt: FieldValue.serverTimestamp(), createdBy: actor.profile.id,
          accessUpdatedAt: FieldValue.serverTimestamp(), accessUpdatedBy: actor.profile.id,
        });
      });
      await adminDb.collection("identityAccessAuditLogs").doc(randomUUID()).create({
        type: "OPERATIONAL_USER_CREATED", operationalUserId: newOperationalUserId, loginEmail,
        actorAuthUid: actor.token.uid, actorOperationalUserId: actor.profile.id,
        createdAt: FieldValue.serverTimestamp(),
      });
      return Response.json({ status: "AGUARDANDO_ATIVACAO", operationalUserId: newOperationalUserId }, { status: 201, headers });
    }
    const operationalUserId = String(input.operationalUserId || "").trim();
    if (!operationalUserId || operationalUserId.includes("/")) throw new Error("Cadastro operacional inválido.");
    if (operationalUserId === actor.profile.id) throw new AuthenticatedIdentityError("O administrador não pode alterar o próprio vínculo por esta tela.", 403);
    const userRef = adminDb.collection("users").doc(operationalUserId);
    const user = await userRef.get();
    if (!user.exists) return Response.json({ error: "Funcionário não encontrado." }, { status: 404, headers });

    if (action === "CONFIGURE_EMAIL") {
      const loginEmail = normalizeLoginEmail(input.loginEmail);
      if (loginEmail === "pscsucesso@gmail.com") throw new Error("A conta corporativa é reservada à contingência.");
      if (user.data()?.authUid) throw new Error("Bloqueie o vínculo atual antes de alterar o Gmail.");
      await adminDb.runTransaction(async (transaction) => {
        const [current, duplicate] = await Promise.all([
          transaction.get(userRef),
          transaction.get(adminDb.collection("users").where("loginEmail", "==", loginEmail).limit(2)),
        ]);
        if (!current.exists || current.data()?.authUid) throw new Error("Bloqueie o vínculo atual antes de alterar o Gmail.");
        if (duplicate.docs.some((item) => item.id !== operationalUserId)) throw new Error("Este Gmail já está reservado para outro funcionário.");
        transaction.update(userRef, {
          loginEmail,
          accessStatus: "AGUARDANDO_ATIVACAO",
          accessUpdatedAt: FieldValue.serverTimestamp(),
          accessUpdatedBy: actor.profile.id,
        });
      });
      await adminDb.collection("identityAccessAuditLogs").doc(randomUUID()).create({
        type: "LOGIN_EMAIL_CONFIGURED", operationalUserId, loginEmail,
        actorAuthUid: actor.token.uid, actorOperationalUserId: actor.profile.id,
        createdAt: FieldValue.serverTimestamp(),
      });
      return Response.json({ status: "AGUARDANDO_ATIVACAO" }, { headers });
    }

    if (action === "ACTIVATE") {
      if (input.confirmedIdentity !== true) throw new Error("A confirmação administrativa da identidade é obrigatória.");
      const authUid = String(input.authUid || "").trim();
      const accessRequest = await adminDb.collection("identityAccessRequests").doc(authUid).get();
      const authUser = await adminAuth.getUser(authUid);
      const configuredEmail = normalizeLoginEmail(user.data()?.loginEmail);
      const authEmail = normalizeLoginEmail(authUser.email);
      if (!authUser.emailVerified || !accessRequest.exists || accessRequest.data()?.status !== "PENDING"
        || normalizeLoginEmail(accessRequest.data()?.email) !== configuredEmail || authEmail !== configuredEmail) {
        throw new Error("Conta autenticada, solicitação e Gmail autorizado não correspondem.");
      }
      const approvalId = `team-link-approval-${randomUUID()}`;
      const operationId = `team-link-operation-${randomUUID()}`;
      approvalRef = adminDb.collection("identityLinkApprovals").doc(approvalId);
      const now = Timestamp.now();
      await approvalRef.create({
        status: "APPROVED", action: "CREATE_IDENTITY_LINK", authUid, operationalUserId,
        approvedByAuthUid: actor.token.uid, approvedByOperationalUserId: actor.profile.id,
        approvalReference: String(input.approvalReference || "Confirmação na Gestão de Equipes"),
        createdAt: now, expiresAt: Timestamp.fromMillis(now.toMillis() + 15 * 60_000),
      });
      const result = await activateIdentityLink(adminDb, adminAuth, {
        authUid, operationalUserId, executorIdToken: bearer(request), approvalId, operationId,
      });
      await adminDb.collection("identityAccessRequests").doc(authUid).update({
        status: "ACTIVATED", operationalUserId, activatedAt: FieldValue.serverTimestamp(), activatedBy: actor.profile.id,
      });
      return Response.json({ status: result.status }, { headers });
    }

    if (action === "BLOCK") {
      if (input.confirmedIdentity !== true) throw new Error("A confirmação administrativa é obrigatória.");
      const authUid = String(user.data()?.authUid || "").trim();
      if (!authUid) throw new Error("O funcionário não possui vínculo ativo.");
      const approvalId = `team-block-approval-${randomUUID()}`;
      const operationId = `team-block-operation-${randomUUID()}`;
      approvalRef = adminDb.collection("identityLinkApprovals").doc(approvalId);
      const now = Timestamp.now();
      await approvalRef.create({
        status: "APPROVED", action: "DEACTIVATE_IDENTITY_LINK", authUid, operationalUserId,
        approvedByAuthUid: actor.token.uid, approvedByOperationalUserId: actor.profile.id,
        approvalReference: String(input.approvalReference || "Bloqueio na Gestão de Equipes"),
        createdAt: now, expiresAt: Timestamp.fromMillis(now.toMillis() + 15 * 60_000),
      });
      const result = await deactivateIdentityLink(adminDb, adminAuth, {
        authUid, operationalUserId, executorIdToken: bearer(request), approvalId, operationId,
      });
      await adminDb.collection("identityAccessRequests").doc(authUid).set({
        status: "BLOCKED", blockedAt: FieldValue.serverTimestamp(), blockedBy: actor.profile.id,
      }, { merge: true });
      return Response.json({ status: result.status }, { headers });
    }

    return Response.json({ error: "Ação inválida." }, { status: 400, headers });
  } catch (error) {
    if (approvalRef) await adminDb.runTransaction(async (transaction) => {
      const approval = await transaction.get(approvalRef!);
      if (approval.data()?.status === "APPROVED") {
        transaction.update(approvalRef!, { status: "CANCELLED", cancelledAt: FieldValue.serverTimestamp() });
      }
    }).catch(() => undefined);
    if (error instanceof AuthenticatedIdentityError) return Response.json({ error: error.message }, { status: error.status, headers });
    if (error instanceof IdentityLinkAdminError) return Response.json({ error: error.message }, { status: error.code === "CONFLICT" ? 409 : 403, headers });
    return Response.json({ error: error instanceof Error ? error.message : "Operação administrativa inválida." }, { status: 400, headers });
  }
}
