import { NextResponse } from "next/server"
import { FieldValue } from "firebase-admin/firestore"
import { z } from "zod"
import { adminDb } from "@/lib/fiscal/firebase-admin"
import { AutomationAccessError, requireAutomationAdmin } from "@/lib/automations/access"
import {
  AUTOPILOT_SKILL_CATALOG,
  MODULE_ADAPTERS,
  PROVIDER_CATALOG,
  analyzeCertificateDeadlines,
  canExecuteAutomation,
  idempotencyKey,
  requiresHumanApproval,
  sanitizeExecutionError,
} from "@/lib/automations/domain"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const COLLECTIONS = {
  agents: "automationAgents",
  skills: "automationSkills",
  automations: "automations",
  executions: "automationExecutions",
  approvals: "automationApprovals",
  audits: "automationAuditLogs",
} as const

const entitySchema = z.object({
  action: z.enum(["createAgent", "createSkill", "createAutomation"]),
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().min(3).max(1000),
  department: z.string().trim().min(2).max(80),
  companyIds: z.array(z.string().trim().min(1)).max(100).default([]),
  status: z.string().trim().max(40).optional(),
  agentId: z.string().trim().optional(),
  skillId: z.string().trim().optional(),
  trigger: z.string().trim().max(80).optional(),
  riskLevel: z.enum(["CONSULTA", "ANALISE", "GERACAO_RELATORIO", "ATUALIZACAO_ADMINISTRATIVA", "ALTERACAO_DADOS_FISCAIS", "TRANSMISSAO_OBRIGACAO", "EMISSAO_DOCUMENTO_FISCAL", "PAGAMENTO"]).default("CONSULTA"),
  humanApprovalRequired: z.boolean().default(true),
}).superRefine((value, context) => {
  if (value.action === "createAutomation" && !value.agentId) context.addIssue({ code: "custom", path: ["agentId"], message: "Agente obrigatório." })
  if (value.action === "createAutomation" && !value.skillId) context.addIssue({ code: "custom", path: ["skillId"], message: "Skill obrigatória." })
  if (value.action === "createAutomation" && requiresHumanApproval(value.riskLevel) && !value.humanApprovalRequired) context.addIssue({ code: "custom", path: ["humanApprovalRequired"], message: "Aprovação humana obrigatória para este risco." })
})

const decisionSchema = z.object({
  action: z.literal("decideApproval"),
  approvalId: z.string().min(1),
  decision: z.enum(["APROVADA", "REJEITADA"]),
  justification: z.string().trim().min(3).max(1000),
})

const runSchema = z.object({
  action: z.literal("runCertificateDemo"),
  referenceDate: z.string().datetime().optional(),
})

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } })
}

function serialize(snapshot: FirebaseFirestore.QuerySnapshot) {
  return snapshot.docs.map((document) => {
    const data = document.data()
    return {
      id: document.id,
      ...data,
      createdAt: data.createdAt?.toDate?.()?.toISOString?.() || data.createdAt || null,
      updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() || data.updatedAt || null,
      startedAt: data.startedAt?.toDate?.()?.toISOString?.() || data.startedAt || null,
      finishedAt: data.finishedAt?.toDate?.()?.toISOString?.() || data.finishedAt || null,
    }
  })
}

async function limited(collectionName: string, limit = 100) {
  return serialize(await adminDb.collection(collectionName).orderBy("createdAt", "desc").limit(limit).get())
}

async function audit(actor: any, action: string, target: { collection: string; id: string }, details: unknown) {
  await adminDb.collection(COLLECTIONS.audits).add({
    action,
    target,
    details,
    actor,
    createdAt: FieldValue.serverTimestamp(),
  })
}

export async function GET(request: Request) {
  try {
    await requireAutomationAdmin(request)
    const [agents, customSkills, automations, executions, approvals] = await Promise.all([
      limited(COLLECTIONS.agents),
      limited(COLLECTIONS.skills),
      limited(COLLECTIONS.automations),
      limited(COLLECTIONS.executions, 200),
      limited(COLLECTIONS.approvals, 200),
    ])
    const skills = [...AUTOPILOT_SKILL_CATALOG, ...customSkills]
    const overview = {
      agents: agents.length,
      skills: skills.length,
      activeAutomations: automations.filter((item: any) => item.status === "ATIVA").length,
      disabledAutomations: automations.filter((item: any) => item.status !== "ATIVA").length,
      executions: executions.length,
      succeeded: executions.filter((item: any) => item.status === "CONCLUIDO").length,
      failed: executions.filter((item: any) => item.status === "FALHOU").length,
      awaitingApproval: approvals.filter((item: any) => item.status === "PENDENTE").length,
      upcomingExecutions: automations.filter((item: any) => item.status === "ATIVA" && item.trigger !== "MANUAL").length,
      recentHistory: executions.slice(0, 10).length,
      operationalAlerts: [
        ...(process.env.AUTOMATIONS_EMERGENCY_STOP === "true" ? ["Pausa geral de emergência ativa."] : []),
        ...(executions.some((item: any) => item.status === "FALHOU" || item.status === "BLOQUEADO") ? ["Existem execuções com falha ou bloqueio para análise."] : []),
      ],
    }
    return json({ ok: true, overview, agents, skills, automations, executions, approvals, providers: PROVIDER_CATALOG, adapters: MODULE_ADAPTERS })
  } catch (error) {
    const status = error instanceof AutomationAccessError ? error.status : 500
    return json({ ok: false, error: error instanceof Error ? error.message : "Consulta indisponível." }, status)
  }
}

export async function POST(request: Request) {
  try {
    const { actor } = await requireAutomationAdmin(request)
    const raw = await request.json()

    if (raw.action === "decideApproval") {
      const input = decisionSchema.parse(raw)
      const reference = adminDb.collection(COLLECTIONS.approvals).doc(input.approvalId)
      await adminDb.runTransaction(async (transaction) => {
        const approval = await transaction.get(reference)
        if (!approval.exists) throw new AutomationAccessError("Aprovação não encontrada.", 404)
        if (approval.data()?.status !== "PENDENTE") throw new AutomationAccessError("Aprovação já decidida.", 409)
        transaction.update(reference, {
          status: input.decision,
          justification: input.justification,
          decidedBy: actor,
          decidedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        })
      })
      await audit(actor, "APPROVAL_DECIDED", { collection: COLLECTIONS.approvals, id: input.approvalId }, { decision: input.decision })
      return json({ ok: true })
    }

    if (raw.action === "runCertificateDemo") {
      const input = runSchema.parse(raw)
      const emulatorMode = process.env.FIREBASE_USE_EMULATORS === "true" && String(process.env.FIREBASE_PROJECT_ID || "").startsWith("demo-")
      const executionPolicy = canExecuteAutomation({ status: emulatorMode ? "ATIVA" : "DESATIVADA", external: false, emergencyStop: process.env.AUTOMATIONS_EMERGENCY_STOP === "true" })
      if (!executionPolicy.allowed) throw new AutomationAccessError(`Execução bloqueada: ${executionPolicy.reason}.`, 409)

      const now = input.referenceDate ? new Date(input.referenceDate) : new Date()
      const key = idempotencyKey(["certificate-deadlines", actor.operationalUserId, now.toISOString().slice(0, 10)]).replaceAll("/", "-")
      const execution = adminDb.collection(COLLECTIONS.executions).doc(key)
      const reserved = await adminDb.runTransaction(async (transaction) => {
        const existing = await transaction.get(execution)
        if (existing.exists) return false
        transaction.create(execution, {
          automationId: "demo-certificate-deadlines",
          agentId: "deterministic-internal-agent",
          skillId: "internal-certificate-deadlines-v1",
          skillVersion: "1.0.0",
          requestedBy: actor,
          idempotencyKey: key,
          status: "EM_EXECUCAO",
          attempts: 1,
          startedAt: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
        })
        return true
      })
      if (!reserved) throw new AutomationAccessError("Execução idempotente já registrada para esta data.", 409)

      try {
        const certificates = await adminDb.collection("certidoes").limit(5000).get()
        const report = analyzeCertificateDeadlines(certificates.docs.map((item) => ({ id: item.id, ...item.data() })), now)
        await execution.update({ status: "CONCLUIDO", result: report, finishedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
        await audit(actor, "DEMO_EXECUTION_COMPLETED", { collection: COLLECTIONS.executions, id: key }, { totals: { total: report.total, expired: report.expired, expiringSoon: report.expiringSoon } })
        return json({ ok: true, executionId: key, report })
      } catch (error) {
        await execution.update({ status: "FALHOU", error: sanitizeExecutionError(error), finishedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
        throw error
      }
    }

    const input = entitySchema.parse(raw)
    const mapping = {
      createAgent: COLLECTIONS.agents,
      createSkill: COLLECTIONS.skills,
      createAutomation: COLLECTIONS.automations,
    } as const
    const collectionName = mapping[input.action]
    const reference = adminDb.collection(collectionName).doc()
    const status = input.action === "createAutomation" ? "DESATIVADA" : input.status || "INATIVO"
    const payload = {
      name: input.name,
      description: input.description,
      department: input.department,
      companyIds: input.companyIds,
      status,
      agentId: input.agentId || null,
      skillId: input.skillId || null,
      trigger: input.trigger || (input.action === "createAutomation" ? "MANUAL" : null),
      humanApprovalRequired: input.humanApprovalRequired,
      riskLevel: input.riskLevel,
      executionMechanism: input.action === "createAgent" ? "NÃO DEFINIDO" : input.action === "createSkill" ? "NÃO DEFINIDO" : "DETERMINÍSTICO_PREPARADO",
      externalExecutionEnabled: false,
      createdBy: actor,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    }
    await reference.create(payload)
    await audit(actor, input.action.toUpperCase(), { collection: collectionName, id: reference.id }, { status })
    return json({ ok: true, id: reference.id, status }, 201)
  } catch (error) {
    const status = error instanceof AutomationAccessError ? error.status : error instanceof z.ZodError ? 400 : 500
    return json({ ok: false, error: error instanceof z.ZodError ? "Dados administrativos inválidos." : error instanceof Error ? error.message : "Operação indisponível." }, status)
  }
}
