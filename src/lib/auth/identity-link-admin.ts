import type { Auth } from "firebase-admin/auth";
import { FieldValue, Timestamp, type Firestore } from "firebase-admin/firestore";

type IdentityLinkInput = {
  authUid: string;
  operationalUserId: string;
  executorIdToken: string;
  approvalId: string;
  operationId: string;
};

type IdentityLinkResult = {
  status: "CREATED" | "ALREADY_LINKED" | "DEACTIVATED" | "ROLLED_BACK";
  authUid: string;
  operationalUserId: string;
  operationId: string;
};

export type IdentityLinkAdminAction = "CREATE_IDENTITY_LINK" | "DEACTIVATE_IDENTITY_LINK" | "ROLLBACK_IDENTITY_LINK";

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

function approvalMaxTtlMs() {
  const configured = Number(process.env.IDENTITY_LINK_APPROVAL_TTL_MINUTES || "15");
  if (!Number.isFinite(configured) || configured <= 0 || configured > 60) {
    throw new IdentityLinkAdminError("Janela de aprovação administrativa inválida.", "INVALID");
  }
  return configured * 60_000;
}

function timestampMillis(value: unknown) {
  if (!value || typeof (value as { toMillis?: unknown }).toMillis !== "function") return null;
  const millis = (value as { toMillis: () => number }).toMillis();
  return Number.isFinite(millis) ? millis : null;
}

export function isUsableIdentityLinkAdminGrant(grantData: FirebaseFirestore.DocumentData | undefined, executor: {
  authUid: string;
  operationalUserId: string;
}, action: IdentityLinkAdminAction) {
  const createdAt = timestampMillis(grantData?.createdAt);
  const expiresAt = timestampMillis(grantData?.expiresAt);
  const now = Timestamp.now().toMillis();
  const allowedActions = Array.isArray(grantData?.allowedActions) ? grantData.allowedActions : [];
  return grantData?.status === "ACTIVE"
    && grantData?.executorAuthUid === executor.authUid
    && grantData?.operationalUserId === executor.operationalUserId
    && allowedActions.includes(action)
    && Boolean(grantData?.approvedByAuthUid)
    && Boolean(grantData?.approvalReference)
    && createdAt !== null
    && expiresAt !== null
    && createdAt <= now
    && expiresAt > now
    && expiresAt > createdAt
    && expiresAt - createdAt <= approvalMaxTtlMs();
}

function assertUsableExecutorGrant(grantData: FirebaseFirestore.DocumentData | undefined, executor: {
  authUid: string;
  operationalUserId: string;
}, action: IdentityLinkAdminAction) {
  if (!isUsableIdentityLinkAdminGrant(grantData, executor, action)) {
    throw new IdentityLinkAdminError("Concessão administrativa temporária ausente, vencida ou revogada.", "UNAUTHORIZED");
  }
}

function assertUsableApproval(approvalData: FirebaseFirestore.DocumentData | undefined, expected: {
  action: IdentityLinkAdminAction;
  authUid: string;
  operationalUserId: string;
  sourceOperationId?: string;
}): asserts approvalData is FirebaseFirestore.DocumentData {
  const createdAt = timestampMillis(approvalData?.createdAt);
  const expiresAt = timestampMillis(approvalData?.expiresAt);
  const now = Timestamp.now().toMillis();
  const compatible = approvalData?.status === "APPROVED"
    && approvalData?.action === expected.action
    && approvalData?.authUid === expected.authUid
    && approvalData?.operationalUserId === expected.operationalUserId
    && (!expected.sourceOperationId || approvalData?.sourceOperationId === expected.sourceOperationId)
    && Boolean(approvalData?.approvedByAuthUid)
    && Boolean(approvalData?.approvedByOperationalUserId);
  if (!compatible || createdAt === null || expiresAt === null) {
    throw new IdentityLinkAdminError("Aprovação nominal ausente ou incompatível.", "UNAUTHORIZED");
  }
  if (createdAt > now || expiresAt <= now || expiresAt <= createdAt || expiresAt - createdAt > approvalMaxTtlMs()) {
    throw new IdentityLinkAdminError("Aprovação administrativa vencida ou com validade inválida.", "UNAUTHORIZED");
  }
}

function consumeApproval(transaction: FirebaseFirestore.Transaction, approvalRef: FirebaseFirestore.DocumentReference, operationId: string, executorAuthUid: string) {
  transaction.update(approvalRef, {
    status: "CONSUMED",
    consumedAt: FieldValue.serverTimestamp(),
    consumedByOperationId: operationId,
    executorAuthUid,
  });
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
    const executorLinkRef = db.collection("authIdentityLinks").doc(executor.authUid);
    const executorGrantRef = db.collection("identityLinkAdminGrants").doc(executor.authUid);
    const approvalRef = db.collection("identityLinkApprovals").doc(approvalId);
    const auditRef = db.collection("identityLinkAuditLogs").doc(operationId);
    const usersByAuthUid = db.collection("users").where("authUid", "==", authUid);
    const linksByOperationalId = db.collection("authIdentityLinks").where("operationalUserId", "==", operationalUserId);

    const [user, link, executorUser, executorLink, executorGrant, approval, existingAudit, matchingUsers, matchingLinks] = await Promise.all([
      transaction.get(userRef),
      transaction.get(linkRef),
      transaction.get(executorRef),
      transaction.get(executorLinkRef),
      transaction.get(executorGrantRef),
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
    const executorUserAuthUid = String(executorData?.authUid || "").trim();
    const executorLinkOperationalId = String(executorLink.data()?.operationalUserId || "").trim();
    const executorHasNoLink = !executorUserAuthUid && !executorLinkOperationalId;
    const executorHasReciprocalLink = executorUserAuthUid === executor.authUid
      && executorLinkOperationalId === executor.operationalUserId;
    if (!executorHasNoLink && !executorHasReciprocalLink) {
      throw new IdentityLinkAdminError("Vínculo do executor administrativo inconsistente.", "UNAUTHORIZED");
    }
    assertUsableExecutorGrant(executorGrant.data(), executor, "CREATE_IDENTITY_LINK");
    const approvalData = approval.data();

    const currentLink = String(link.data()?.operationalUserId || "").trim();
    const currentAuthUid = String(user.data()?.authUid || "").trim();
    const exactPair = currentLink === operationalUserId && currentAuthUid === authUid;
    if (exactPair && approvalData?.status === "CONSUMED"
      && approvalData?.consumedByOperationId === operationId
      && approvalData?.executorAuthUid === executor.authUid) {
      return { status: "ALREADY_LINKED", authUid, operationalUserId, operationId };
    }
    if (!approval.exists) throw new IdentityLinkAdminError("Aprovação nominal ausente.", "UNAUTHORIZED");
    assertUsableApproval(approvalData, { action: "CREATE_IDENTITY_LINK", authUid, operationalUserId });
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
    transaction.update(userRef, { authUid, accessStatus: "ATIVO" });
    consumeApproval(transaction, approvalRef, operationId, executor.authUid);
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

export async function deactivateIdentityLink(db: Firestore, auth: Pick<Auth, "verifyIdToken">, input: IdentityLinkInput): Promise<IdentityLinkResult> {
  assertTrustedAdministrativeEnvironment(db);
  const authUid = required(input.authUid, "Auth UID");
  const operationalUserId = required(input.operationalUserId, "ID operacional");
  const approvalId = required(input.approvalId, "Aprovação");
  const operationId = required(input.operationId, "ID da operação");
  const executor = await authenticateExecutor(auth, input.executorIdToken);

  return db.runTransaction(async (transaction) => {
    const userRef = db.collection("users").doc(operationalUserId);
    const linkRef = db.collection("authIdentityLinks").doc(authUid);
    const executorRef = db.collection("users").doc(executor.operationalUserId);
    const executorLinkRef = db.collection("authIdentityLinks").doc(executor.authUid);
    const executorGrantRef = db.collection("identityLinkAdminGrants").doc(executor.authUid);
    const approvalRef = db.collection("identityLinkApprovals").doc(approvalId);
    const auditRef = db.collection("identityLinkAuditLogs").doc(operationId);
    const [user, link, executorUser, executorLink, executorGrant, approval, audit] = await Promise.all([
      transaction.get(userRef), transaction.get(linkRef), transaction.get(executorRef),
      transaction.get(executorLinkRef), transaction.get(executorGrantRef), transaction.get(approvalRef), transaction.get(auditRef),
    ]);
    if (!user.exists || !link.exists) throw new IdentityLinkAdminError("Vínculo individual não encontrado.", "NOT_FOUND");
    const executorData = executorUser.data();
    if (!executorUser.exists || String(executorData?.status || "").toUpperCase() !== "ATIVO"
      || !["ADMINISTRADOR", "SÓCIO"].includes(String(executorData?.profile || executorData?.role || "").toUpperCase())) {
      throw new IdentityLinkAdminError("Executor operacional inválido.", "UNAUTHORIZED");
    }
    const executorUserAuthUid = String(executorData?.authUid || "").trim();
    const executorLinkOperationalId = String(executorLink.data()?.operationalUserId || "").trim();
    if (executorUserAuthUid !== executor.authUid || executorLinkOperationalId !== executor.operationalUserId) {
      throw new IdentityLinkAdminError("Vínculo do executor administrativo inconsistente.", "UNAUTHORIZED");
    }
    assertUsableExecutorGrant(executorGrant.data(), executor, "DEACTIVATE_IDENTITY_LINK");
    if (String(user.data()?.authUid || "") !== authUid || String(link.data()?.operationalUserId || "") !== operationalUserId) {
      throw new IdentityLinkAdminError("Vínculo individual divergente.", "CONFLICT");
    }
    if (audit.exists) throw new IdentityLinkAdminError("ID de operação já utilizado.", "CONFLICT");
    const approvalData = approval.data();
    if (!approval.exists) throw new IdentityLinkAdminError("Aprovação nominal ausente.", "UNAUTHORIZED");
    assertUsableApproval(approvalData, { action: "DEACTIVATE_IDENTITY_LINK", authUid, operationalUserId });
    transaction.delete(linkRef);
    transaction.update(userRef, { authUid: FieldValue.delete(), accessStatus: "BLOQUEADO" });
    consumeApproval(transaction, approvalRef, operationId, executor.authUid);
    transaction.create(auditRef, {
      type: "IDENTITY_LINK_DEACTIVATED", authUid, operationalUserId,
      executorAuthUid: executor.authUid, executorOperationalUserId: executor.operationalUserId,
      approvalId, approvedByAuthUid: approvalData.approvedByAuthUid,
      approvedByOperationalUserId: approvalData.approvedByOperationalUserId,
      approvalReference: approvalData.approvalReference || null,
      previousLinkOperationalUserId: operationalUserId, previousUserAuthUid: authUid,
      createdAt: FieldValue.serverTimestamp(),
    });
    return { status: "DEACTIVATED", authUid, operationalUserId, operationId };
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
    const executorLinkRef = db.collection("authIdentityLinks").doc(executor.authUid);
    const executorGrantRef = db.collection("identityLinkAdminGrants").doc(executor.authUid);
    const approvalRef = db.collection("identityLinkApprovals").doc(approvalId);
    const [audit, rollbackAudit, executorUser, executorLink, executorGrant, approval] = await Promise.all([
      transaction.get(auditRef),
      transaction.get(rollbackAuditRef),
      transaction.get(executorRef),
      transaction.get(executorLinkRef),
      transaction.get(executorGrantRef),
      transaction.get(approvalRef),
    ]);
    if (!audit.exists || !["IDENTITY_LINK_CREATED", "IDENTITY_LINK_DEACTIVATED"].includes(audit.data()?.type)) {
      throw new IdentityLinkAdminError("Operação original não encontrada.", "NOT_FOUND");
    }
    const authUid = required(String(audit.data()?.authUid || ""), "Auth UID auditado");
    const operationalUserId = required(String(audit.data()?.operationalUserId || ""), "ID operacional auditado");
    const executorData = executorUser.data();
    if (!executorUser.exists || String(executorData?.status || "").toUpperCase() !== "ATIVO"
      || !["ADMINISTRADOR", "SÓCIO"].includes(String(executorData?.profile || executorData?.role || "").toUpperCase())) {
      throw new IdentityLinkAdminError("Executor operacional inválido.", "UNAUTHORIZED");
    }
    const executorUserAuthUid = String(executorData?.authUid || "").trim();
    const executorLinkOperationalId = String(executorLink.data()?.operationalUserId || "").trim();
    const executorHasNoLink = !executorUserAuthUid && !executorLinkOperationalId;
    const executorHasReciprocalLink = executorUserAuthUid === executor.authUid
      && executorLinkOperationalId === executor.operationalUserId;
    if (!executorHasNoLink && !executorHasReciprocalLink) {
      throw new IdentityLinkAdminError("Vínculo do executor administrativo inconsistente.", "UNAUTHORIZED");
    }
    assertUsableExecutorGrant(executorGrant.data(), executor, "ROLLBACK_IDENTITY_LINK");
    const approvalData = approval.data();
    if (approvalData?.status === "CONSUMED"
      && approvalData?.consumedByOperationId === rollbackOperationId
      && approvalData?.executorAuthUid === executor.authUid
      && rollbackAudit.exists) {
      return { status: "ROLLED_BACK", authUid, operationalUserId, operationId: rollbackOperationId };
    }
    if (rollbackAudit.exists) throw new IdentityLinkAdminError("ID de rollback já utilizado.", "CONFLICT");
    if (!approval.exists) throw new IdentityLinkAdminError("Aprovação nominal de rollback ausente.", "UNAUTHORIZED");
    assertUsableApproval(approvalData, { action: "ROLLBACK_IDENTITY_LINK", authUid, operationalUserId, sourceOperationId: operationId });
    const sourceType = String(audit.data()?.type || "");
    const linkRef = db.collection("authIdentityLinks").doc(authUid);
    const userRef = db.collection("users").doc(operationalUserId);
    const [link, user] = await Promise.all([transaction.get(linkRef), transaction.get(userRef)]);
    const linkedNow = String(link.data()?.operationalUserId || "") === operationalUserId && String(user.data()?.authUid || "") === authUid;
    const unlinkedNow = !link.exists && !String(user.data()?.authUid || "");
    if ((sourceType === "IDENTITY_LINK_CREATED" && !linkedNow) || (sourceType === "IDENTITY_LINK_DEACTIVATED" && !unlinkedNow)) {
      throw new IdentityLinkAdminError("Estado atual divergiu; rollback automático bloqueado.", "CONFLICT");
    }

    const previousLink = audit.data()?.previousLinkOperationalUserId;
    const previousAuthUid = audit.data()?.previousUserAuthUid;
    if (sourceType === "IDENTITY_LINK_DEACTIVATED") {
      transaction.set(linkRef, { operationalUserId: previousLink });
      transaction.update(userRef, { authUid: previousAuthUid, accessStatus: "ATIVO" });
    } else {
      if (previousLink) transaction.set(linkRef, { operationalUserId: previousLink });
      else transaction.delete(linkRef);
      transaction.update(userRef, { authUid: previousAuthUid || FieldValue.delete(), accessStatus: "BLOQUEADO" });
    }
    consumeApproval(transaction, approvalRef, rollbackOperationId, executor.authUid);
    transaction.create(rollbackAuditRef, {
      type: "IDENTITY_LINK_ROLLED_BACK",
      sourceOperationType: sourceType,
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
