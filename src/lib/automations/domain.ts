export const EXECUTION_STATUSES = [
  "PENDENTE",
  "EM_EXECUCAO",
  "AGUARDANDO_APROVACAO",
  "AGUARDANDO_ACAO_HUMANA",
  "CONCLUIDO",
  "FALHOU",
  "CANCELADO",
  "BLOQUEADO",
] as const

export type ExecutionStatus = typeof EXECUTION_STATUSES[number]

export const AUTOMATION_RISK_LEVELS = [
  "CONSULTA",
  "ANALISE",
  "GERACAO_RELATORIO",
  "ATUALIZACAO_ADMINISTRATIVA",
  "ALTERACAO_DADOS_FISCAIS",
  "TRANSMISSAO_OBRIGACAO",
  "EMISSAO_DOCUMENTO_FISCAL",
  "PAGAMENTO",
] as const

export const AUTOPILOT_SKILL_CATALOG = [
  "Configuração do Autopilot",
  "Gestão do escritório contábil",
  "Acesso direto ao e-CAC com certificado",
  "Situação fiscal e certidões negativas",
  "Caixa postal e-CAC",
  "FGTS Digital",
  "SPED e recibos",
  "Reforma Tributária, CBS, IBS e NCM",
  "Emissão de DARF e DAS",
  "PER/DCOMP",
  "Pré-validador ECD e ECF",
  "Tabelas vigentes de Departamento Pessoal",
].map((name, index) => ({
  id: `autopilot-${String(index + 1).padStart(2, "0")}`,
  name,
  description: "Metadado inicial do Kit Contábil Sem Clique Autopilot. Conteúdo proprietário ainda não importado.",
  category: "AUTOPILOT",
  department: index === 11 ? "DEPARTAMENTO PESSOAL" : "CONTÁBIL/FISCAL",
  version: "0.0.0",
  origin: "Kit adquirido — conteúdo pendente de análise de licença",
  instructions: null,
  prerequisites: [],
  expectedInputs: [],
  expectedOutputs: [],
  requiredTools: [],
  requiredPermissions: [],
  humanApprovalRequired: true,
  executionMechanism: "NÃO DEFINIDO",
  status: "NAO_CONFIGURADA",
}))

export const PROVIDER_CATALOG = [
  { id: "openai", name: "OpenAI", status: "NAO_CONFIGURADO", paidCallsEnabled: false },
  { id: "anthropic", name: "Anthropic Claude", status: "NAO_CONFIGURADO", paidCallsEnabled: false },
  { id: "gemini", name: "Google Gemini", status: "NAO_CONFIGURADO", paidCallsEnabled: false },
  { id: "local", name: "Agentes locais", status: "NAO_CONFIGURADO", paidCallsEnabled: false },
  { id: "deterministic", name: "Serviços determinísticos", status: "DISPONIVEL", paidCallsEnabled: false },
]

export const MODULE_ADAPTERS = [
  "Certidões Negativas",
  "Fiscal",
  "Departamento Pessoal",
  "Contábil",
  "Processos",
  "Demandas",
  "Agenda",
  "Documentos",
  "Google Drive",
  "CALIMA.app",
].map((name) => ({ name, status: "CONTRATO_PREPARADO", externalConnectionEnabled: false }))

export type CertificateRecord = {
  id?: string
  validade?: string | null
  status?: string | null
  tipo?: string | null
  clienteId?: string | null
}

export type CertificateAnalysis = {
  total: number
  expired: number
  expiringSoon: number
  regular: number
  invalidDates: number
  items: Array<{ id: string; clientId: string | null; type: string | null; classification: string }>
}

export function analyzeCertificateDeadlines(
  certificates: CertificateRecord[],
  now = new Date(),
  warningDays = 30,
): CertificateAnalysis {
  const warningLimit = new Date(now)
  warningLimit.setUTCDate(warningLimit.getUTCDate() + warningDays)
  const result: CertificateAnalysis = { total: certificates.length, expired: 0, expiringSoon: 0, regular: 0, invalidDates: 0, items: [] }

  for (const certificate of certificates) {
    const status = String(certificate.status || "").toUpperCase()
    const validUntil = certificate.validade ? new Date(certificate.validade) : null
    let classification = "REGULAR"
    if (!validUntil || Number.isNaN(validUntil.getTime())) {
      classification = "DATA_INVALIDA"
      result.invalidDates++
    } else if (status === "VENCIDA" || validUntil.getTime() < now.getTime()) {
      classification = "VENCIDA"
      result.expired++
    } else if (validUntil.getTime() <= warningLimit.getTime()) {
      classification = "PROXIMA_DO_VENCIMENTO"
      result.expiringSoon++
    } else {
      result.regular++
    }
    result.items.push({
      id: String(certificate.id || "sem-id"),
      clientId: certificate.clienteId || null,
      type: certificate.tipo || null,
      classification,
    })
  }
  return result
}

export function idempotencyKey(parts: Array<string | number | null | undefined>) {
  return parts.map((part) => String(part ?? "").trim().toLowerCase()).join(":")
}

export function canExecuteAutomation(input: { status?: string; external?: boolean; emergencyStop?: boolean }) {
  if (input.emergencyStop) return { allowed: false, reason: "PAUSA_GERAL_ATIVA" }
  if (String(input.status).toUpperCase() !== "ATIVA") return { allowed: false, reason: "AUTOMACAO_DESATIVADA" }
  if (input.external) return { allowed: false, reason: "INTEGRACAO_EXTERNA_NAO_HOMOLOGADA" }
  return { allowed: true, reason: null }
}

export function isCompanyAuthorized(authorizedCompanyIds: readonly string[], requestedCompanyId: string) {
  return authorizedCompanyIds.includes(requestedCompanyId)
}
