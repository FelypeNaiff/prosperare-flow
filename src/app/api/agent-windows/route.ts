import { NextResponse } from "next/server"
import { createHash } from "node:crypto"
import { FieldValue } from "firebase-admin/firestore"
import { z } from "zod"
import { adminDb } from "@/lib/fiscal/firebase-admin"
import { AutomationAccessError, requireAutomationAdmin } from "@/lib/automations/access"
import { AGENT_OPERATIONS, AGENT_VERSION, PAIRING_CODE_TTL_MS, createDeviceToken, hashDeviceToken, isAgentOperation, isPairingCodeExpired, normalizeDeviceId } from "@/lib/agent-windows/protocol"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const DEVICES = "agentWindowsDevices"
const PAIRINGS = "agentWindowsPairings"
const TASKS = "agentWindowsTasks"
const EXECUTIONS = "agentWindowsExecutions"

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } })
}

function serialize(data: Record<string, any> | undefined) {
  if (!data) return data
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value?.toDate?.()?.toISOString?.() || value]))
}

const profileSchema = z.object({
  deviceName: z.string().trim().min(1).max(120),
  deviceId: z.string().trim().min(4).max(120),
  agentVersion: z.string().trim().min(1).max(40),
  operatingSystem: z.string().trim().min(1).max(120),
  capabilities: z.object({ browser: z.boolean() }).passthrough(),
})

const pairSchema = z.object({ action: z.literal("pair"), code: z.string().trim().regex(/^[A-Fa-f0-9]{10}$/), profile: profileSchema })
const deviceActionSchema = z.object({
  action: z.enum(["heartbeat", "poll", "progress", "result", "fail", "cancel", "disconnect"]),
  taskId: z.string().trim().min(1).max(180).optional(),
  progress: z.number().min(0).max(100).optional(),
  result: z.record(z.unknown()).optional(),
  error: z.string().trim().max(500).optional(),
})
const adminActionSchema = z.object({
  action: z.enum(["createPairing", "authorizeDevice", "pauseDevice", "blockDevice", "revokeDevice", "rotateDeviceToken", "queueDiagnostic"]),
  deviceId: z.string().trim().min(1).max(120).optional(),
})

async function requireDevice(request: Request, allowPaused = false) {
  const token = request.headers.get("x-prosperare-agent-token") || ""
  if (!token.startsWith("pfw_")) throw new AutomationAccessError("Credencial do agente obrigatória.", 401)
  const snapshot = await adminDb.collection(DEVICES).where("tokenHash", "==", hashDeviceToken(token)).limit(1).get()
  if (snapshot.empty) throw new AutomationAccessError("Agente não reconhecido.", 401)
  const reference = snapshot.docs[0]
  const device = reference.data()
  const allowed = device.status === "AUTHORIZED" || (allowPaused && device.status === "PAUSED")
  if (!allowed) throw new AutomationAccessError(`Dispositivo não autorizado: ${device.status || "indisponível"}.`, 403)
  return { reference: reference.ref, device: { id: reference.id, ...device } as Record<string, any> }
}

async function executeDeviceAction(request: Request, input: z.infer<typeof deviceActionSchema>) {
  const allowPaused = input.action === "heartbeat" || input.action === "disconnect"
  const { reference, device } = await requireDevice(request, allowPaused)
  const now = FieldValue.serverTimestamp()

  if (input.action === "heartbeat") {
    await reference.update({ lastSeenAt: now, connectionStatus: "ONLINE", agentVersion: device.agentVersion || AGENT_VERSION })
    return json({ ok: true, status: device.status, serverTime: new Date().toISOString() })
  }

  if (input.action === "disconnect") {
    await reference.update({ lastSeenAt: now, connectionStatus: "OFFLINE" })
    return json({ ok: true })
  }

  if (input.action === "poll") {
    const tasks = await adminDb.collection(TASKS).where("deviceId", "==", reference.id).where("status", "==", "PENDENTE").limit(10).get()
    const task = tasks.docs.find((item) => {
      const expiresAt = item.data().expiresAt?.toDate?.() || item.data().expiresAt
      return !expiresAt || new Date(expiresAt).getTime() > Date.now()
    })
    if (!task) return json({ ok: true, task: null })
    await task.ref.update({ status: "EM_EXECUCAO", receivedAt: now, startedAt: now })
    return json({ ok: true, task: { id: task.id, ...serialize(task.data()), status: "EM_EXECUCAO" } })
  }

  if (!input.taskId) throw new AutomationAccessError("Tarefa obrigatória.", 400)
  const taskRef = adminDb.collection(TASKS).doc(input.taskId)
  const taskSnapshot = await taskRef.get()
  if (!taskSnapshot.exists || taskSnapshot.data()?.deviceId !== reference.id) throw new AutomationAccessError("Tarefa não pertence ao dispositivo.", 404)
  const task = taskSnapshot.data()!
  if (!isAgentOperation(task.operation)) throw new AutomationAccessError("Operação fora do catálogo permitido.", 403)
  if (["CONCLUIDO", "FALHOU", "CANCELADO", "BLOQUEADO"].includes(task.status)) return json({ ok: true, idempotent: true, status: task.status })

  if (input.action === "progress") {
    await taskRef.update({ status: "EM_EXECUCAO", progress: input.progress ?? 0, updatedAt: now })
    return json({ ok: true })
  }
  if (input.action === "cancel") {
    await taskRef.update({ status: "CANCELADO", cancelledAt: now, updatedAt: now })
    return json({ ok: true })
  }

  const finalStatus = input.action === "result" ? "CONCLUIDO" : "FALHOU"
  await taskRef.update({ status: finalStatus, result: input.result || null, error: input.error || null, finishedAt: now, updatedAt: now })
  await adminDb.collection(EXECUTIONS).doc(taskRef.id).set({ taskId: taskRef.id, deviceId: reference.id, operation: task.operation, status: finalStatus, result: input.result || null, error: input.error || null, finishedAt: now }, { merge: true })
  return json({ ok: true, status: finalStatus })
}

async function executeAdminAction(request: Request, input: z.infer<typeof adminActionSchema>) {
  const { actor } = await requireAutomationAdmin(request)

  if (input.action === "createPairing") {
    const code = (await import("@/lib/agent-windows/protocol")).createPairingCode()
    const expiresAt = new Date(Date.now() + PAIRING_CODE_TTL_MS)
    await adminDb.collection(PAIRINGS).doc(createHash("sha256").update(code).digest("hex")).set({ codeHash: createHash("sha256").update(code).digest("hex"), status: "AVAILABLE", createdBy: actor, createdAt: FieldValue.serverTimestamp(), expiresAt })
    return json({ ok: true, code, expiresAt: expiresAt.toISOString(), oneTime: true })
  }

  if (!input.deviceId) throw new AutomationAccessError("Dispositivo obrigatório.", 400)
  const deviceRef = adminDb.collection(DEVICES).doc(input.deviceId)
  const deviceSnapshot = await deviceRef.get()
  if (!deviceSnapshot.exists) throw new AutomationAccessError("Dispositivo não encontrado.", 404)

  if (input.action === "queueDiagnostic") {
    if (deviceSnapshot.data()?.status !== "AUTHORIZED") throw new AutomationAccessError("Autorize o dispositivo antes de criar tarefas.", 409)
    const idempotencyKey = `diagnostic:${input.deviceId}:${new Date().toISOString().slice(0, 10)}`
    const existing = await adminDb.collection(TASKS).where("idempotencyKey", "==", idempotencyKey).limit(1).get()
    if (!existing.empty) return json({ ok: true, taskId: existing.docs[0].id, idempotent: true })
    const taskRef = adminDb.collection(TASKS).doc()
    await taskRef.set({ deviceId: input.deviceId, operation: AGENT_OPERATIONS[0], status: "PENDENTE", idempotencyKey, input: {}, expiresAt: new Date(Date.now() + 30 * 60 * 1000), createdBy: actor, createdAt: FieldValue.serverTimestamp() })
    return json({ ok: true, taskId: taskRef.id, idempotent: false }, 201)
  }

  const statusMap = { authorizeDevice: "AUTHORIZED", pauseDevice: "PAUSED", blockDevice: "BLOCKED", revokeDevice: "REVOKED" } as const
  if (input.action !== "rotateDeviceToken") {
    await deviceRef.update({ status: statusMap[input.action as keyof typeof statusMap], updatedAt: FieldValue.serverTimestamp(), updatedBy: actor })
    return json({ ok: true, status: statusMap[input.action as keyof typeof statusMap] })
  }
  const token = createDeviceToken()
  await deviceRef.update({ tokenHash: hashDeviceToken(token), credentialRotatedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), updatedBy: actor })
  return json({ ok: true, deviceToken: token, warning: "Guarde este token no armazenamento seguro do Windows; ele não será exibido novamente." })
}

export async function GET(request: Request) {
  try {
    await requireAutomationAdmin(request)
    const [devices, executions] = await Promise.all([
      adminDb.collection(DEVICES).orderBy("createdAt", "desc").limit(200).get(),
      adminDb.collection(EXECUTIONS).orderBy("finishedAt", "desc").limit(100).get(),
    ])
    return json({ ok: true, devices: devices.docs.map((item) => ({ id: item.id, ...serialize(item.data()) })), executions: executions.docs.map((item) => ({ id: item.id, ...serialize(item.data()) })) })
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "Consulta indisponível." }, error instanceof AutomationAccessError ? error.status : 500)
  }
}

export async function POST(request: Request) {
  try {
    const raw = await request.json()
    if (raw?.action === "pair") {
      const input = pairSchema.parse(raw)
      const codeHash = createHash("sha256").update(input.code.toUpperCase()).digest("hex")
      const pairing = await adminDb.collection(PAIRINGS).doc(codeHash).get()
      if (!pairing.exists || pairing.data()?.status !== "AVAILABLE" || isPairingCodeExpired(pairing.data()?.expiresAt?.toDate?.() || pairing.data()?.expiresAt)) throw new AutomationAccessError("Código inválido, expirado ou já utilizado.", 410)
      const profile = { ...input.profile, deviceId: normalizeDeviceId(input.profile.deviceId) }
      if (!profile.deviceId) throw new AutomationAccessError("Identificação de dispositivo inválida.", 400)
      const token = createDeviceToken()
      const deviceRef = adminDb.collection(DEVICES).doc(profile.deviceId)
      await adminDb.runTransaction(async (transaction) => {
        const current = await transaction.get(deviceRef)
        if (current.exists && current.data()?.status !== "REVOKED") throw new AutomationAccessError("Dispositivo já cadastrado; solicite rotação ou revogação administrativa.", 409)
        transaction.set(deviceRef, { ...profile, tokenHash: hashDeviceToken(token), status: "PENDING_APPROVAL", connectionStatus: "OFFLINE", createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true })
        transaction.update(pairing.ref, { status: "USED", usedAt: FieldValue.serverTimestamp(), deviceId: profile.deviceId })
      })
      return json({ ok: true, deviceId: profile.deviceId, deviceToken: token, status: "PENDING_APPROVAL", warning: "Token exibido uma única vez; aguarde aprovação administrativa." }, 201)
    }
    const input = deviceActionSchema.parse(raw)
    return await executeDeviceAction(request, input)
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "Operação indisponível." }, error instanceof AutomationAccessError ? error.status : error instanceof z.ZodError ? 400 : 500)
  }
}

export async function PATCH(request: Request) {
  try {
    const input = adminActionSchema.parse(await request.json())
    return await executeAdminAction(request, input)
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "Operação indisponível." }, error instanceof AutomationAccessError ? error.status : error instanceof z.ZodError ? 400 : 500)
  }
}
