import { z } from "zod";

const digits = (value: string) => value.replace(/\D/g, "");
const requestTimeoutMs = 6_000;

export class RegistryLookupError extends Error {
  constructor(message: string, public readonly status = 422) { super(message); }
}

export function isValidCnpj(value: string) {
  const cnpj = digits(value);
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const digit = (base: string, weights: number[]) => {
    const sum = base.split("").reduce((total, item, index) => total + Number(item) * weights[index], 0);
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  const first = digit(cnpj.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = digit(cnpj.slice(0, 12) + first, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return cnpj.endsWith(`${first}${second}`);
}

const brasilCnpjSchema = z.object({
  cnpj: z.union([z.string(), z.number()]), razao_social: z.string().min(1), nome_fantasia: z.string().nullish(),
  cnae_fiscal: z.union([z.string(), z.number()]).nullish(), cnae_fiscal_descricao: z.string().nullish(),
  cnaes_secundarios: z.array(z.object({ codigo: z.union([z.string(), z.number()]), descricao: z.string().nullish() })).default([]),
  descricao_situacao_cadastral: z.string().nullish(), situacao_cadastral: z.union([z.string(), z.number()]).nullish(),
  logradouro: z.string().nullish(), numero: z.string().nullish(), complemento: z.string().nullish(), bairro: z.string().nullish(),
  municipio: z.string().nullish(), uf: z.string().nullish(), cep: z.union([z.string(), z.number()]).nullish(), codigo_municipio_ibge: z.union([z.string(), z.number()]).nullish(),
  opcao_pelo_simples: z.boolean().nullish(), opcao_pelo_mei: z.boolean().nullish(),
}).passthrough();

const viaCepSchema = z.object({ cep: z.string(), logradouro: z.string().default(""), complemento: z.string().default(""), bairro: z.string().default(""), localidade: z.string(), uf: z.string().length(2), ibge: z.string().regex(/^\d{7}$/), erro: z.boolean().optional() }).passthrough();
const municipalitySchema = z.array(z.object({ id: z.union([z.string(), z.number()]), nome: z.string() }));
const cnaeSchema = z.array(z.object({ id: z.union([z.string(), z.number()]), descricao: z.string() }));

async function publicGet(url: string) {
  const response = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "ProsperareFlow/1.0 cadastral-lookup" }, signal: AbortSignal.timeout(requestTimeoutMs), next: { revalidate: 3600 } });
  if (response.status === 404) throw new RegistryLookupError("Cadastro não encontrado na base consultada.", 404);
  if (response.status === 429) throw new RegistryLookupError("Limite temporário de consultas atingido. Tente novamente em alguns minutos.", 429);
  if (!response.ok) throw new RegistryLookupError("Serviço cadastral temporariamente indisponível.", 503);
  return response.json();
}

export function mapBrasilCnpj(raw: unknown) {
  const data = brasilCnpjSchema.parse(raw);
  const primaryCode = digits(String(data.cnae_fiscal || ""));
  return {
    source: "BrasilAPI", cnpj: digits(String(data.cnpj)), legalName: data.razao_social, tradeName: data.nome_fantasia || data.razao_social,
    primaryCnae: primaryCode, primaryCnaeDescription: data.cnae_fiscal_descricao || "",
    secondaryCnaes: data.cnaes_secundarios.map((item) => ({ code: digits(String(item.codigo)), description: item.descricao || "" })),
    registrationStatus: data.descricao_situacao_cadastral || String(data.situacao_cadastral || ""),
    street: data.logradouro || "", number: data.numero || "", complement: data.complemento || "", district: data.bairro || "",
    city: data.municipio || "", state: (data.uf || "").toUpperCase(), postalCode: digits(String(data.cep || "")), cityCode: digits(String(data.codigo_municipio_ibge || "")),
    simpleNational: data.opcao_pelo_simples ?? null, mei: data.opcao_pelo_mei ?? null,
  };
}

export async function lookupCnpj(value: string) {
  const cnpj = digits(value);
  if (!isValidCnpj(cnpj)) throw new RegistryLookupError("CNPJ inválido. Confira os dígitos verificadores.", 400);
  try { return mapBrasilCnpj(await publicGet(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`)); }
  catch (error) {
    if (error instanceof RegistryLookupError || error instanceof z.ZodError) throw error;
    throw new RegistryLookupError("Não foi possível consultar o CNPJ agora. O preenchimento manual continua disponível.", 503);
  }
}

export function mapViaCep(raw: unknown) {
  if (raw && typeof raw === "object" && "erro" in raw && (raw as { erro?: unknown }).erro === true) throw new RegistryLookupError("CEP não encontrado.", 404);
  const data = viaCepSchema.parse(raw);
  return { source: "ViaCEP", postalCode: digits(data.cep), street: data.logradouro, complement: data.complemento, district: data.bairro, city: data.localidade, state: data.uf, cityCode: data.ibge };
}

export async function lookupCep(value: string) {
  const cep = digits(value);
  if (cep.length !== 8) throw new RegistryLookupError("CEP inválido. Informe oito dígitos.", 400);
  try { return mapViaCep(await publicGet(`https://viacep.com.br/ws/${cep}/json/`)); }
  catch (error) {
    if (error instanceof RegistryLookupError || error instanceof z.ZodError) throw error;
    throw new RegistryLookupError("Não foi possível consultar o CEP agora. O preenchimento manual continua disponível.", 503);
  }
}

export async function lookupMunicipalities(value: string) {
  const state = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(state)) throw new RegistryLookupError("UF inválida.", 400);
  const data = municipalitySchema.parse(await publicGet(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${state}/municipios`));
  return data.map((item) => ({ code: String(item.id), name: item.nome })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export async function lookupCnaes(value: string) {
  const query = value.trim().toLocaleLowerCase("pt-BR"); const queryDigits = digits(query);
  if (query.length < 2) throw new RegistryLookupError("Informe ao menos dois caracteres para pesquisar CNAE.", 400);
  const data = cnaeSchema.parse(await publicGet("https://servicodados.ibge.gov.br/api/v2/cnae/subclasses"));
  return data.filter((item) => (queryDigits.length > 0 && String(item.id).includes(queryDigits)) || item.descricao.toLocaleLowerCase("pt-BR").includes(query)).slice(0, 20).map((item) => ({ code: digits(String(item.id)), description: item.descricao }));
}
