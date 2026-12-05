export type FiscalOperationMode = "simulation" | "homologation" | "production";

import { resolveFiscalDataMode } from "./data-mode";

export function resolveOperationMode(env: Record<string, string | undefined> = process.env): FiscalOperationMode {
  const mode = env.CONTORA_OPERATION_MODE || (env.FISCAL_LOCAL_SIMULATION === "true" ? "simulation" : "homologation");
  if (!(["simulation", "homologation", "production"] as string[]).includes(mode)) {
    throw new Error("CONTORA_OPERATION_MODE inválido.");
  }
  const dataMode = resolveFiscalDataMode(env);
  if (mode === "simulation" && dataMode !== "emulator") throw new Error("Simulação fiscal exige Firebase Emulator.");
  if (mode === "homologation") {
    if (env.CONTORA_ENVIRONMENT !== "homologacao") throw new Error("Homologação real exige CONTORA_ENVIRONMENT=homologacao.");
    if (env.CONTORA_PRODUCTION_ENABLED === "true") throw new Error("Homologação real exige CONTORA_PRODUCTION_ENABLED=false.");
    if (env.FISCAL_LOCAL_SIMULATION === "true") throw new Error("Homologação real não pode usar FISCAL_LOCAL_SIMULATION=true.");
  }
  if (mode === "production") {
    if (dataMode !== "official") throw new Error("Produção fiscal exige Firebase oficial.");
    if (env.CONTORA_ENVIRONMENT !== "producao") throw new Error("Produção fiscal exige CONTORA_ENVIRONMENT=producao.");
    if (env.CONTORA_PRODUCTION_ENABLED !== "true") throw new Error("Produção fiscal permanece bloqueada por padrão.");
    if (env.CONTORA_PRODUCTION_EMERGENCY_STOP !== "false") throw new Error("Bloqueio emergencial da produção está ativo.");
    if (!/^\d{14}$/.test(env.CONTORA_PRODUCTION_PILOT_CNPJ || "")) throw new Error("Produção fiscal exige uma única empresa piloto configurada.");
    if (env.FISCAL_LOCAL_SIMULATION === "true") throw new Error("Produção fiscal não pode usar simulação local.");
  }
  return mode as FiscalOperationMode;
}

export function isSimulatedIdentifier(value: unknown) {
  const normalized = String(value || "").trim().toLowerCase();
  return !normalized || normalized.startsWith("local-") || normalized.startsWith("sim-") || normalized.includes("fictíci") || normalized.includes("fictici");
}

export function isClearlyFictitiousCompany(client: any) {
  const text = `${client?.razaoSocial || ""} ${client?.nomeFantasia || ""}`.toLowerCase();
  return client?.localTestOnly === true || /fict[ií]ci|teste|\blocal\b/.test(text);
}

export function isCompanyHomologationAuthorized(dataMode: "emulator" | "official", client: any, fiscalConfig: any) {
  return dataMode === "official"
    ? fiscalConfig?.homologationAuthorized === true && fiscalConfig?.responsibleConfirmed === true && fiscalConfig?.productionEnabled !== true
    : client?.realHomologationAuthorized === true && client?.responsibleConfirmed === true;
}

export function documentMode(record: any): FiscalOperationMode {
  return record?.operationMode === "production" ? "production" : record?.operationMode === "homologation" ? "homologation" : "simulation";
}
