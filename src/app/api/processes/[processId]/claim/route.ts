import { FieldValue } from "firebase-admin/firestore";
import { AuthenticatedIdentityError, authenticateOperationalRequest } from "@/lib/auth/server-identity";
import { adminDb } from "@/lib/fiscal/firebase-admin";

const privateHeaders = { "Cache-Control": "private, no-store, max-age=0" };

export async function POST(request: Request, context: { params: Promise<{ processId: string }> }) {
  try {
    const { profile } = await authenticateOperationalRequest(request);
    if (String(profile.profile || "").toUpperCase() === "CLIENTE") {
      throw new AuthenticatedIdentityError("Acesso operacional obrigatório.", 403);
    }
    const operationalUserId = String(profile.operationalUserId || profile.id || "").trim();
    const { processId } = await context.params;
    if (!operationalUserId || !processId) throw new AuthenticatedIdentityError("Identidade ou processo inválido.", 400);

    await adminDb.runTransaction(async transaction => {
      const processRef = adminDb.collection("processes").doc(processId);
      const snapshot = await transaction.get(processRef);
      if (!snapshot.exists) throw new AuthenticatedIdentityError("Processo não encontrado.", 404);
      const data = snapshot.data() || {};
      const responsible = String(data.responsavelId || "").trim();
      if (responsible && responsible !== "Geral" && responsible !== "Nenhum") {
        throw new AuthenticatedIdentityError("Processo já possui responsável.", 409);
      }
      const auditRef = adminDb.collection("processAuditLogs").doc();
      transaction.update(processRef, {
        responsavelId: operationalUserId,
        atualizadoEm: FieldValue.serverTimestamp(),
        atualizadoPor: profile.fullName || operationalUserId,
      });
      transaction.set(auditRef, {
        id: auditRef.id,
        processId,
        clientId: data.clienteId || null,
        processName: data.nomeProcesso || null,
        action: "RESPONSAVEL_ASSUMIDO",
        previousValue: responsible || null,
        newValue: operationalUserId,
        actorId: operationalUserId,
        actorName: profile.fullName || operationalUserId,
        occurredAt: FieldValue.serverTimestamp(),
      });
    });
    return Response.json({ claimed: true }, { headers: privateHeaders });
  } catch (error) {
    const status = error instanceof AuthenticatedIdentityError ? error.status : 500;
    const message = error instanceof AuthenticatedIdentityError ? error.message : "Não foi possível assumir o processo.";
    return Response.json({ error: message }, { status, headers: privateHeaders });
  }
}
