import type { Auth } from "firebase-admin/auth";
import { FieldValue, type Firestore } from "firebase-admin/firestore";

type IdentityLinkInput = {
  authUid: string;
  operationalUserId: string;
  executorIdToken: string;
  approvalId: string;
  operationId: string;
};

type IdentityLinkResult = {
  status: "CREATED" | "ALREADY_LINKED" | "ROLLED_BACK";
  authUid: string;
  operationalUserId: string;
  operationId: string;
};

export class IdentityLinkAdminError extends Error {
  constructor(message: string, public code: "INVALID" | "NOT_FOUND" | "INACTIVE" | "UNAUTHORIZED" | "CONFLICT") {
    super(message);
  }
}

function required(value: string, label: string) {
  const normalized = String(value || "").trim();
  if (!normalized || normalized.includes("/")) {
    throw new IdentityLinkAdminError(`${label} inválido.`, "INVALID");
  }
  return normalized;
}

function assertTrustedAdministrativeEnvironment(db: Firestore) {
  const projectId = String((db as Firestore & { projectId?: string }).projectId || process.env.FIREBASE_PROJECT_ID || "");
  const emulator = process.env.FIREBASE_USE_EMULATORS === "true"
    && projectId.startsWith("demo-")
    && Boolean(process.env.FIRESTORE_EMULATOR_HOST)
    && Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  const explicitlyEnabled = process.env.IDENTITY_LINK_ADMIN_ENABLED === "true"
    && process.env.IDENTITY_LINK_ADMIN_PROJECT_ID === projectId;
  if (!emulator && !explicitlyEnabled) {
    throw new IdentityLinkAdminError("Execução administrativa de vínculos não habilitada neste ambiente.", "UNAUTHORIZED");
  }
}

async function authenticateExecutor(auth: Pick<Auth, "verifyIdToken">, executorIdToken: string) {
  const token = required(executorIdToken, "Token do executor");
  const decoded = await auth.verifyIdToken(token, true).catch(() => null);
  const operationalUserId = String(decoded?.operationalUserId || "").trim();
  if (!decoded || decoded.identityLinkAdmin !== true || !operationalUserId) {
    throw new IdentityLinkAdminError("Executor sem autorização administrativa verificável.", "UNAUTHORIZED");
  }
  return { authUid: decoded.uid, operationalUserId };
}

export async function activateIdentityLink(db: Firestore, auth: Pick<Auth, "getUser" | "verifyIdToken">, input: IdentityLinkInput): Promise<IdentityLinkResult> {
  assertTrustedAdministrativeEnvironment(db);
  const authUid = required(input.authUid, "Auth UID");
  const operationalUserId = required(input.operationalUserId, "ID operacional");
  const approvalId = required(input.approvalId, "Aprovação");
  const operationId = required(input.operationId, "ID da operação");
  const executor = await authenticateExecutor(auth, input.executorIdToken);

  const authUser = await auth.getUser(authUid).catch(() => null);
  if (!authUser) throw new IdentityLinkAdminError("Conta Firebase Auth não encontrada.", "NOT_FOUND");
  if (authUser.disabled) throw new IdentityLinkAdminError("Conta Firebase Auth desativada.", "INACTIVE");

  return db.runTransaction(async (transaction) => {
    const userRef = db.collection("users").doc(operationalUserId);
    const linkRef = db.collection("authIdentityLinks").doc(authUid);
    const executorRef = db.collection("users").doc(executor.operationalUserId);
    const approvalRef = db.collection("identityLinkApprovals").doc(approvalId);
    const auditRef = db.collection("identityLinkAuditLogs").doc(operationId);
    const usersByAuthUid = db.collection("users").where("authUid", "==", authUid);
    const linksByOperationalId = db.collection("authIdentityLinks").where("operationalUserId", "==", operationalUserId);

    const [user, link, executorUser, approval, existingAudit, matchingUsers, matchingLinks] = await Promise.all([
      transaction.get(userRef),
      transaction.get(linkRef),
      transaction.get(executorRef),
      transaction.get(approvalRef),
      transaction.get(auditRef),
      transaction.get(usersByAuthUid),
      transaction.get(linksByOperationalId),
    ]);

    if (!user.exists) throw new IdentityLinkAdminError("Cadastro operacional não encontrado.", "NOT_FOUND");
    if (String(user.data()?.status || "").toUpperCase() !== "ATIVO") {
      throw new IdentityLinkAdminError("Cadastro operacional inativo.", "INACTIVE");
    }
    const executorData = executorUser.data();
    if (!executorUser.exists || String(executorData?.status || "").toUpperCase() !== "ATIVO"
      || !["ADMINISTRADOR", "SÓCIO"].includes(String(executorData?.profile || executorData?.role || "").toUpperCase())) {
      throw new IdentityLinkAdminError("Executor operacional inválido.", "UNAUTHORIZED");
    }
    const approvalData = approval.data();
    if (!approval.exists || approvalData?.status !== "APPROVED" || approvalData?.action !== "CREATE_IDENTITY_LINK"
      || approvalData?.authUid !== authUid || approvalData?.operationalUserId !== operationalUserId
      || !approvalData?.approvedByAuthUid || !approvalData?.approvedByOperationalUserId) {
      throw new IdentityLinkAdminError("Aprovação nominal ausente ou incompatível com o vínculo.", "UNAUTHORIZED");
    }

    const currentLink = String(link.data()?.operationalUserId || "").trim();
    const currentAuthUid = String(user.data()?.authUid || "").trim();
    const exactPair = currentLink === operationalUserId && currentAuthUid === authUid;
    if (exactPair) {
      return { status: "ALREADY_LINKED", authUid, operationalUserId, operationId };
    }
    if (existingAudit.exists) throw new IdentityLinkAdminError("ID de operação já utilizado.", "CONFLICT");
    if (link.exists && currentLink !== operationalUserId) {
      throw new IdentityLinkAdminError("Auth UID já vinculado a outro cadastro operacional.", "CONFLICT");
    }
    if (currentAuthUid && currentAuthUid !== authUid) {
      throw new IdentityLinkAdminError("Cadastro operacional já vinculado a outro Auth UID.", "CONFLICT");
    }
    if (matchingUsers.docs.some((snapshot) => snapshot.id !== operationalUserId)) {
      throw new IdentityLinkAdminError("Auth UID já aparece em outro cadastro operacional.", "CONFLICT");
    }
    if (matchingLinks.docs.some((snapshot) => snapshot.id !== authUid)) {
      throw new IdentityLinkAdminError("Cadastro operacional já aparece em outro vínculo.", "CONFLICT");
    }

    transaction.set(linkRef, { operationalUserId });
    transaction.update(userRef, { authUid });
    transaction.create(auditRef, {
      type: "IDENTITY_LINK_CREATED",
      authUid,
      operationalUserId,
      executorAuthUid: executor.authUid,
      executorOperationalUserId: executor.operationalUserId,
      approvalId,
      approvedByAuthUid: approvalData.approvedByAuthUid,
      approvedByOperationalUserId: approvalData.approvedByOperationalUserId,
      approvalReference: approvalData.approvalReference || null,
      previousLinkOperationalUserId: currentLink || null,
      previousUserAuthUid: currentAuthUid || null,
      createdAt: FieldValue.serverTimestamp(),
    });
    return { status: "CREATED", authUid, operationalUserId, operationId };
  });
}

export async function rollbackIdentityLink(db: Firestore, auth: Pick<Auth, "verifyIdToken">, input: {
  executorIdToken: string;
  approvalId: string;
  operationId: string;
  rollbackOperationId: string;
}): Promise<IdentityLinkResult> {
  assertTrustedAdministrativeEnvironment(db);
  const executor = await authenticateExecutor(auth, input.executorIdToken);
  const approvalId = required(input.approvalId, "Aprovação de rollback");
  const operationId = required(input.operationId, "ID da operação original");
  const rollbackOperationId = required(input.rollbackOperationId, "ID do rollback");

  return db.runTransaction(async (transaction) => {
    const auditRef = db.collection("identityLinkAuditLogs").doc(operationId);
    const rollbackAuditRef = db.collection("identityLinkAuditLogs").doc(rollbackOperationId);
    const executorRef = db.collection("users").doc(executor.operationalUserId);
    const approvalRef = db.collection("identityLinkApprovals").doc(approvalId);
    const [audit, rollbackAudit, executorUser, approval] = await Promise.all([
      transaction.get(auditRef),
      transaction.get(rollbackAuditRef),
      transaction.get(executorRef),
      transaction.get(approvalRef),
    ]);
    if (!audit.exists || audit.data()?.type !== "IDENTITY_LINK_CREATED") {
      throw new IdentityLinkAdminError("Operação original não encontrada.", "NOT_FOUND");
    }
    if (rollbackAudit.exists) throw new IdentityLinkAdminError("ID de rollback já utilizado.", "CONFLICT");

    const authUid = required(String(audit.data()?.authUid || ""), "Auth UID auditado");
    const operationalUserId = required(String(audit.data()?.operationalUserId || ""), "ID operacional auditado");
    const executorData = executorUser.data();
    if (!executorUser.exists || String(executorData?.status || "").toUpperCase() !== "ATIVO"
      || !["ADMINISTRADOR", "SÓCIO"].includes(String(executorData?.profile || executorData?.role || "").toUpperCase())) {
      throw new IdentityLinkAdminError("Executor operacional inválido.", "UNAUTHORIZED");
    }
    const approvalData = approval.data();
    if (!approval.exists || approvalData?.status !== "APPROVED" || approvalData?.action !== "ROLLBACK_IDENTITY_LINK"
      || approvalData?.authUid !== authUid || approvalData?.operationalUserId !== operationalUserId
      || approvalData?.sourceOperationId !== operationId
      || !approvalData?.approvedByAuthUid || !approvalData?.approvedByOperationalUserId) {
      throw new IdentityLinkAdminError("Aprovação nominal de rollback ausente ou incompatível.", "UNAUTHORIZED");
    }
    const linkRef = db.collection("authIdentityLinks").doc(authUid);
    const userRef = db.collection("users").doc(operationalUserId);
    const [link, user] = await Promise.all([transaction.get(linkRef), transaction.get(userRef)]);
    if (String(link.data()?.operationalUserId || "") !== operationalUserId || String(user.data()?.authUid || "") !== authUid) {
      throw new IdentityLinkAdminError("Estado atual divergiu; rollback automático bloqueado.", "CONFLICT");
    }

    const previousLink = audit.data()?.previousLinkOperationalUserId;
    const previousAuthUid = audit.data()?.previousUserAuthUid;
    if (previousLink) transaction.set(linkRef, { operationalUserId: previousLink });
    else transaction.delete(linkRef);
    transaction.update(userRef, { authUid: previousAuthUid || FieldValue.delete() });
    transaction.create(rollbackAuditRef, {
      type: "IDENTITY_LINK_ROLLED_BACK",
      sourceOperationId: operationId,
      authUid,
      operationalUserId,
      executorAuthUid: executor.authUid,
      executorOperationalUserId: executor.operationalUserId,
      approvalId,
      approvedByAuthUid: approvalData.approvedByAuthUid,
      approvedByOperationalUserId: approvalData.approvedByOperationalUserId,
      approvalReference: approvalData.approvalReference || null,
      createdAt: FieldValue.serverTimestamp(),
    });
    return { status: "ROLLED_BACK", authUid, operationalUserId, operationId: rollbackOperationId };
  });
}
