import type { FiscalEnvironment } from "./types";
import { resolveOperationMode } from "./operation-mode";
import { resolveFiscalDataMode } from "./data-mode";

const OFFICIAL_BASE_URL = "https://fiscal.contora.com.br/api/v1";

export function getFiscalConfig() {
  const operationMode = resolveOperationMode();
  const dataMode = resolveFiscalDataMode();
  const environment = (process.env.CONTORA_ENVIRONMENT || "homologacao") as FiscalEnvironment;
  const baseUrl = (process.env.CONTORA_BASE_URL || OFFICIAL_BASE_URL).replace(/\/$/, "");
  if (!baseUrl.startsWith("https://")) throw new Error("CONTORA_BASE_URL deve usar HTTPS.");
  if (!(["homologacao", "producao"] as string[]).includes(environment)) throw new Error("CONTORA_ENVIRONMENT inválido.");
  const enabled = process.env.CONTORA_ENABLED === "true";
  const productionEnabled = process.env.CONTORA_PRODUCTION_ENABLED === "true";
  if (environment === "producao" && !productionEnabled) throw new Error("Produção fiscal permanece bloqueada.");
  return {
    provider: "CONTORA" as const,
    baseUrl,
    environment,
    enabled,
    productionEnabled,
    token: environment === "producao"
      ? process.env.CONTORA_API_TOKEN_PRODUCAO
      : process.env.CONTORA_API_TOKEN_HOMOLOGACAO,
    webhookSecret: environment === "producao"
      ? process.env.CONTORA_WEBHOOK_SECRET_PRODUCAO
      : process.env.CONTORA_WEBHOOK_SECRET,
    operationMode,
    dataMode,
    competenceConfirmed: process.env.CONTORA_NFSE_COMPETENCE_CONFIRMED === "true",
    emergencyStop: process.env.CONTORA_PRODUCTION_EMERGENCY_STOP !== "false",
    productionPilotCnpj: (process.env.CONTORA_PRODUCTION_PILOT_CNPJ || "").replace(/\D/g, ""),
  };
}

export function assertContoraEnabled() {
  const config = getFiscalConfig();
  if (!config.enabled) throw new Error("Integração Contora desabilitada.");
  if (!(["homologation", "production"] as string[]).includes(config.operationMode)) throw new Error("A API real da Contora não pode ser usada em simulação.");
  if (config.operationMode === "production" && (!config.productionEnabled || config.emergencyStop)) throw new Error("Produção fiscal bloqueada.");
  if (!config.token) throw new Error(`Token Contora de ${config.environment} não configurado.`);
  return config;
}
