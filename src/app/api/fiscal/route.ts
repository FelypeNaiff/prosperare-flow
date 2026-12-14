import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { authenticateFiscalRequest, authorizeCompany, canAdministerFiscalIntegration, FiscalAccessError } from "@/lib/fiscal/access";
import { contoraClient, contoraTokenEnvironment } from "@/lib/fiscal/contora-client";
import { getFiscalConfig } from "@/lib/fiscal/config";
import { consultMunicipalAgreement, createDraft, getCompanyConfig, isLocalFiscalSimulation, listDocuments, performDocumentAction, refreshCertificateStatus, saveCompanyConfig, saveFiscalProfile, saveFiscalProfileDraft, savePilotCompany, syncCompany } from "@/lib/fiscal/service";
import { companyConfigSchema, fiscalProfileDraftSchema, fiscalProfileSchema, municipalAgreementSchema, nfseDraftSchema, pilotCompanySchema } from "@/lib/fiscal/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "private, no-store");
  return NextResponse.json(body, { ...init, headers });
}

function errorResponse(error: unknown) {
  const status = error instanceof FiscalAccessError ? error.status : error instanceof ZodError ? 400 : 422;
  const message = error instanceof ZodError ? error.issues.map((x) => x.message).join("; ") : error instanceof Error ? error.message : "Falha fiscal inesperada.";
  return json({ ok: false, error: message }, { status });
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url); const cnpj = url.searchParams.get("companyCnpj");
    const ctx = await authorizeCompany(request, cnpj);
    const [configuration, documents] = await Promise.all([getCompanyConfig(ctx.cnpj), listDocuments(ctx.clientId)]);
    const config = getFiscalConfig();
    return json({ ok: true, data: { configuration, documents, environment: config.environment, operationMode: config.operationMode, dataMode: config.dataMode, enabled: config.enabled, productionEnabled: config.productionEnabled, emergencyStop: config.emergencyStop, localSimulation: isLocalFiscalSimulation(), competenceConfirmed: config.competenceConfirmed } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const body = await request.json(); const action = String(body.action || "");
    if (action === "save-pilot-company") {
      const actor = await authenticateFiscalRequest(request);
      const role = String(actor.profile.role || actor.profile.profile || "").toUpperCase();
      if (!canAdministerFiscalIntegration(role)) throw new FiscalAccessError("Perfil sem permissão para cadastrar a empresa piloto.");
      const input = pilotCompanySchema.parse(body.company);
      return json({ ok: true, data: await savePilotCompany(input, String(actor.profile.id)) });
    }
    if (action === "save-fiscal-profile") {
      const ctx = await authorizeCompany(request, body.companyCnpj, true);
      if (!canAdministerFiscalIntegration(ctx.role)) throw new FiscalAccessError("Perfil sem permissão para autorizar homologação fiscal.");
      return json({ ok: true, data: await saveFiscalProfile(ctx, fiscalProfileSchema.parse(body)) });
    }
    if (action === "save-fiscal-profile-draft") {
      const ctx = await authorizeCompany(request, body.companyCnpj, true);
      if (!canAdministerFiscalIntegration(ctx.role)) throw new FiscalAccessError("Perfil sem permissão para preparar o rascunho fiscal.");
      return json({ ok: true, data: await saveFiscalProfileDraft(ctx, fiscalProfileDraftSchema.parse(body)) });
    }
    const ctx = await authorizeCompany(request, body.companyCnpj, true);
    const administrative = ["test-connection", "configure", "sync-company", "refresh-certificate", "consult-municipal-agreement"];
    if (administrative.includes(action) && !canAdministerFiscalIntegration(ctx.role)) {
      throw new FiscalAccessError("Perfil sem permissão para administrar a integração fiscal.");
    }
    if (action === "test-connection") {
      if (isLocalFiscalSimulation()) return json({ ok: true, data: { environment: "homologacao", mode: "simulation", connected: true } });
      const result: any = await contoraClient.testConnection();
      const data = result?.data ?? result;
      const fiscal = getFiscalConfig();
      if (contoraTokenEnvironment(result) !== fiscal.environment) throw new Error(`O token informado não foi confirmado como ${fiscal.environment} pelo GET /me.`);
      return json({ ok: true, data: { connected: true, environment: fiscal.environment, mode: fiscal.operationMode } });
    }
    if (action === "configure") {
      const input = companyConfigSchema.parse(body);
      return json({ ok: true, data: await saveCompanyConfig(ctx, input.environment, input.enabledDocuments) });
    }
    if (action === "sync-company") return json({ ok: true, data: await syncCompany(ctx, body) });
    if (action === "refresh-certificate") return json({ ok: true, data: await refreshCertificateStatus(ctx) });
    if (action === "consult-municipal-agreement") {
      const input = municipalAgreementSchema.parse(body);
      return json({ ok: true, data: await consultMunicipalAgreement(ctx, input.cityCode) });
    }
    if (action === "create-draft") {
      const input = nfseDraftSchema.parse(body);
      return json({ ok: true, data: await createDraft(ctx, input, body) }, { status: 201 });
    }
    if (["dispatch", "status", "refresh", "cancel"].includes(action)) {
      return json({ ok: true, data: await performDocumentAction(ctx, String(body.documentId || ""), action, body) });
    }
    throw new Error("Ação fiscal não suportada.");
  } catch (error) { return errorResponse(error); }
}
