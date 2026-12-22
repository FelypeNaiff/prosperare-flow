export const fiscalAutofillFields = [
  "legalName", "tradeName", "taxRegime", "municipalRegistration", "cnae", "street", "number",
  "complement", "district", "city", "state", "postalCode", "cityCode",
] as const;

export type FiscalAutofillField = typeof fiscalAutofillFields[number];
export type FiscalAutofillSource = "configuracao_fiscal" | "cadastro_flow" | "contora_cnpj" | "contora_cep";
export type FiscalAutofillValues = Partial<Record<FiscalAutofillField, string>>;

export interface FiscalAutofillPreview {
  values: FiscalAutofillValues;
  origins: Partial<Record<FiscalAutofillField, FiscalAutofillSource>>;
  divergences: Array<{ field: FiscalAutofillField; kept: string; candidate: string; keptSource: FiscalAutofillSource; candidateSource: FiscalAutofillSource }>;
  pending: FiscalAutofillField[];
}

const confirmationFields = new Set<FiscalAutofillField>(["taxRegime", "municipalRegistration", "city", "cityCode"]);
const text = (value: unknown) => typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
const digits = (value: unknown) => text(value).replace(/\D/g, "");
const same = (left: string, right: string) => left.localeCompare(right, "pt-BR", { sensitivity: "base" }) === 0;

function primaryCnae(value: unknown) {
  const code = digits(value).slice(0, 7);
  return code.length === 7 ? code : "";
}

function first(...values: unknown[]) {
  for (const value of values) { const normalized = text(value); if (normalized) return normalized; }
  return "";
}

function sourceValues(client: any, configuration: any) {
  const legacyAddress = client?.endereco && typeof client.endereco === "object" ? client.endereco : {};
  const flow: FiscalAutofillValues = {
    legalName: first(client?.corporateName, client?.razaoSocial),
    tradeName: first(client?.nomeFantasia, client?.corporateName, client?.razaoSocial),
    taxRegime: first(client?.taxRegime, client?.regime),
    municipalRegistration: first(client?.cityRegistration, client?.inscricaoMunicipal),
    cnae: primaryCnae(first(client?.primaryCnae, client?.cnae)),
    street: first(typeof client?.address === "string" ? client.address : "", legacyAddress.logradouro, client?.logradouro),
    number: first(client?.numero, legacyAddress.numero),
    complement: first(client?.complemento, legacyAddress.complemento),
    district: first(client?.neighborhood, legacyAddress.bairro, client?.bairro),
    city: first(client?.city, legacyAddress.cidade, client?.cidade),
    state: first(client?.state, legacyAddress.uf, client?.uf).toUpperCase(),
    postalCode: digits(first(client?.zipCode, legacyAddress.cep, client?.cep)),
    cityCode: digits(first(client?.cityCode, client?.codigoIbge, legacyAddress.codigoIbge)),
  };
  const fiscal: FiscalAutofillValues = {
    taxRegime: text(configuration?.taxRegime), municipalRegistration: text(configuration?.municipalRegistration),
    cnae: primaryCnae(configuration?.cnae), city: text(configuration?.city), state: text(configuration?.state).toUpperCase(),
    cityCode: digits(configuration?.cityCode),
  };
  return { flow, fiscal };
}

export function buildFlowAutofillPreview(client: any, configuration: any): FiscalAutofillPreview {
  const { flow, fiscal } = sourceValues(client, configuration);
  const values: FiscalAutofillValues = {}; const origins: FiscalAutofillPreview["origins"] = {}; const divergences: FiscalAutofillPreview["divergences"] = [];
  for (const field of fiscalAutofillFields) {
    const configured = text(fiscal[field]); const registered = text(flow[field]);
    if (configured) { values[field] = configured; origins[field] = "configuracao_fiscal"; }
    else if (registered) { values[field] = registered; origins[field] = "cadastro_flow"; }
    if (configured && registered && !same(configured, registered)) divergences.push({ field, kept: configured, candidate: registered, keptSource: "configuracao_fiscal", candidateSource: "cadastro_flow" });
  }
  return { values, origins, divergences, pending: fiscalAutofillFields.filter((field) => !text(values[field])) };
}

function payload(raw: any) { return raw?.data?.payload ?? raw?.payload ?? raw?.data ?? raw ?? {}; }
function addressOf(data: any) { return data?.address && typeof data.address === "object" ? data.address : {}; }

export function normalizeContoraCnpj(raw: unknown): FiscalAutofillValues {
  const data: any = payload(raw); const address = addressOf(data);
  return {
    legalName: first(data.legal_name, data.razao_social, data.corporate_name), tradeName: first(data.trade_name, data.nome_fantasia),
    taxRegime: first(data.tax_regime, data.regime_tributario), municipalRegistration: first(data.municipal_registration, data.inscricao_municipal),
    cnae: primaryCnae(first(data.primary_cnae, data.cnae)), street: first(address.street, address.logradouro, data.street, data.logradouro),
    number: first(address.number, address.numero, data.number, data.numero), complement: first(address.complement, address.complemento, data.complement, data.complemento),
    district: first(address.district, address.bairro, data.district, data.bairro), city: first(address.city, address.cidade, data.city, data.city_name, data.municipio),
    state: first(address.state, address.uf, data.state, data.state_code, data.uf).toUpperCase(), postalCode: digits(first(address.postal_code, address.cep, data.postal_code, data.cep)),
    cityCode: digits(first(address.city_code, address.codigo_ibge, data.city_code, data.codigo_municipio_ibge)),
  };
}

export function normalizeContoraCep(raw: unknown): FiscalAutofillValues {
  const data: any = payload(raw); const address = addressOf(data); const source = Object.keys(address).length ? address : data;
  return { street: first(source.street, source.logradouro), complement: first(source.complement, source.complemento), district: first(source.district, source.bairro), city: first(source.city, source.city_name, source.cidade, source.localidade), state: first(source.state, source.state_code, source.uf).toUpperCase(), postalCode: digits(first(source.postal_code, source.cep)), cityCode: digits(first(source.city_code, source.codigo_ibge, source.ibge)) };
}

export function mergeMissingAutofill(current: Record<string, any>, candidates: FiscalAutofillValues, source: FiscalAutofillSource, existingOrigins: FiscalAutofillPreview["origins"] = {}) {
  const next = { ...current }; const applied: FiscalAutofillField[] = []; const divergences: FiscalAutofillPreview["divergences"] = [];
  for (const field of fiscalAutofillFields) {
    const candidate = text(candidates[field]); if (!candidate) continue;
    const existing = text(next[field]);
    if (!existing) { next[field] = candidate; applied.push(field); }
    else if (!same(existing, candidate)) divergences.push({ field, kept: existing, candidate, keptSource: existingOrigins[field] || "cadastro_flow", candidateSource: source });
  }
  return { next, applied, divergences };
}

export function requiresResponsibleConfirmation(field: FiscalAutofillField) { return confirmationFields.has(field); }
