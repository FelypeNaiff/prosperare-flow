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
import { SKILL_IMPORT_LIMITS, analyzeSkillFiles, contentHash, containsCredentialMarker, fixtureSkillFiles, inspectZip } from "@/lib/automations/skill-import"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const COLLECTIONS = {
  agents: "automationAgents",
  skills: "automationSkills",
  automations: "automations",
  executions: "automationExecutions",
  approvals: "automationApprovals",
  audits: "automationAuditLogs",
  imports: "automationSkillImports",
  versions: "automationSkillVersions",
  devices: "agentWindowsDevices",
  deviceExecutions: "agentWindowsExecutions",
} as const

const SKILL_MECHANISMS = ["FLOW_DETERMINISTICO", "OPENAI", "ANTHROPIC_CLAUDE", "GOOGLE_GEMINI", "AGENTE_LOCAL_WINDOWS", "API_EXTERNA_OFICIAL", "OPERADOR_ASSISTIDO"] as const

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

const confirmImportSchema = z.object({
  action: z.literal("confirmSkillImport"),
  importId: z.string().min(1),
  categoryId: z.string().min(1),
  department: z.string().trim().min(2).max(80),
  mechanism: z.enum(SKILL_MECHANISMS),
  companyIds: z.array(z.string().trim().min(1)).max(100).default([]),
  humanApprovalRequired: z.boolean().default(true),
})

const restoreSchema = z.object({ action: z.literal("restoreSkillVersion"), skillId: z.string().min(1), versionId: z.string().min(1) })
const updateDraftSchema = z.object({ action: z.literal("updateSkillDraft"), skillId: z.string().min(1), description: z.string().trim().max(1000), instructions: z.string().max(120000), department: z.string().trim().min(2).max(80), mechanism: z.enum(SKILL_MECHANISMS), companyIds: z.array(z.string().trim().min(1)).max(100).default([]), humanApprovalRequired: z.boolean().default(true) })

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
    const [agents, customSkills, automations, executions, approvals, imports, versions, devices, deviceExecutions] = await Promise.all([
      limited(COLLECTIONS.agents),
      limited(COLLECTIONS.skills),
      limited(COLLECTIONS.automations),
      limited(COLLECTIONS.executions, 200),
      limited(COLLECTIONS.approvals, 200),
      limited(COLLECTIONS.imports, 100),
      limited(COLLECTIONS.versions, 200),
      limited(COLLECTIONS.devices, 200),
      limited(COLLECTIONS.deviceExecutions, 100),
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
    return json({ ok: true, overview, agents, skills, automations, executions, approvals, imports, versions, devices, deviceExecutions, skillMechanisms: SKILL_MECHANISMS, providers: PROVIDER_CATALOG, adapters: MODULE_ADAPTERS })
  } catch (error) {
    const status = error instanceof AutomationAccessError ? error.status : 500
    return json({ ok: false, error: error instanceof Error ? error.message : "Consulta indisponível." }, status)
  }
}

export async function POST(request: Request) {
  try {
    const { actor } = await requireAutomationAdmin(request)
    const contentType = request.headers.get("content-type") || ""
    const formData = contentType.includes("multipart/form-data") ? await request.formData() : null
    const raw: any = formData ? {
      action: String(formData.get("action") || ""),
      name: String(formData.get("name") || ""),
      description: String(formData.get("description") || ""),
      instructionText: String(formData.get("instructionText") || ""),
      categoryId: String(formData.get("categoryId") || ""),
      file: formData.get("file"),
    } : await request.json()

    if (raw.action === "analyzeSkillImport" || raw.action === "analyzeManualSkill") {
      const file = raw.file instanceof File ? raw.file : null
      let files
      if (file) {
        if (file.size > SKILL_IMPORT_LIMITS.maxPackageBytes) throw new AutomationAccessError("Arquivo acima do limite permitido.", 413)
        const buffer = Buffer.from(await file.arrayBuffer())
        files = file.name.toLowerCase().endsWith(".zip") ? inspectZip(buffer) : (() => {
          if (!/\.(md|markdown|json)$/i.test(file.name)) throw new AutomationAccessError("Formato não suportado. Use SKILL.md, Markdown, JSON ou ZIP.", 400)
          if (containsCredentialMarker(buffer.toString("utf8"))) throw new AutomationAccessError("Arquivo contém marcador de credencial e foi bloqueado.", 400)
          return fixtureSkillFiles(buffer.toString("utf8"), file.name)
        })()
      } else {
        const text = String(raw.instructionText || "")
        if (text.length > 120000) throw new AutomationAccessError("Instruções acima do limite permitido.", 413)
        files = fixtureSkillFiles(text, String(raw.name || "Skill manual"))
      }
      const analysis = analyzeSkillFiles(files, raw.name || undefined, raw.description || undefined)
      const packageHash = contentHash(files.map((item) => `${item.path}:${item.sha256}`).join("|"))
      const duplicate = await adminDb.collection(COLLECTIONS.imports).where("packageHash", "==", packageHash).limit(1).get()
      if (!duplicate.empty) throw new AutomationAccessError("Este conteúdo já foi importado; selecione a versão existente.", 409)
      const reference = adminDb.collection(COLLECTIONS.imports).doc()
      await reference.create({ packageHash, sourceName: file?.name || "entrada-manual", sourceType: file ? (file.name.toLowerCase().endsWith(".zip") ? "ZIP" : "ARQUIVO") : "MANUAL", analysis, categoryId: raw.categoryId || null, status: "AGUARDANDO_ANALISE", importedBy: actor, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
      await audit(actor, "SKILL_IMPORT_ANALYZED", { collection: COLLECTIONS.imports, id: reference.id }, { packageHash, fileCount: files.length })
      return json({ ok: true, importId: reference.id, analysis, status: "AGUARDANDO_ANALISE" }, 201)
    }

    if (raw.action === "confirmSkillImport") {
      const input = confirmImportSchema.parse(raw)
      if (input.categoryId !== "CUSTOM" && !AUTOPILOT_SKILL_CATALOG.some((skill) => skill.id === input.categoryId)) throw new AutomationAccessError("Categoria de skill inválida.", 400)
      const importReference = adminDb.collection(COLLECTIONS.imports).doc(input.importId)
      const imported = await importReference.get()
      if (!imported.exists) throw new AutomationAccessError("Importação não encontrada.", 404)
      if (imported.data()?.status !== "AGUARDANDO_ANALISE") throw new AutomationAccessError("Importação já confirmada ou bloqueada.", 409)
      const existing = await adminDb.collection(COLLECTIONS.skills).where("categoryId", "==", input.categoryId).limit(1).get()
      const skillReference = existing.empty ? adminDb.collection(COLLECTIONS.skills).doc() : existing.docs[0].ref
      const versionReference = adminDb.collection(COLLECTIONS.versions).doc()
      const skill = imported.data()?.analysis || {}
      const version = { skillId: skillReference.id, categoryId: input.categoryId, version: String(skill.version || "0.1.0"), sourceImportId: input.importId, packageHash: imported.data()?.packageHash, analysis: skill, department: input.department, mechanism: input.mechanism, companyIds: [...new Set(input.companyIds)], humanApprovalRequired: input.humanApprovalRequired, status: "IMPORTADA", active: false, createdBy: actor, createdAt: FieldValue.serverTimestamp() }
      await adminDb.runTransaction(async (transaction) => {
        transaction.set(skillReference, { name: skill.name || (input.categoryId === "CUSTOM" ? "Skill importada" : AUTOPILOT_SKILL_CATALOG.find((item) => item.id === input.categoryId)?.name), description: skill.description || "", categoryId: input.categoryId, department: input.department, status: "IMPORTADA", activeVersionId: null, draftVersionId: versionReference.id, externalExecutionEnabled: false, createdBy: actor, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
        transaction.create(versionReference, version)
        transaction.update(importReference, { status: "IMPORTADA", skillId: skillReference.id, versionId: versionReference.id, confirmedBy: actor, confirmedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
      })
      await audit(actor, "SKILL_IMPORT_CONFIRMED", { collection: COLLECTIONS.skills, id: skillReference.id }, { versionId: versionReference.id, categoryId: input.categoryId })
      return json({ ok: true, skillId: skillReference.id, versionId: versionReference.id, status: "IMPORTADA" })
    }

    if (raw.action === "restoreSkillVersion") {
      const input = restoreSchema.parse(raw)
      const version = await adminDb.collection(COLLECTIONS.versions).doc(input.versionId).get()
      if (!version.exists || version.data()?.skillId !== input.skillId) throw new AutomationAccessError("Versão não encontrada para esta skill.", 404)
      await adminDb.collection(COLLECTIONS.skills).doc(input.skillId).update({ draftVersionId: input.versionId, status: "EM_CONFIGURACAO", updatedAt: FieldValue.serverTimestamp() })
      await audit(actor, "SKILL_VERSION_RESTORED", { collection: COLLECTIONS.versions, id: input.versionId }, { skillId: input.skillId })
      return json({ ok: true, status: "EM_CONFIGURACAO" })
    }

    if (raw.action === "updateSkillDraft") {
      const input = updateDraftSchema.parse(raw)
      if (containsCredentialMarker(input.instructions)) throw new AutomationAccessError("Instruções contêm marcador de credencial e foram bloqueadas.", 400)
      const skillReference = adminDb.collection(COLLECTIONS.skills).doc(input.skillId)
      const skill = await skillReference.get()
      if (!skill.exists) throw new AutomationAccessError("Skill não encontrada.", 404)
      const versionReference = adminDb.collection(COLLECTIONS.versions).doc()
      await versionReference.create({ skillId: input.skillId, version: `draft-${Date.now()}`, analysis: { ...skill.data(), description: input.description, instructions: input.instructions }, department: input.department, mechanism: input.mechanism, companyIds: [...new Set(input.companyIds)], humanApprovalRequired: input.humanApprovalRequired, status: "EM_CONFIGURACAO", active: false, createdBy: actor, createdAt: FieldValue.serverTimestamp() })
      await skillReference.update({ description: input.description, department: input.department, draftVersionId: versionReference.id, status: "EM_CONFIGURACAO", updatedAt: FieldValue.serverTimestamp() })
      await audit(actor, "SKILL_DRAFT_UPDATED", { collection: COLLECTIONS.skills, id: input.skillId }, { versionId: versionReference.id })
      return json({ ok: true, versionId: versionReference.id, status: "EM_CONFIGURACAO" })
    }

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
