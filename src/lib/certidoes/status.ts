export const CND_TYPES = ["Federal", "FGTS", "Trabalhista", "Estadual", "Municipal"] as const

export type CertificateType = (typeof CND_TYPES)[number]

export type CertificateRecord = {
  id?: string
  clienteId?: string
  tipo?: string
  validade?: string | Date | { toDate?: () => Date }
  status?: string
  [key: string]: unknown
}

export type CertificateSituation = {
  type: CertificateType
  applicable: boolean
  certificate: CertificateRecord | null
  status: "REGULAR" | "PENDENTE" | "VENCENDO" | "IRREGULAR" | "NAO_APLICAVEL"
  validityDate: string | null
  missing: boolean
  expiringSoon: boolean
  irregular: boolean
}

export type CompanyCertificateStatus = {
  applicableTypes: CertificateType[]
  situations: Record<CertificateType, CertificateSituation>
  certsByType: Record<CertificateType, CertificateRecord | null>
  statusGeral: "REGULAR" | "PENDENTE" | "ALERTA" | "IRREGULAR" | "SEM_DADOS"
  isRegular: boolean
  isPending: boolean
  isExpiringSoon: boolean
  isIrregular: boolean
  missingCount: number
  expiringSoonCount: number
  irregularCount: number
}

export const CERTIFICATE_OPERATION_TIME_ZONE = "America/Belem"

const explicitApplicabilityKeys = [
  "certidoesAplicaveis",
  "certidoesObrigatorias",
  "tiposCertidoesObrigatorias",
  "requiredCertificateTypes",
] as const

const typeApplicabilityKeys: Record<CertificateType, string[]> = {
  Federal: ["certidaoFederalAplicavel", "federalCertificateApplicable"],
  FGTS: ["certidaoFgtsAplicavel", "fgtsAplicavel", "fgtsCertificateApplicable"],
  Trabalhista: ["certidaoTrabalhistaAplicavel", "trabalhistaAplicavel", "laborCertificateApplicable"],
  Estadual: ["certidaoEstadualAplicavel", "estadualAplicavel", "stateCertificateApplicable"],
  Municipal: ["certidaoMunicipalAplicavel", "municipalAplicavel", "municipalCertificateApplicable"],
}

function hasOwnValue(client: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    if (typeof client[key] === "boolean") return client[key] as boolean
  }
  return undefined
}

export function resolveApplicableCertificateTypes(client: Record<string, unknown>, records: CertificateRecord[] = []) {
  const explicit = explicitApplicabilityKeys
    .map((key) => client[key])
    .find((value) => Array.isArray(value)) as unknown[] | undefined

  if (explicit) {
    return CND_TYPES.filter((type) => explicit.some((value) => String(value).toLowerCase() === type.toLowerCase()))
  }

  return CND_TYPES.filter((type) => {
    const configured = hasOwnValue(client, typeApplicabilityKeys[type])
    if (configured !== undefined) return configured
    if (records.some((record) => record.tipo === type)) return true
    // Federal is the baseline certificate of this module. All other types
    // require an explicit applicability flag or an existing record.
    return type === "Federal"
  })
}

function dateKeyInTimeZone(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value)
  const year = parts.find((part) => part.type === "year")?.value
  const month = parts.find((part) => part.type === "month")?.value
  const day = parts.find((part) => part.type === "day")?.value
  return year && month && day ? `${year}-${month}-${day}` : null
}

function normalizeDateKey(value: CertificateRecord["validade"], timeZone: string) {
  if (!value) return null
  if (typeof value === "string") {
    const match = value.match(/^\d{4}-\d{2}-\d{2}/)
    if (match) return match[0]
  }
  const date = value instanceof Date ? value : typeof value === "object" && typeof value.toDate === "function" ? value.toDate() : new Date(String(value))
  return Number.isNaN(date.getTime()) ? null : dateKeyInTimeZone(date, timeZone)
}

function addDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function resolveCertificateSituation(
  client: Record<string, unknown>,
  records: CertificateRecord[],
  now = new Date(),
  timeZone = CERTIFICATE_OPERATION_TIME_ZONE,
): CompanyCertificateStatus {
  const today = dateKeyInTimeZone(now, timeZone) || now.toISOString().slice(0, 10)
  const warningLimit = addDays(today, 15)
  const applicableTypes = resolveApplicableCertificateTypes(client, records)
  const certsByType = Object.fromEntries(CND_TYPES.map((type) => [type, records.find((record) => record.tipo === type) || null])) as Record<CertificateType, CertificateRecord | null>
  const situations = {} as Record<CertificateType, CertificateSituation>

  for (const type of CND_TYPES) {
    const certificate = certsByType[type]
    const applicable = applicableTypes.includes(type)
    const validityDate = normalizeDateKey(certificate?.validade, timeZone)
    const rawStatus = String(certificate?.status || "").toUpperCase()
    const irregularByStatus = ["VENCIDA", "IRREGULAR", "POSITIVA"].includes(rawStatus)
    const warningByStatus = rawStatus === "POSITIVA_EFEITO_NEGATIVA"
    const expired = Boolean(validityDate && validityDate < today)
    const expiringSoon = Boolean(validityDate && validityDate >= today && validityDate <= warningLimit && !irregularByStatus && !expired)
    const missing = applicable && (!certificate || !validityDate)
    const irregular = applicable && (irregularByStatus || expired)

    situations[type] = {
      type,
      applicable,
      certificate,
      status: !applicable ? "NAO_APLICAVEL" : irregular ? "IRREGULAR" : missing ? "PENDENTE" : expiringSoon || warningByStatus ? "VENCENDO" : "REGULAR",
      validityDate,
      missing,
      expiringSoon,
      irregular,
    }
  }

  const applicableSituations = applicableTypes.map((type) => situations[type])
  const missingCount = applicableSituations.filter((situation) => situation.missing).length
  const expiringSoonCount = applicableSituations.filter((situation) => situation.expiringSoon).length
  const irregularCount = applicableSituations.filter((situation) => situation.irregular).length
  const isPending = missingCount > 0
  const isIrregular = irregularCount > 0
  const isExpiringSoon = expiringSoonCount > 0
  const isRegular = applicableSituations.length > 0 && !isPending && !isIrregular && !isExpiringSoon && !applicableSituations.some((situation) => situation.status === "VENCENDO")

  return {
    applicableTypes,
    situations,
    certsByType,
    statusGeral: isIrregular ? "IRREGULAR" : isPending ? "PENDENTE" : isExpiringSoon || applicableSituations.some((situation) => situation.status === "VENCENDO") ? "ALERTA" : isRegular ? "REGULAR" : "SEM_DADOS",
    isRegular,
    isPending,
    isExpiringSoon,
    isIrregular,
    missingCount,
    expiringSoonCount,
    irregularCount,
  }
}
