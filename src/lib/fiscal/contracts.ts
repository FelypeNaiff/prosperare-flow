export const CONFIRMED_AP_MUNICIPALITIES: Record<string, string> = {
  "1600303": "Macapá/AP",
  "1600600": "Santana/AP",
  "1600402": "Mazagão/AP",
};

export function todayInFiscalTimeZone(timeZone = "America/Belem", instant = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(instant);
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function formatCivilDatePtBr(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "—";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

export function cnpjRoot(value?: string) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length === 14 ? digits.slice(0, 8) : null;
}

export function certificateOwnership(emitterCnpj: string, certificateDocument?: string | null) {
  const emitterRoot = cnpjRoot(emitterCnpj);
  const certificateRoot = cnpjRoot(certificateDocument || "");
  if (!certificateRoot) return "unknown" as const;
  return emitterRoot === certificateRoot ? "same_root" as const : "different_root" as const;
}

export function normalizeRejection(data: any, fallback: { environment: string; municipality?: string; operationId?: string }) {
  const candidate = data?.rejection || data?.error || data?.errors?.[0] || data?.rejections?.[0] || {};
  const code = candidate?.code ?? candidate?.codigo ?? data?.last_error_code ?? data?.error_code;
  const description = candidate?.description ?? candidate?.message ?? candidate?.descricao ?? data?.last_error_message ?? data?.message;
  if (!code && !description) return null;
  return {
    code: code ? String(code) : undefined,
    description: description ? String(description).slice(0, 1000) : undefined,
    environment: String(data?.environment || fallback.environment),
    municipality: String(data?.municipality || data?.city_name || fallback.municipality || ""),
    operationId: String(data?.operation_id || data?.request_id || data?.id || fallback.operationId || ""),
  };
}

export function normalizeMunicipalAgreement(response: any, input: { cityCode: string; environment: string; companyId: string; checkedAt: string }) {
  const data = response?.data ?? response ?? {};
  const rejection = normalizeRejection(data, { environment: input.environment, municipality: CONFIRMED_AP_MUNICIPALITIES[input.cityCode], operationId: data?.id });
  return {
    cityCode: input.cityCode,
    municipality: data?.municipality ?? data?.city_name ?? data?.city ?? CONFIRMED_AP_MUNICIPALITIES[input.cityCode] ?? null,
    status: data?.status ?? data?.situation ?? data?.situacao ?? null,
    availability: data?.availability ?? data?.available ?? data?.disponibilidade ?? null,
    verified: typeof data?.verified === "boolean" ? data.verified : null,
    environment: data?.environment ?? input.environment,
    companyId: input.companyId,
    checkedAt: input.checkedAt,
    rejection,
    raw: data,
  };
}
