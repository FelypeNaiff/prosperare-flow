import { z } from "zod";

const optionalMoney = z.number().nonnegative().optional();
const digits = (length: number) => z.string().regex(new RegExp(`^\\d{${length}}$`));
export const fiscalDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data deve estar no formato YYYY-MM-DD.").refine((value) => {
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(year, month - 1, day, 12, 0, 0);
  return probe.getFullYear() === year && probe.getMonth() === month - 1 && probe.getDate() === day;
}, "Data de competência inexistente.");

export const nfseDraftSchema = z.object({
  companyCnpj: z.string().min(14),
  idempotencyKey: z.string().min(16).max(100).regex(/^[A-Za-z0-9._:-]+$/),
  environment: z.enum(["homologacao", "producao"]),
  series: z.number().int().min(1).max(89999).optional(),
  number: z.number().int().positive().optional(),
  payload: z.object({
    service: z.object({
      description: z.string().min(3).max(2000),
      competence: fiscalDateSchema,
      service_code: z.string().max(30).optional(),
      national_tax_code: digits(6).optional(),
      municipal_tax_code: z.string().regex(/^\d{3,7}$/).optional(),
      total_tax_rate_sn: z.number().min(0).max(100).optional(),
      approximate_tax_percentages: z.object({ federal: z.number().min(0).max(100), state: z.number().min(0).max(100), municipal: z.number().min(0).max(100) }).refine((value) => value.federal + value.state + value.municipal > 0, "Informe ao menos um percentual aproximado positivo.").optional(),
      item_list_code: z.string().max(20).optional(),
      cnae: z.string().regex(/^[0-9.\/-]{7,10}$/).optional(),
      iss_rate: z.number().min(0).max(100).optional(),
      iss_tax_situation: z.enum(["tributavel", "exportacao", "nao_incidencia", "imunidade", "isencao", "susp_judicial", "susp_administrativa"]).optional(),
      iss_withheld: z.boolean().optional(),
      additional_info: z.string().max(2000).optional(),
      incidence_city_code: digits(7).optional(),
    }),
    taker: z.object({
      name: z.string().min(2), document: z.string().min(11), email: z.string().email().optional(),
      phone: z.string().optional(), municipal_registration: z.string().optional(),
      address: z.object({
        street: z.string().min(2), number: z.string().min(1), complement: z.string().optional(), district: z.string().min(2),
        city_code: digits(7), state_code: z.string().regex(/^[A-Z]{2}$/), postal_code: digits(8),
      }).optional(),
    }).optional(),
    amounts: z.object({
      service_amount: z.number().positive(), net_amount: optionalMoney,
      unconditional_discount: optionalMoney, conditional_discount: optionalMoney, deductions: optionalMoney,
      ir_amount: optionalMoney, pis_amount: optionalMoney, cofins_amount: optionalMoney,
      inss_amount: optionalMoney, csll_amount: optionalMoney,
    }),
    substitution: z.object({
      replaced_access_key: digits(50), reason_code: z.enum(["01", "02", "03", "04", "05", "99"]),
      reason: z.string().min(15).max(255).optional(),
    }).optional(),
  }),
}).superRefine((value, ctx) => {
  const totalDiscounts = (value.payload.amounts.unconditional_discount || 0) + (value.payload.amounts.conditional_discount || 0) + (value.payload.amounts.deductions || 0);
  if (totalDiscounts > value.payload.amounts.service_amount) ctx.addIssue({ code: "custom", path: ["payload", "amounts"], message: "Descontos e deduções excedem o serviço." });
});

export const companyConfigSchema = z.object({
  companyCnpj: z.string().min(14), environment: z.enum(["homologacao", "producao"]),
  enabledDocuments: z.array(z.enum(["nfse", "nfe", "nfce", "cte", "mdfe"])).default(["nfse"]),
});

export const pilotCompanySchema = z.object({
  legalName: z.string().min(2).max(200),
  tradeName: z.string().min(2).max(150),
  cnpj: digits(14),
  taxRegime: z.enum(["MEI", "SIMPLES NACIONAL", "LUCRO PRESUMIDO", "LUCRO REAL"]),
  municipalRegistration: z.string().min(1).max(40),
  cnae: z.string().regex(/^\d{7}$/).optional().or(z.literal("")),
  street: z.string().min(2).max(200), number: z.string().min(1).max(30),
  complement: z.string().max(100).optional(), district: z.string().min(2).max(100),
  city: z.string().min(2).max(100), state: z.string().regex(/^[A-Z]{2}$/),
  postalCode: digits(8), cityCode: digits(7),
  responsibleConfirmed: z.literal(true), remoteHomologationAuthorized: z.literal(true),
});

export const municipalAgreementSchema = z.object({
  cityCode: digits(7),
});

export const fiscalProfileSchema = z.object({
  companyCnpj: z.string().min(14),
  taxRegime: z.enum(["MEI", "SIMPLES NACIONAL", "LUCRO PRESUMIDO", "LUCRO REAL"]),
  municipalRegistration: z.string().min(1).max(40),
  city: z.string().min(2).max(100), state: z.string().regex(/^[A-Z]{2}$/), cityCode: digits(7),
  cnae: digits(7),
  homologationAuthorized: z.literal(true), responsibleConfirmed: z.literal(true),
});

const optionalDraftText = (max: number) => z.string().max(max).optional().default("");

export const fiscalProfileDraftSchema = z.object({
  companyCnpj: z.string().min(14),
  legalName: optionalDraftText(200), tradeName: optionalDraftText(150),
  taxRegime: optionalDraftText(30), municipalRegistration: optionalDraftText(40), cnae: optionalDraftText(7),
  street: optionalDraftText(200), number: optionalDraftText(30), complement: optionalDraftText(100), district: optionalDraftText(100),
  city: optionalDraftText(100), state: optionalDraftText(2), postalCode: optionalDraftText(8), cityCode: optionalDraftText(7),
});

export const confirmedFiscalProfileFields = ["taxRegime", "municipalRegistration", "city", "state", "cityCode", "cnae"] as const;

export function fiscalProfilePendingFields(profile: any) {
  return confirmedFiscalProfileFields.filter((field) => !String(profile?.[field] || "").trim());
}

export function fiscalDraftReviewPending(profile: any) {
  const pending: string[] = [...fiscalProfilePendingFields(profile)];
  if (!["street", "number", "district", "postalCode"].every((field) => String(profile?.[field] || "").trim())) pending.push("address");
  pending.push("serviceCodes");
  return [...new Set(pending)];
}

export function isFiscalProfileConfirmed(profile: any) {
  return profile?.fiscalProfileStatus !== "draft"
    && fiscalProfilePendingFields(profile).length === 0
    && profile?.responsibleConfirmed === true
    && profile?.homologationAuthorized === true;
}
