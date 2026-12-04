import { authorizeCompany } from "@/lib/fiscal/access";
import { adminDb } from "@/lib/fiscal/firebase-admin";
import { contoraClient } from "@/lib/fiscal/contora-client";
import { isLocalFiscalSimulation } from "@/lib/fiscal/service";
import { getFiscalConfig } from "@/lib/fiscal/config";
import { documentMode, resolveOperationMode } from "@/lib/fiscal/operation-mode";
import { createHash } from "node:crypto";

const ALLOWED = ["xml_unsigned", "xml_signed", "xml_authorized", "xml_cancelled", "pdf_danfe"];

export async function GET(request: Request) {
  try {
    const url = new URL(request.url); const cnpj = url.searchParams.get("companyCnpj");
    const ctx = await authorizeCompany(request, cnpj);
    const documentId = String(url.searchParams.get("documentId") || ""); const artifact = String(url.searchParams.get("artifact") || "");
    if (!ALLOWED.includes(artifact)) throw new Error("Artefato inválido.");
    const snap = await adminDb.collection("fiscalDocuments").doc(documentId).get(); const record: any = snap.data();
    if (!snap.exists || record.clientId !== ctx.clientId || record.companyCnpj !== ctx.cnpj) throw new Error("Documento não localizado para esta empresa.");
    if (documentMode(record) !== resolveOperationMode() || record.environment !== getFiscalConfig().environment) {
      throw new Error("Documento pertence a outro ambiente fiscal.");
    }
    const artifactRef = adminDb.collection("fiscalArtifacts").doc(`${documentId}_${artifact}`);
    const stored = await artifactRef.get();
    if (stored.exists) {
      const metadata: any = stored.data();
      const chunks = await artifactRef.collection("chunks").orderBy("index").get();
      const buffer = Buffer.concat(chunks.docs.map((chunk) => Buffer.from(String(chunk.data().contentBase64 || ""), "base64")));
      const checksum = createHash("sha256").update(buffer).digest("hex");
      if (chunks.size !== metadata.chunkCount || buffer.length !== metadata.size || checksum !== metadata.sha256) throw new Error("Integridade do artefato armazenado inválida.");
      return responseFor(buffer, metadata.contentType, documentId, artifact);
    }
    let bytes: ArrayBuffer;
    let type: string;
    if (isLocalFiscalSimulation()) {
      const local = artifact === "pdf_danfe"
        ? Buffer.from("%PDF-1.4\n% FLOW LOCAL - DOCUMENTO SEM VALIDADE FISCAL\n%%EOF\n")
        : Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><nfse simulacao="true" semValidadeFiscal="true"><documento>${documentId}</documento><numero>${record.number || "SIM"}</numero></nfse>`);
      bytes = local.buffer.slice(local.byteOffset, local.byteOffset + local.byteLength) as ArrayBuffer;
      type = artifact === "pdf_danfe" ? "application/pdf" : "application/xml";
    } else {
      const remote = await contoraClient.artifact(record.providerCompanyId, record.providerDocumentId, artifact);
      bytes = await remote.arrayBuffer();
      type = remote.headers.get("content-type") || (artifact === "pdf_danfe" ? "application/pdf" : "application/xml");
    }
    if (bytes.byteLength > 15 * 1024 * 1024) throw new Error("Artefato excede 15 MB.");
    if (!type.includes("pdf") && !type.includes("xml")) throw new Error("Formato de artefato inesperado.");
    const buffer = Buffer.from(bytes); const chunkSize = 700_000; const chunkCount = Math.ceil(buffer.length / chunkSize);
    const previous = await artifactRef.get(); const previousChunkCount = Number(previous.data()?.chunkCount || 0);
    const batch = adminDb.batch();
    batch.set(artifactRef, { clientId: ctx.clientId, companyCnpj: ctx.cnpj, documentId, artifact, contentType: type, size: bytes.byteLength, chunkCount, sha256: createHash("sha256").update(buffer).digest("hex"), storedAt: new Date().toISOString(), localSimulation: isLocalFiscalSimulation() });
    for (let index = 0; index < chunkCount; index++) batch.set(artifactRef.collection("chunks").doc(String(index).padStart(4, "0")), { index, contentBase64: buffer.subarray(index * chunkSize, (index + 1) * chunkSize).toString("base64") });
    for (let index = chunkCount; index < previousChunkCount; index++) batch.delete(artifactRef.collection("chunks").doc(String(index).padStart(4, "0")));
    await batch.commit();
    return responseFor(buffer, type, documentId, artifact);
  } catch (error) { return Response.json({ ok: false, error: error instanceof Error ? error.message : "Falha no download." }, { status: 422 }); }
}

function responseFor(bytes: Buffer, type: string, documentId: string, artifact: string) {
  return new Response(bytes, { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${documentId}-${artifact}.${type.includes("pdf") ? "pdf" : "xml"}"`, "Cache-Control": "private, no-store" } });
}
