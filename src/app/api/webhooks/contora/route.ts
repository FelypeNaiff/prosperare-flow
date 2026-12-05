import { adminDb } from "@/lib/fiscal/firebase-admin";
import { getFiscalConfig } from "@/lib/fiscal/config";
import { verifyContoraWebhook } from "@/lib/fiscal/webhook-security";
import { reconcileWebhookStatus } from "@/lib/fiscal/webhook-reconciliation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const raw = await request.text(); const timestamp = request.headers.get("x-fiscal-timestamp") || "";
  const signature = request.headers.get("x-fiscal-signature") || ""; const idempotencyKey = request.headers.get("x-fiscal-idempotency-key") || "";
  const secret = getFiscalConfig().webhookSecret;
  if (!secret || !timestamp || !signature || !idempotencyKey) return Response.json({ ok: false }, { status: 401 });
  if (!verifyContoraWebhook(timestamp, raw, signature, secret)) return Response.json({ ok: false }, { status: 401 });
  let event: any; try { event = JSON.parse(raw); } catch { return Response.json({ ok: false }, { status: 400 }); }
  const eventEnvironment = event?.data?.environment;
  if (eventEnvironment && eventEnvironment !== getFiscalConfig().environment) return Response.json({ ok: false, error: "environment_mismatch" }, { status: 409 });
  const eventRef = adminDb.collection("fiscalWebhookEvents").doc(idempotencyKey.replace(/[^A-Za-z0-9_-]/g, "_"));
  try { await eventRef.create({ idempotencyKey, deliveryId: request.headers.get("x-fiscal-delivery-id"), event: event.event, payload: event, receivedAt: new Date().toISOString(), processed: false }); }
  catch (error: any) { if (error?.code === 6) return Response.json({ ok: true, duplicate: true }); throw error; }
  const data = event.data || {}; const providerDocumentId = data.document_id;
  if (providerDocumentId) {
    const docs = await adminDb.collection("fiscalDocuments").where("providerDocumentId", "==", providerDocumentId).limit(2).get();
    if (docs.size === 1) {
      const ref = docs.docs[0].ref; const current: any = docs.docs[0].data();
      if (event.company_id && event.company_id !== current.providerCompanyId) {
        await eventRef.update({ processingError: "company_mismatch" });
        return Response.json({ ok: true });
      }
      if (data.environment && data.environment !== current.environment) {
        await eventRef.update({ processingError: "environment_mismatch" });
        return Response.json({ ok: true });
      }
      const reconciliation = reconcileWebhookStatus(current.fiscalStatus, event.event, data);
      if (reconciliation.apply) await ref.update({ fiscalStatus: reconciliation.status, processingStatus: data.processing_status || null, accessKey: data.access_key || current.accessKey || null, lastErrorCode: data.last_error_code || data.cancellation_status_code || null, lastErrorMessage: data.last_error_message || data.cancellation_status_message || null, providerSnapshot: data, updatedAt: new Date().toISOString() });
      await eventRef.update({ processed: true, documentId: docs.docs[0].id, processedAt: new Date().toISOString() });
    } else await eventRef.update({ processingError: docs.empty ? "document_not_found" : "ambiguous_document" });
  }
  return Response.json({ ok: true });
}
