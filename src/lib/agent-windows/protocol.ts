import { createHash, randomBytes } from "node:crypto"

export const AGENT_PROTOCOL_VERSION = "1.0"
export const AGENT_VERSION = "0.1.0"
export const PAIRING_CODE_TTL_MS = 10 * 60 * 1000
export const HEARTBEAT_INTERVAL_MS = 60 * 1000

export const AGENT_DEVICE_STATUSES = ["PENDING_APPROVAL", "AUTHORIZED", "PAUSED", "BLOCKED", "REVOKED"] as const
export type AgentDeviceStatus = (typeof AGENT_DEVICE_STATUSES)[number]

export const AGENT_TASK_STATUSES = ["PENDENTE", "EM_EXECUCAO", "CONCLUIDO", "FALHOU", "CANCELADO", "BLOQUEADO"] as const
export type AgentTaskStatus = (typeof AGENT_TASK_STATUSES)[number]

export const AGENT_OPERATIONS = ["DIAGNOSTIC_DEVICE"] as const
export type AgentOperation = (typeof AGENT_OPERATIONS)[number]

export type DeviceCapabilities = {
  browser: boolean
  certificates: false
  ecac: false
  fgtsDigital: false
  calima: false
  sped: false
  googleDrive: false
}

export type AgentDeviceProfile = {
  deviceName: string
  deviceId: string
  agentVersion: string
  operatingSystem: string
  capabilities: DeviceCapabilities
}

export type AgentTask = {
  id: string
  deviceId: string
  operation: AgentOperation
  status: AgentTaskStatus
  idempotencyKey: string
  expiresAt: string
  input: Record<string, never>
}

export function normalizeDeviceId(value: unknown) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 120)
}

export function createPairingCode() {
  return randomBytes(5).toString("hex").toUpperCase()
}

export function createDeviceToken() {
  return `pfw_${randomBytes(32).toString("base64url")}`
}

export function hashDeviceToken(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex")
}

export function isPairingCodeExpired(expiresAt: string | Date, now = new Date()) {
  const expires = expiresAt instanceof Date ? expiresAt : new Date(expiresAt)
  return Number.isNaN(expires.getTime()) || expires.getTime() <= now.getTime()
}

export function isAgentOperation(value: unknown): value is AgentOperation {
  return typeof value === "string" && (AGENT_OPERATIONS as readonly string[]).includes(value)
}

export function diagnosticResult(input: { flowReachable: boolean; agentVersion: string; browserAvailable: boolean; canReceiveTasks: boolean; checkedAt?: string }) {
  return {
    operation: "DIAGNOSTIC_DEVICE" as const,
    flowReachable: input.flowReachable,
    agentVersion: input.agentVersion,
    browserAvailable: input.browserAvailable,
    canReceiveTasks: input.canReceiveTasks,
    checkedAt: input.checkedAt || new Date().toISOString(),
    externalPortalsAccessed: false,
    certificatesAccessed: false,
    personalFilesCollected: false,
  }
}
