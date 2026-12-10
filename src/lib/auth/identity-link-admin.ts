import type { Auth } from "firebase-admin/auth";
import { FieldValue, type Firestore } from "firebase-admin/firestore";

type IdentityLinkInput = {
  authUid: string;
  operationalUserId: string;
  approvedByOperationalUserId: string;
  approvalReference: string;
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

export async function activateIdentityLink(db: Firestore, auth: Pick<Auth, "getUser">, input: IdentityLinkInput): Promise<IdentityLinkResult> {
  const authUid = required(input.authUid, "Auth UID");
  const operationalUserId = required(input.operationalUserId, "ID operacional");
  const approvedByOperationalUserId = required(input.approvedByOperationalUserId, "Aprovador");
  const approvalReference = required(input.approvalReference, "Referência de aprovação");
  const operationId = required(input.operationId, "ID da operação");

  const authUser = await auth.getUser(authUid).catch(() => null);
  if (!authUser) throw new IdentityLinkAdminError("Conta Firebase Auth não encontrada.", "NOT_FOUND");
  if (authUser.disabled) throw new IdentityLinkAdminError("Conta Firebase Auth desativada.", "INACTIVE");

  return db.runTransaction(async (transaction) => {
    const userRef = db.collection("users").doc(operationalUserId);
    const linkRef = db.collection("authIdentityLinks").doc(authUid);
    const approverRef = db.collection("users").doc(approvedByOperationalUserId);
    const auditRef = db.collection("identityLinkAuditLogs").doc(operationId);
    const usersByAuthUid = db.collection("users").where("authUid", "==", authUid);
    const linksByOperationalId = db.collection("authIdentityLinks").where("operationalUserId", "==", operationalUserId);

    const [user, link, approver, existingAudit, matchingUsers, matchingLinks] = await Promise.all([
      transaction.get(userRef),
      transaction.get(linkRef),
      transaction.get(approverRef),
      transaction.get(auditRef),
      transaction.get(usersByAuthUid),
      transaction.get(linksByOperationalId),
    ]);

    if (!user.exists) throw new IdentityLinkAdminError("Cadastro operacional não encontrado.", "NOT_FOUND");
    if (String(user.data()?.status || "").toUpperCase() !== "ATIVO") {
      throw new IdentityLinkAdminError("Cadastro operacional inativo.", "INACTIVE");
    }
    const approverData = approver.data();
    if (!approver.exists || String(approverData?.status || "").toUpperCase() !== "ATIVO"
      || !["ADMINISTRADOR", "SÓCIO"].includes(String(approverData?.profile || approverData?.role || "").toUpperCase())) {
      throw new IdentityLinkAdminError("Aprovação administrativa inválida.", "UNAUTHORIZED");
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
      approvedByOperationalUserId,
      approvalReference,
      previousLinkOperationalUserId: currentLink || null,
      previousUserAuthUid: currentAuthUid || null,
      createdAt: FieldValue.serverTimestamp(),
    });
    return { status: "CREATED", authUid, operationalUserId, operationId };
  });
}

export async function rollbackIdentityLink(db: Firestore, input: { operationId: string; rollbackOperationId: string }): Promise<IdentityLinkResult> {
  const operationId = required(input.operationId, "ID da operação original");
  const rollbackOperationId = required(input.rollbackOperationId, "ID do rollback");

  return db.runTransaction(async (transaction) => {
    const auditRef = db.collection("identityLinkAuditLogs").doc(operationId);
    const rollbackAuditRef = db.collection("identityLinkAuditLogs").doc(rollbackOperationId);
    const [audit, rollbackAudit] = await Promise.all([transaction.get(auditRef), transaction.get(rollbackAuditRef)]);
    if (!audit.exists || audit.data()?.type !== "IDENTITY_LINK_CREATED") {
      throw new IdentityLinkAdminError("Operação original não encontrada.", "NOT_FOUND");
    }
    if (rollbackAudit.exists) throw new IdentityLinkAdminError("ID de rollback já utilizado.", "CONFLICT");

    const authUid = required(String(audit.data()?.authUid || ""), "Auth UID auditado");
    const operationalUserId = required(String(audit.data()?.operationalUserId || ""), "ID operacional auditado");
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
      createdAt: FieldValue.serverTimestamp(),
    });
    return { status: "ROLLED_BACK", authUid, operationalUserId, operationId: rollbackOperationId };
  });
}
