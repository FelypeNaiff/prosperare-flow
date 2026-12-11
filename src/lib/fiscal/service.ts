import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "./firebase-admin";
import { contoraClient, ContoraError, contoraTokenEnvironment } from "./contora-client";
import { getFiscalConfig } from "./config";
import { documentMode, isClearlyFictitiousCompany, isCompanyHomologationAuthorized, isSimulatedIdentifier, resolveOperationMode } from "./operation-mode";
import { certificateOwnership, normalizeMunicipalAgreement, normalizeRejection } from "./contracts";
import { fiscalDraftReviewPending, fiscalProfilePendingFields, isFiscalProfileConfirmed } from "./validation";
import type { FiscalDocumentRecord, FiscalStatus, NfseDraftInput } from "./types";
import { resolveFiscalDataMode } from "./data-mode";

function now() { return new Date().toISOString(); }
function dataOf(response: any) { return response?.data ?? response; }

export function isLocalFiscalSimulation() {
  return resolveOperationMode() === "simulation";
}

function configId(cnpj: string) {
  const mode = resolveOperationMode();
  return mode === "simulation" ? cnpj : `${cnpj}__${mode}`;
}
function configRef(cnpj: string) { return adminDb.collection("fiscalCompanyConfigs").doc(configId(cnpj)); }

async function assertExpectedTokenEnvironment() {
  const response = await contoraClient.testConnection();
  const me = dataOf(response);
  const expected = getFiscalConfig().environment;
  if (contoraTokenEnvironment(response) !== expected) {
    throw new Error(`Token recusado: GET /me não confirmou o ambiente ${expected}.`);
  }
  return me;
}

async function assertRealCompany(ctx: any) {
  const mode = resolveOperationMode();
  if (mode === "simulation") return;
  if (isClearlyFictitiousCompany(ctx.client)) throw new Error("Empresa fictícia/local bloqueada para operações reais na Contora.");
  const config: any = await getCompanyConfig(ctx.cnpj);
  const fiscal = getFiscalConfig();
  if (mode === "production" && ctx.cnpj !== fiscal.productionPilotCnpj) throw new Error("Produção restrita à única empresa piloto configurada.");
  const authorized = mode === "production"
    ? config?.productionAuthorized === true && config?.responsibleConfirmed === true && config?.productionEnabled === true
    : isCompanyHomologationAuthorized(resolveFiscalDataMode(), ctx.client, config);
  if (!authorized) {
    throw new Error("A empresa precisa ser confirmada e expressamente habilitada pelo responsável.");
  }
  if (/^(\d)\1{13}$/.test(ctx.cnpj) || ctx.cnpj.startsWith("000000")) throw new Error("CNPJ simulado bloqueado para homologação real.");
}

function assertRemoteConfirmation(body: any) {
  const mode = resolveOperationMode();
  if (mode !== "simulation" && body?.confirmRemote !== true) {
    throw new Error("Confirmação explícita obrigatória para esta operação remota.");
  }
  if (mode === "production" && (body?.confirmProduction !== true || body?.productionConfirmation !== "CONFIRMO EMISSÃO FISCAL EM PRODUÇÃO")) {
    throw new Error("Produção exige confirmação nominal explícita no servidor.");
  }
}

export async function savePilotCompany(input: any, actorId: string) {
  if (process.env.FIREBASE_USE_EMULATORS !== "true" || !process.env.FIREBASE_PROJECT_ID?.startsWith("demo-")) {
    throw new Error("O cadastro piloto só pode ser salvo no Firebase Emulator demo-*.");
  }
  const ref = adminDb.collection("clients").doc("pilot-prosperare-servicos-contabeis");
  const data = {
    razaoSocial: input.legalName, nomeFantasia: input.tradeName, cnpj: input.cnpj,
    regime: input.taxRegime, inscricaoMunicipal: input.municipalRegistration, cnae: input.cnae || null,
    endereco: { logradouro: input.street, numero: input.number, complemento: input.complement || "", bairro: input.district, cidade: input.city, uf: input.state, cep: input.postalCode, codigoIbge: input.cityCode },
    responsibleConfirmed: true, realHomologationAuthorized: true, localTestOnly: false,
    pilotCompany: true, confirmedBy: actorId, confirmedAt: now(), updatedAt: now(),
  };
  await ref.set(data, { merge: true });
  return { id: ref.id, ...data };
}

export function mapContoraStatus(data: any): FiscalStatus {
  const cancellation = data?.cancellation?.status || data?.cancellation_status;
  if (["cancelled", "completed"].includes(cancellation)) return "cancelled";
  if (["pending", "queued", "processing"].includes(cancellation)) return "cancellation_requested";
  const status = data?.lifecycle?.status || data?.status;
  const processing = data?.lifecycle?.processing_status || data?.processing_status;
  if (status === "authorized") return "authorized";
  if (["draft", "built_unsigned", "built_signed"].includes(status)) return "draft";
  if (["authorize_pending", "queued"].includes(status) || processing === "pending") return "queued";
  if (processing === "processing") return "processing";
  if (status === "error" && processing === "failed") return "technical_error";
  if (status === "error") return "rejected";
  return "unknown";
}

export async function getCompanyConfig(cnpj: string) {
  const snap = await configRef(cnpj).get();
  return snap.exists ? { id: snap.id, ...snap.data() } : null;
}

export async function saveCompanyConfig(ctx: any, environment: "homologacao" | "producao", enabledDocuments: string[]) {
  if (environment === "producao" && !getFiscalConfig().productionEnabled) throw new Error("Produção fiscal bloqueada.");
  await assertRealCompany(ctx);
  const operationMode = resolveOperationMode();
  const ref = configRef(ctx.cnpj);
  await ref.set({ clientId: ctx.clientId, cnpj: ctx.cnpj, provider: "CONTORA", environment, operationMode, integrationStatus: "configured", enabledDocuments, updatedAt: now() }, { merge: true });
  return getCompanyConfig(ctx.cnpj);
}

export async function saveFiscalProfile(ctx: any, input: any) {
  if (resolveFiscalDataMode() !== "official") throw new Error("O perfil fiscal complementar é exclusivo do FLOW oficial.");
  const ref = configRef(ctx.cnpj);
  const fiscal = getFiscalConfig();
  const production = fiscal.operationMode === "production";
  if (production && ctx.cnpj !== fiscal.productionPilotCnpj) throw new Error("Somente a empresa piloto pode ser autorizada em produção.");
  await ref.set({
    clientId: ctx.clientId, cnpj: ctx.cnpj, provider: "CONTORA", environment: fiscal.environment, operationMode: fiscal.operationMode,
    integrationStatus: "configured", enabledDocuments: ["nfse"], taxRegime: input.taxRegime,
    municipalRegistration: input.municipalRegistration, city: input.city, state: input.state, cityCode: input.cityCode, cnae: input.cnae,
    homologationAuthorized: !production, productionAuthorized: production, responsibleConfirmed: true,
    productionEnabled: production, emissionEnabled: false, fiscalProfileStatus: "confirmed", hasPendingFiscalDraft: false,
    fiscalProfileDraft: FieldValue.delete(),
    confirmedBy: ctx.profile.id, confirmedAt: now(), updatedAt: now(),
  }, { merge: true });
  return getCompanyConfig(ctx.cnpj);
}

export async function saveFiscalProfileDraft(ctx: any, input: any) {
  if (resolveFiscalDataMode() !== "official") throw new Error("O rascunho fiscal complementar é exclusivo do FLOW oficial.");
  const draft = {
    legalName: input.legalName || "", tradeName: input.tradeName || "", taxRegime: input.taxRegime || "",
    municipalRegistration: input.municipalRegistration || "", cnae: input.cnae || "", street: input.street || "",
    number: input.number || "", complement: input.complement || "", district: input.district || "", city: input.city || "",
    state: input.state || "", postalCode: input.postalCode || "", cityCode: input.cityCode || "",
  };
  await configRef(ctx.cnpj).set({
    clientId: ctx.clientId, cnpj: ctx.cnpj, provider: "CONTORA", fiscalProfileDraft: draft,
    fiscalProfileDraftPending: fiscalDraftReviewPending(draft), hasPendingFiscalDraft: true,
    updatedAt: now(), draftUpdatedBy: ctx.profile.id, draftUpdatedAt: now(),
  }, { merge: true });
  return getCompanyConfig(ctx.cnpj);
}

function assertConfirmedFiscalProfile(config: any) {
  if (!isFiscalProfileConfirmed(config)) {
    throw new Error(`Perfil fiscal incompleto. Confirme antes de operar na Contora: ${fiscalProfilePendingFields(config).join(", ") || "confirmações fiscais"}.`);
  }
}

export async function syncCompany(ctx: any, body: any = {}) {
  await assertRealCompany(ctx);
  const client = ctx.client;
  const fiscalProfile: any = await getCompanyConfig(ctx.cnpj);
  assertConfirmedFiscalProfile(fiscalProfile);
  const address = client.endereco || client.address || {};
  const taxRegimeMap: Record<string, string> = { "MEI": "mei", "SIMPLES NACIONAL": "simples", "LUCRO PRESUMIDO": "presumido", "LUCRO REAL": "real" };
  const payload: any = {
    legal_name: client.razaoSocial, trade_name: client.nomeFantasia || client.razaoSocial,
    document: ctx.cnpj, tax_regime: taxRegimeMap[String(fiscalProfile?.taxRegime || client.regime || "").toUpperCase()],
    state_registration: client.inscricaoEstadual || undefined, municipal_registration: fiscalProfile?.municipalRegistration || client.inscricaoMunicipal || undefined,
    state_code: fiscalProfile?.state || address.uf || client.uf, city_code: String(fiscalProfile?.cityCode || address.codigoIbge || client.codigoIbge || ""),
    city_name: fiscalProfile?.city || address.cidade || client.cidade, street: address.logradouro || client.logradouro,
    number: address.numero || client.numero, district: address.bairro || client.bairro,
    postal_code: String(address.cep || client.cep || "").replace(/\D/g, ""), phone: String(client.telefone || "").replace(/\D/g, "") || undefined,
  };
  if (!payload.legal_name || !payload.tax_regime || !payload.state_code) throw new Error("Complete razão social, regime tributário e UF antes de sincronizar.");
  if (isLocalFiscalSimulation()) {
    await configRef(ctx.cnpj).set({
      clientId: ctx.clientId, cnpj: ctx.cnpj, provider: "CONTORA", environment: "homologacao",
      providerCompanyId: `local-${ctx.clientId}`, integrationStatus: "active", enabledDocuments: ["nfse"],
      operationMode: "simulation", localSimulation: true, updatedAt: now(),
    }, { merge: true });
    return getCompanyConfig(ctx.cnpj);
  }
  assertRemoteConfirmation(body);
  await assertExpectedTokenEnvironment();
  payload.default_environment = getFiscalConfig().environment;
  const result = dataOf(await contoraClient.upsertCompany(ctx.cnpj, payload));
  const providerCompanyId = result.id || result.company?.id;
  if (!providerCompanyId) throw new Error("Resposta da Contora sem identificador de empresa.");
  if (isSimulatedIdentifier(providerCompanyId)) throw new Error("Identificador simulado recusado na homologação real.");
  await configRef(ctx.cnpj).set({
    clientId: ctx.clientId, cnpj: ctx.cnpj, provider: "CONTORA", environment: getFiscalConfig().environment,
    operationMode: resolveOperationMode(), providerCompanyId, integrationStatus: "active", enabledDocuments: ["nfse"], localSimulation: false, updatedAt: now(),
  }, { merge: true });
  return getCompanyConfig(ctx.cnpj);
}

export async function refreshCertificateStatus(ctx: any) {
  await assertRealCompany(ctx);
  const config: any = await getCompanyConfig(ctx.cnpj);
  if (!config?.providerCompanyId) throw new Error("Sincronize a empresa antes de consultar o certificado.");
  if (isLocalFiscalSimulation()) return config.certificate || { status: "not_uploaded", checkedAt: now(), localSimulation: true };
  if (isSimulatedIdentifier(config.providerCompanyId)) throw new Error("Vínculo simulado não pode consultar a Contora real.");
  await assertExpectedTokenEnvironment();
  const company = dataOf(await contoraClient.getCompany(config.providerCompanyId));
  if (String(company.document || "").replace(/\D/g, "") !== ctx.cnpj) throw new Error("A empresa retornada pela Contora não corresponde ao CNPJ do FLOW.");
  const certificate = company.certificate;
  const ownership = certificateOwnership(ctx.cnpj, certificate?.document);
  const snapshot = certificate ? { status: "uploaded", name: certificate.name || null, document: certificate.document || null, expiresAt: certificate.valid_until || null, checkedAt: now(), lastValidatedAt: certificate.last_validated_at || null, ownership } : { status: "not_uploaded", checkedAt: now(), ownership: "unknown" };
  await configRef(ctx.cnpj).set({ certificate: snapshot, updatedAt: now() }, { merge: true });
  return snapshot;
}

export async function consultMunicipalAgreement(ctx: any, cityCode: string) {
  await assertRealCompany(ctx);
  const config: any = await getCompanyConfig(ctx.cnpj);
  if (!config?.providerCompanyId) throw new Error("Vincule a empresa antes de consultar o convênio municipal.");
  if (isLocalFiscalSimulation()) {
    return normalizeMunicipalAgreement({}, { cityCode, environment: "homologacao", companyId: config.providerCompanyId, checkedAt: now() });
  }
  if (isSimulatedIdentifier(config.providerCompanyId)) throw new Error("Vínculo simulado não pode consultar a Contora real.");
  if (config.certificate?.status !== "uploaded") throw new Error("A consulta de convênio exige certificado A1 ativo cadastrado na Contora.");
  if (config.certificate?.ownership === "different_root") throw new Error("O certificado informado não pertence à mesma raiz de CNPJ da empresa emitente.");
  await assertExpectedTokenEnvironment();
  const result = normalizeMunicipalAgreement(await contoraClient.getNfseMunicipalAgreement(config.providerCompanyId, cityCode), {
    cityCode, environment: getFiscalConfig().environment, companyId: config.providerCompanyId, checkedAt: now(),
  });
  await configRef(ctx.cnpj).set({ municipalAgreements: { [cityCode]: result }, updatedAt: now() }, { merge: true });
  return result;
}

export async function listDocuments(clientId: string) {
  const snap = await adminDb.collection("fiscalDocuments").where("clientId", "==", clientId).limit(100).get();
  const mode = resolveOperationMode();
  return snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })).filter((record: any) => documentMode(record) === mode).sort((a: any, b: any) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export async function createDraft(ctx: any, input: NfseDraftInput, body: any = {}) {
  await assertRealCompany(ctx);
  const config: any = await getCompanyConfig(ctx.cnpj);
  assertConfirmedFiscalProfile(config);
  if (!config?.providerCompanyId || config.integrationStatus !== "active") throw new Error("Empresa ainda não foi vinculada à Contora.");
  if (config.environment !== input.environment) throw new Error("Ambiente da empresa e do documento são incompatíveis.");
  const operationMode = resolveOperationMode();
  const configuredMode = config.operationMode || (config.localSimulation ? "simulation" : undefined);
  if (configuredMode !== operationMode) throw new Error("Modo da empresa e modo fiscal atual são incompatíveis.");
  if (operationMode === "homologation" && isSimulatedIdentifier(config.providerCompanyId)) throw new Error("Identificador simulado bloqueado.");
  if (operationMode !== "simulation") assertRemoteConfirmation(body);
  const id = `${operationMode}_${ctx.cnpj}_${input.idempotencyKey}`.replace(/[^A-Za-z0-9_-]/g, "_");
  const ref = adminDb.collection("fiscalDocuments").doc(id);
  const existing = await ref.get();
  if (existing.exists) return { id: existing.id, ...existing.data(), duplicate: true };
  const timestamp = now();
  const initial: FiscalDocumentRecord = {
    id, clientId: ctx.clientId, companyCnpj: ctx.cnpj, provider: "CONTORA", environment: input.environment, operationMode,
    documentType: "nfse", idempotencyKey: input.idempotencyKey, providerCompanyId: config.providerCompanyId,
    fiscalStatus: "draft", payload: input.payload, createdBy: ctx.profile.id, createdAt: timestamp, updatedAt: timestamp,
    history: [{ action: "draft_created", at: timestamp, actorId: ctx.profile.id, competence: input.payload.service.competence }],
  };
  try {
    await ref.create(initial);
  } catch (error: any) {
    if (error?.code === 6) { const snap = await ref.get(); return { id: snap.id, ...snap.data(), duplicate: true }; }
    throw error;
  }
  if (isLocalFiscalSimulation()) {
    await ref.update({ providerDocumentId: `local-${id}`, localSimulation: true, updatedAt: now() });
    const local = await ref.get(); return { id: local.id, ...local.data() };
  }
  await assertExpectedTokenEnvironment();
  try {
    const response = dataOf(await contoraClient.createNfse(config.providerCompanyId, { environment: input.environment, series: input.series, number: input.number, payload: input.payload }, input.idempotencyKey));
    const providerDocumentId = response.id;
    await ref.update({ providerDocumentId, fiscalStatus: mapContoraStatus(response), processingStatus: response.processing_status || response.lifecycle?.processing_status || null, updatedAt: now() });
  } catch (error) {
    const unknown = error instanceof ContoraError && error.retryable;
    await ref.update({ fiscalStatus: unknown ? "unknown" : "technical_error", lastErrorMessage: error instanceof Error ? error.message.slice(0, 500) : "Falha técnica", updatedAt: now() });
    throw error;
  }
  const snap = await ref.get(); return { id: snap.id, ...snap.data() };
}

export async function performDocumentAction(ctx: any, documentId: string, action: string, body: any = {}) {
  await assertRealCompany(ctx);
  const ref = adminDb.collection("fiscalDocuments").doc(documentId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Documento não encontrado.");
  const record: any = snap.data();
  if (record.clientId !== ctx.clientId || record.companyCnpj !== ctx.cnpj) throw new Error("Documento pertence a outra empresa.");
  if (action === "dispatch") assertConfirmedFiscalProfile(await getCompanyConfig(ctx.cnpj));
  if (documentMode(record) !== resolveOperationMode()) throw new Error("Documento pertence a outro modo de operação fiscal.");
  if (!record.providerDocumentId) throw new Error("Documento sem identificador remoto; reconciliação manual necessária.");
  const mutating = action === "dispatch" || action === "cancel";
  if (action === "dispatch" && record.fiscalStatus === "unknown") throw new Error("Resultado desconhecido: consulte/reconcilie antes de retransmitir.");
  if (action === "cancel" && (typeof body.reason !== "string" || body.reason.length < 15 || body.reason.length > 255)) throw new Error("Justificativa deve ter entre 15 e 255 caracteres.");
  if (isLocalFiscalSimulation()) {
    const fiscalStatus = action === "dispatch" ? "authorized" : action === "cancel" ? "cancelled" : record.fiscalStatus;
    await ref.update({
      fiscalStatus, processingStatus: "completed", localSimulation: true,
      number: record.number || (action === "dispatch" ? "SIM-000001" : null),
      operation: { action, state: "completed", finishedAt: now() }, updatedAt: now(), revision: FieldValue.increment(1),
    });
    const local = await ref.get(); return { id: local.id, ...local.data() };
  }
  if (isSimulatedIdentifier(record.providerCompanyId) || isSimulatedIdentifier(record.providerDocumentId)) throw new Error("Identificador simulado bloqueado para operação remota.");
  if (mutating) assertRemoteConfirmation(body);
  await assertExpectedTokenEnvironment();
  if (action === "dispatch" && !getFiscalConfig().competenceConfirmed) {
    throw new Error("Transmissão bloqueada: habilite CONTORA_NFSE_COMPETENCE_CONFIRMED somente após validar service.competence em homologação.");
  }
  if (action === "dispatch" && !record.payload?.service?.competence) throw new Error("Documento sem data de competência não pode ser transmitido.");
  if (action === "dispatch" && record.certificate?.ownership === "different_root") throw new Error("Emissão bloqueada: certificado de raiz de CNPJ diferente da empresa.");
  if (action === "dispatch") {
    const config: any = await getCompanyConfig(ctx.cnpj);
    if (config?.certificate?.ownership === "different_root") throw new Error("Emissão bloqueada: certificado de raiz de CNPJ diferente da empresa.");
  }
  if (mutating) {
    await adminDb.runTransaction(async (transaction) => {
      const latest = await transaction.get(ref); const current: any = latest.data();
      const operationAge = Date.now() - Date.parse(current.operation?.startedAt || "");
      if (current.operation?.state === "running" && Number.isFinite(operationAge) && operationAge < 2 * 60_000) throw new Error("Já existe uma operação fiscal em andamento para este documento.");
      transaction.update(ref, { operation: { action, state: "running", startedAt: now(), actorId: ctx.profile.id }, updatedAt: now() });
    });
  }
  let response: any;
  try {
    if (action === "dispatch") response = await contoraClient.dispatchNfse(record.providerCompanyId, record.providerDocumentId, `${record.idempotencyKey}:dispatch`);
    else if (action === "status") response = await contoraClient.nfseStatus(record.providerCompanyId, record.providerDocumentId);
    else if (action === "refresh") response = await contoraClient.refreshNfse(record.providerCompanyId, record.providerDocumentId);
    else if (action === "cancel") response = await contoraClient.cancelNfse(record.providerCompanyId, record.providerDocumentId, body.reason, `${record.idempotencyKey}:cancel`, body.cancellationCode);
    else throw new Error("Ação fiscal inválida.");
  } catch (error) {
    if (mutating) {
      const unknown = error instanceof ContoraError && error.retryable;
      await ref.update({ fiscalStatus: unknown ? "unknown" : record.fiscalStatus, operation: { action, state: unknown ? "unknown" : "failed", finishedAt: now() }, lastErrorMessage: error instanceof Error ? error.message.slice(0, 500) : "Falha fiscal", updatedAt: now() });
    }
    throw error;
  }
  const data = dataOf(response) || {};
  const rejection = normalizeRejection(data, { environment: record.environment, municipality: record.payload?.service?.incidence_city_code, operationId: record.providerDocumentId });
  const update = {
    fiscalStatus: action === "cancel" ? "cancellation_requested" : mapContoraStatus(data),
    processingStatus: data.processing_status || data.lifecycle?.processing_status || null,
    accessKey: data.access_key || record.accessKey || null,
    number: String(data.display_number || data.nfse_number || data.number || record.number || "") || null,
    lastErrorCode: rejection?.code || data.last_error_code || null, lastErrorMessage: rejection?.description || data.last_error_message || null, rejection,
    providerSnapshot: data, operation: mutating ? { action, state: "completed", finishedAt: now() } : record.operation?.state === "unknown" ? { action, state: "reconciled", finishedAt: now() } : record.operation || null, updatedAt: now(), revision: FieldValue.increment(1),
    history: FieldValue.arrayUnion({ action, at: now(), actorId: ctx.profile.id, competence: record.payload?.service?.competence, status: mapContoraStatus(data), rejection }),
  };
  await ref.update(update);
  const next = await ref.get(); return { id: next.id, ...next.data() };
}
