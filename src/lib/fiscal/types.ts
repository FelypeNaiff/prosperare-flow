export type FiscalProvider = "CONTORA" | "PROSPERARE_FISCAL";
export type FiscalEnvironment = "homologacao" | "producao";
export type FiscalOperationMode = "simulation" | "homologation" | "production";

export type FiscalStatus =
  | "draft"
  | "queued"
  | "processing"
  | "authorized"
  | "rejected"
  | "technical_error"
  | "unknown"
  | "cancellation_requested"
  | "cancelled"
  | "replaced";

export interface FiscalCompanyConfig {
  id: string;
  clientId: string;
  cnpj: string;
  provider: FiscalProvider;
  environment: FiscalEnvironment;
  operationMode: FiscalOperationMode;
  providerCompanyId?: string;
  integrationStatus: "not_configured" | "configured" | "active" | "error";
  enabledDocuments: string[];
  taxRegime?: "MEI" | "SIMPLES NACIONAL" | "LUCRO PRESUMIDO" | "LUCRO REAL";
  municipalRegistration?: string;
  city?: string;
  state?: string;
  cityCode?: string;
  cnae?: string;
  homologationAuthorized?: boolean;
  responsibleConfirmed?: boolean;
  productionEnabled?: boolean;
  productionAuthorized?: boolean;
  emissionEnabled?: boolean;
  certificate?: { status?: string; name?: string; document?: string; expiresAt?: string; checkedAt?: string; lastValidatedAt?: string; ownership?: "same_root" | "different_root" | "unknown" };
  updatedAt: string;
}

export interface NfseDraftInput {
  companyCnpj: string;
  idempotencyKey: string;
  environment: FiscalEnvironment;
  series?: number;
  number?: number;
  payload: {
    service: {
      description: string;
      competence: string;
      service_code?: string;
      national_tax_code?: string;
      municipal_tax_code?: string;
      total_tax_rate_sn?: number;
      approximate_tax_percentages?: { federal: number; state: number; municipal: number };
      item_list_code?: string;
      cnae?: string;
      iss_rate?: number;
      iss_tax_situation?: "tributavel" | "exportacao" | "nao_incidencia" | "imunidade" | "isencao" | "susp_judicial" | "susp_administrativa";
      iss_withheld?: boolean;
      additional_info?: string;
      incidence_city_code?: string;
    };
    taker?: {
      name: string;
      document: string;
      email?: string;
      phone?: string;
      municipal_registration?: string;
      address?: {
        street: string; number: string; complement?: string; district: string;
        city_code: string; state_code: string; postal_code: string;
      };
    };
    amounts: {
      service_amount: number;
      net_amount?: number;
      unconditional_discount?: number;
      conditional_discount?: number;
      deductions?: number;
      ir_amount?: number;
      pis_amount?: number;
      cofins_amount?: number;
      inss_amount?: number;
      csll_amount?: number;
    };
    substitution?: { replaced_access_key: string; reason_code: string; reason?: string };
  };
}

export interface FiscalDocumentRecord {
  id: string;
  clientId: string;
  companyCnpj: string;
  provider: FiscalProvider;
  environment: FiscalEnvironment;
  operationMode: FiscalOperationMode;
  documentType: "nfse";
  idempotencyKey: string;
  providerCompanyId: string;
  providerDocumentId?: string;
  fiscalStatus: FiscalStatus;
  processingStatus?: string;
  accessKey?: string;
  number?: string;
  lastErrorCode?: string;
  lastErrorMessage?: string;
  rejection?: { code?: string; description?: string; environment?: string; municipality?: string; operationId?: string };
  payload: NfseDraftInput["payload"];
  history?: Array<Record<string, unknown>>;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}
