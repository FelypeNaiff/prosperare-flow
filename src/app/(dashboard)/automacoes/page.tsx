"use client"

import { useCallback, useEffect, useState } from "react"
import {
  Bot,
  BrainCircuit,
  CalendarClock,
  CheckCircle2,
  CircleOff,
  Clock3,
  Laptop,
  Link2,
  Pause,
  Ban,
  Unplug,
  FileClock,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  XCircle,
} from "lucide-react"
import { useUser } from "@/firebase"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { KpiCard } from "@/components/dashboard/kpi-card"
import { toast } from "@/hooks/use-toast"

type CentralData = {
  overview: Record<string, any>
  agents: any[]
  skills: any[]
  automations: any[]
  executions: any[]
  approvals: any[]
  imports: any[]
  versions: any[]
  skillMechanisms: string[]
  providers: any[]
  adapters: any[]
  devices: any[]
  deviceExecutions: any[]
}

const EMPTY_DATA: CentralData = {
  overview: {}, agents: [], skills: [], automations: [], executions: [], approvals: [], imports: [], versions: [], skillMechanisms: [], providers: [], adapters: [], devices: [], deviceExecutions: [],
}

const statusClass: Record<string, string> = {
  ATIVA: "bg-emerald-50 text-emerald-700 border-emerald-200",
  ATIVO: "bg-emerald-50 text-emerald-700 border-emerald-200",
  CONCLUIDO: "bg-emerald-50 text-emerald-700 border-emerald-200",
  DISPONIVEL: "bg-emerald-50 text-emerald-700 border-emerald-200",
  PENDENTE: "bg-amber-50 text-amber-700 border-amber-200",
  AGUARDANDO_APROVACAO: "bg-amber-50 text-amber-700 border-amber-200",
  FALHOU: "bg-red-50 text-red-700 border-red-200",
  BLOQUEADO: "bg-red-50 text-red-700 border-red-200",
}

function StatusBadge({ value }: { value?: string }) {
  const status = String(value || "NÃO INFORMADO").toUpperCase()
  return <Badge variant="outline" className={statusClass[status] || "bg-slate-50 text-slate-600 border-slate-200"}>{status.replaceAll("_", " ")}</Badge>
}

export default function AutomacoesPage() {
  const { user, selectedUser } = useUser()
  const [data, setData] = useState<CentralData>(EMPTY_DATA)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [modal, setModal] = useState<"createAgent" | "createSkill" | "createAutomation" | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [importFile, setImportFile] = useState<File | null>(null)
  const [importName, setImportName] = useState("")
  const [importDescription, setImportDescription] = useState("")
  const [importText, setImportText] = useState("")
  const [importCategory, setImportCategory] = useState("autopilot-04")
  const [importAnalysis, setImportAnalysis] = useState<any | null>(null)
  const [importId, setImportId] = useState<string | null>(null)
  const [pairingCode, setPairingCode] = useState<{ code: string; expiresAt: string } | null>(null)
  const [form, setForm] = useState({ name: "", description: "", department: "CONTÁBIL", agentId: "", skillId: "", trigger: "MANUAL" })
  const isAdmin = ["ADMINISTRADOR", "SÓCIO"].includes(String(selectedUser?.profile || "").toUpperCase())

  const request = useCallback(async (init?: RequestInit) => {
    if (!user) throw new Error("Sessão indisponível.")
    const token = await user.getIdToken()
    const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData
    const response = await fetch("/api/automations", {
      ...init,
      headers: { ...(isFormData ? {} : { "Content-Type": "application/json" }), Authorization: `Bearer ${token}`, ...(init?.headers || {}) },
      cache: "no-store",
    })
    const body = await response.json()
    if (!response.ok || !body.ok) throw new Error(body.error || "Operação indisponível.")
    return body
  }, [user])

  const agentAdminAction = useCallback(async (action: string, deviceId?: string) => {
    if (!user) throw new Error("Sessão indisponível.")
    const token = await user.getIdToken()
    const response = await fetch("/api/agent-windows", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, deviceId }),
      cache: "no-store",
    })
    const body = await response.json()
    if (!response.ok || !body.ok) throw new Error(body.error || "Operação de dispositivo indisponível.")
    return body
  }, [user])

  const load = useCallback(async () => {
    if (!user || !isAdmin) return
    setLoading(true)
    try {
      const response = await request()
      setData(response)
    } catch (error) {
      toast({ title: "Central indisponível", description: error instanceof Error ? error.message : "Falha desconhecida.", variant: "destructive" })
    } finally {
      setLoading(false)
    }
  }, [isAdmin, request, user])

  useEffect(() => { void load() }, [load])

  async function submit() {
    if (!modal) return
    setSaving(true)
    try {
      await request({
        method: "POST",
        body: JSON.stringify({
          action: modal,
          ...form,
          companyIds: [],
          humanApprovalRequired: true,
        }),
      })
      toast({ title: "Cadastro administrativo criado", description: "Permanece inativo até configuração e homologação específicas." })
      setModal(null)
      setForm({ name: "", description: "", department: "CONTÁBIL", agentId: "", skillId: "", trigger: "MANUAL" })
      await load()
    } catch (error) {
      toast({ title: "Cadastro não realizado", description: error instanceof Error ? error.message : "Falha desconhecida.", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  async function runDemo() {
    setSaving(true)
    try {
      await request({ method: "POST", body: JSON.stringify({ action: "runCertificateDemo" }) })
      toast({ title: "Análise concluída", description: "Relatório interno registrado sem alterar certidões." })
      await load()
    } catch (error) {
      toast({ title: "Execução bloqueada", description: error instanceof Error ? error.message : "Falha desconhecida.", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  async function analyzeImport() {
    setSaving(true)
    try {
      let body: BodyInit
      if (importFile) {
        const form = new FormData(); form.set("action", "analyzeSkillImport"); form.set("name", importName); form.set("description", importDescription); form.set("categoryId", importCategory); form.set("file", importFile); body = form
      } else {
        body = JSON.stringify({ action: "analyzeManualSkill", name: importName, description: importDescription, instructionText: importText, categoryId: importCategory })
      }
      const result = await request({ method: "POST", body })
      setImportAnalysis(result.analysis); setImportId(result.importId)
      toast({ title: "Arquivo analisado", description: "Revise os metadados antes de confirmar a importação." })
    } catch (error) { toast({ title: "Importação bloqueada", description: error instanceof Error ? error.message : "Falha desconhecida.", variant: "destructive" }) } finally { setSaving(false) }
  }

  async function confirmImport() {
    if (!importId) return
    setSaving(true)
    try {
      await request({ method: "POST", body: JSON.stringify({ action: "confirmSkillImport", importId, categoryId: importCategory, department: "FISCAL", mechanism: "FLOW_DETERMINISTICO", companyIds: [], humanApprovalRequired: true }) })
      toast({ title: "Skill importada", description: "A skill permanece não operacional até configuração e homologação." }); setImportOpen(false); setImportAnalysis(null); setImportId(null); setImportFile(null); await load()
    } catch (error) { toast({ title: "Confirmação não realizada", description: error instanceof Error ? error.message : "Falha desconhecida.", variant: "destructive" }) } finally { setSaving(false) }
  }

  async function createPairing() {
    try {
      const result = await agentAdminAction("createPairing")
      setPairingCode({ code: result.code, expiresAt: result.expiresAt })
      toast({ title: "Código de pareamento criado", description: "Use uma única vez no agente Windows e aguarde aprovação." })
    } catch (error) {
      toast({ title: "Pareamento não iniciado", description: error instanceof Error ? error.message : "Falha desconhecida.", variant: "destructive" })
    }
  }

  if (!isAdmin) {
    return (
      <Card className="max-w-xl mx-auto mt-16 border-red-100">
        <CardContent className="p-8 text-center space-y-3">
          <ShieldAlert className="h-10 w-10 text-red-500 mx-auto" />
          <h1 className="text-xl font-bold text-slate-800">Acesso administrativo obrigatório</h1>
          <p className="text-sm text-slate-500">A Central de Agentes não carrega dados para perfis não autorizados.</p>
        </CardContent>
      </Card>
    )
  }

  if (loading) return <div className="h-64 flex items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-blue-600 text-xs font-bold uppercase tracking-wider"><BrainCircuit className="h-4 w-4" /> Infraestrutura administrativa</div>
          <h1 className="text-3xl font-bold text-slate-800 mt-1">Agentes e Automações</h1>
          <p className="text-sm text-slate-500 mt-1">Catálogo, aprovações e execuções integrados ao PROSPERARE FLOW.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">Execuções externas desativadas</Badge>
          <Button variant="outline" onClick={() => void load()}><RefreshCw className="h-4 w-4 mr-2" />Atualizar</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Agentes" value={data.overview.agents || 0} icon={Bot} />
        <KpiCard label="Skills" value={data.overview.skills || 0} icon={Wrench} color="info" />
        <KpiCard label="Automações ativas" value={data.overview.activeAutomations || 0} icon={CheckCircle2} color="success" />
        <KpiCard label="Aguardando aprovação" value={data.overview.awaitingApproval || 0} icon={Clock3} color="warning" />
        <KpiCard label="Execuções" value={data.overview.executions || 0} icon={FileClock} color="info" />
        <KpiCard label="Com falha" value={data.overview.failed || 0} icon={XCircle} color="destructive" />
      </div>

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="h-auto flex-wrap justify-start bg-white border border-slate-200 p-1">
          <TabsTrigger value="overview">Visão geral</TabsTrigger>
          <TabsTrigger value="agents">Agentes</TabsTrigger>
          <TabsTrigger value="skills">Skills</TabsTrigger>
          <TabsTrigger value="automations">Automações</TabsTrigger>
          <TabsTrigger value="executions">Execuções</TabsTrigger>
          <TabsTrigger value="approvals">Aprovações</TabsTrigger>
          <TabsTrigger value="devices">Dispositivos Windows</TabsTrigger>
          <TabsTrigger value="integrations">Integrações</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="grid lg:grid-cols-2 gap-4">
          <Card><CardHeader><CardTitle>Controles operacionais</CardTitle><CardDescription>Estado real da infraestrutura nesta fase.</CardDescription></CardHeader><CardContent className="space-y-3">
            <Control icon={CircleOff} title="Pausa segura" description="Automações externas, serviços pagos e operações fiscais permanecem desativados." />
            <Control icon={ShieldCheck} title="Aprovação humana" description="Ações sensíveis exigem decisão vinculada à operação no backend." />
            <Control icon={FileClock} title="Auditoria" description="Cadastros, decisões e execuções registram executor autenticado e data." />
          </CardContent></Card>
          <Card><CardHeader><CardTitle>Automação demonstrativa</CardTitle><CardDescription>Análise determinística de vencimentos já cadastrados.</CardDescription></CardHeader><CardContent className="space-y-4">
            <p className="text-sm text-slate-600">Somente leitura das certidões, sem consulta externa, emissão ou alteração de vencimentos.</p>
            <Button onClick={() => void runDemo()} disabled={saving} variant="outline"><Play className="h-4 w-4 mr-2" />Executar apenas no Emulator</Button>
            <p className="text-xs text-amber-700">Em produção, a execução permanece bloqueada por política.</p>
          </CardContent></Card>
          <Card><CardHeader><CardTitle>Indicadores operacionais</CardTitle><CardDescription>Somente dados retornados pelo backend.</CardDescription></CardHeader><CardContent className="space-y-2 text-sm text-slate-600">
            <p>Próximas execuções: <strong>{data.overview.upcomingExecutions || 0}</strong></p>
            <p>Histórico recente: <strong>{data.overview.recentHistory || 0}</strong></p>
            {data.overview.operationalAlerts?.length ? <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-amber-800">{data.overview.operationalAlerts.map((alert: string) => <p key={alert}>{alert}</p>)}</div> : <p className="text-emerald-700">Nenhum alerta operacional.</p>}
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="agents"><EntitySection title="Agentes" description="Mecanismos de IA, determinísticos ou externos com menor privilégio." items={data.agents} empty="Nenhum agente configurado." onAdd={() => setModal("createAgent")} /></TabsContent>
        <TabsContent value="skills"><SkillsSection skills={data.skills} imports={data.imports} onAdd={() => setModal("createSkill")} onImport={() => setImportOpen(true)} /></TabsContent>
        <TabsContent value="automations"><EntitySection title="Automações" description="Novas automações são sempre criadas desativadas." items={data.automations} empty="Nenhuma automação cadastrada." onAdd={() => setModal("createAutomation")} /></TabsContent>
        <TabsContent value="executions"><HistorySection items={data.executions} /></TabsContent>
        <TabsContent value="approvals"><ApprovalSection items={data.approvals} request={request} onComplete={load} /></TabsContent>
        <TabsContent value="devices"><DeviceSection devices={data.devices} executions={data.deviceExecutions} onPair={createPairing} pairingCode={pairingCode} onAction={async (action, deviceId) => { try { await agentAdminAction(action, deviceId); toast({ title: "Dispositivo atualizado" }); await load() } catch (error) { toast({ title: "Ação não realizada", description: error instanceof Error ? error.message : "Falha desconhecida.", variant: "destructive" }) } }} /></TabsContent>
        <TabsContent value="integrations" className="grid lg:grid-cols-2 gap-4">
          <Card><CardHeader><CardTitle>Provedores</CardTitle><CardDescription>Nenhuma chamada real ou paga está habilitada.</CardDescription></CardHeader><CardContent className="space-y-2">{data.providers.map((item) => <Row key={item.id} title={item.name} status={item.status} />)}</CardContent></Card>
          <Card><CardHeader><CardTitle>Adaptadores</CardTitle><CardDescription>Contratos preparados; conexões externas indisponíveis.</CardDescription></CardHeader><CardContent className="space-y-2">{data.adapters.map((item) => <Row key={item.name} title={item.name} status={item.status} />)}</CardContent></Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!modal} onOpenChange={(open) => !open && setModal(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Novo cadastro administrativo</DialogTitle><DialogDescription>O item será criado inativo e sem credenciais ou execução externa.</DialogDescription></DialogHeader>
          <div className="space-y-4 py-2">
            <div><Label>Nome</Label><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></div>
            <div><Label>Descrição</Label><Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></div>
            <div><Label>Departamento</Label><Select value={form.department} onValueChange={(department) => setForm({ ...form, department })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="CONTÁBIL">Contábil</SelectItem><SelectItem value="FISCAL">Fiscal</SelectItem><SelectItem value="DEPARTAMENTO PESSOAL">Departamento Pessoal</SelectItem><SelectItem value="ADMINISTRATIVO">Administrativo</SelectItem></SelectContent></Select></div>
            {modal === "createAutomation" && <><div><Label>Agente</Label><Select value={form.agentId} onValueChange={(agentId) => setForm({ ...form, agentId })}><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent>{data.agents.map((agent) => <SelectItem key={agent.id} value={agent.id}>{agent.name}</SelectItem>)}</SelectContent></Select></div><div><Label>Skill</Label><Select value={form.skillId} onValueChange={(skillId) => setForm({ ...form, skillId })}><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent>{data.skills.map((skill) => <SelectItem key={skill.id} value={skill.id}>{skill.name}</SelectItem>)}</SelectContent></Select></div></>}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setModal(null)}>Cancelar</Button><Button onClick={() => void submit()} disabled={saving || !form.name || !form.description}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar inativo</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={(open) => { if (!open) { setImportOpen(false); setImportAnalysis(null); setImportId(null) } }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Importar skill com revisão segura</DialogTitle><DialogDescription>Arquivos são tratados como dados não confiáveis. Scripts, credenciais e execução automática são bloqueados.</DialogDescription></DialogHeader>
          <div className="space-y-4 py-2">
            <div><Label>Arquivo SKILL.md, Markdown, JSON ou ZIP</Label><Input type="file" accept=".md,.markdown,.json,.zip" onChange={(event) => setImportFile(event.target.files?.[0] || null)} /></div>
            <div><Label>Nome manual (opcional)</Label><Input value={importName} onChange={(event) => setImportName(event.target.value)} placeholder="Usado apenas se não estiver declarado" /></div>
            <div><Label>Descrição manual (opcional)</Label><Textarea value={importDescription} onChange={(event) => setImportDescription(event.target.value)} /></div>
            <div><Label>Categoria do catálogo</Label><Select value={importCategory} onValueChange={setImportCategory}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{data.skills.filter((skill) => String(skill.id).startsWith("autopilot-")).map((skill) => <SelectItem key={skill.id} value={skill.id}>{skill.name}</SelectItem>)}</SelectContent></Select></div>
            {!importFile && <div><Label>Instruções manuais</Label><Textarea value={importText} onChange={(event) => setImportText(event.target.value)} className="min-h-40 font-mono text-xs" placeholder="Cole instruções sem credenciais ou comandos executáveis" /></div>}
            {importAnalysis && <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-4 space-y-2 text-sm"><p className="font-semibold text-slate-800">Revisão da análise</p><p>Nome: {importAnalysis.name || "não declarado"}</p><p>Autor/origem: {importAnalysis.author || "não declarado"}</p><p>Versão: {importAnalysis.version || "não declarada"}</p><p>Arquivo principal: {importAnalysis.primaryFile || "não identificado"}</p><p>Dependências: {importAnalysis.dependencies?.length ? importAnalysis.dependencies.join(", ") : "não declaradas"}</p><p>Ferramentas: {importAnalysis.tools?.length ? importAnalysis.tools.join(", ") : "não declaradas"}</p><p className="text-amber-700">Status: AGUARDANDO ANÁLISE — ainda não operacional.</p></div>}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setImportOpen(false)}>Cancelar</Button>{!importAnalysis ? <Button onClick={() => void analyzeImport()} disabled={saving || (!importFile && !importText)}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Analisar com segurança</Button> : <Button onClick={() => void confirmImport()} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Confirmar como importada</Button>}</DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Control({ icon: Icon, title, description }: any) {
  return <div className="flex gap-3 rounded-xl border border-slate-100 p-3"><Icon className="h-5 w-5 text-blue-600 mt-0.5" /><div><p className="text-sm font-semibold text-slate-800">{title}</p><p className="text-xs text-slate-500 mt-0.5">{description}</p></div></div>
}

function Row({ title, status }: { title: string; status: string }) {
  return <div className="flex items-center justify-between rounded-lg border border-slate-100 p-3"><span className="text-sm font-medium text-slate-700">{title}</span><StatusBadge value={status} /></div>
}

function EntitySection({ title, description, items, empty, onAdd }: any) {
  return <Card><CardHeader className="flex-row items-center justify-between"><div><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></div>{onAdd && <Button onClick={onAdd}><Plus className="h-4 w-4 mr-2" />Adicionar</Button>}</CardHeader><CardContent>{items.length === 0 ? <p className="text-sm text-slate-400 py-10 text-center">{empty}</p> : <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">{items.map((item: any) => <div key={item.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"><div className="flex items-start justify-between gap-3"><p className="font-semibold text-slate-800">{item.name || item.actionProposed || item.id}</p><StatusBadge value={item.status} /></div><p className="text-xs text-slate-500 line-clamp-3">{item.description || item.justification || "Sem descrição operacional."}</p><p className="text-[10px] uppercase font-bold text-slate-400">{item.department || item.category || "Administrativo"}</p></div>)}</div>}</CardContent></Card>
}

function HistorySection({ items }: { items: any[] }) {
  return <Card><CardHeader><CardTitle>Histórico de execuções</CardTitle><CardDescription>Resultados e falhas sem segredos ou credenciais.</CardDescription></CardHeader><CardContent>{items.length === 0 ? <p className="text-sm text-slate-400 py-10 text-center">Nenhuma execução registrada.</p> : <div className="space-y-2">{items.map((item) => <div key={item.id} className="flex flex-col md:flex-row md:items-center justify-between gap-2 rounded-xl border border-slate-100 p-4"><div><p className="font-medium text-slate-800">{item.automationId || "Execução administrativa"}</p><p className="text-xs text-slate-400">{item.id} • tentativa {item.attempts || 1}</p></div><StatusBadge value={item.status} /></div>)}</div>}</CardContent></Card>
}

function SkillsSection({ skills, imports, onAdd, onImport }: { skills: any[]; imports: any[]; onAdd: () => void; onImport: () => void }) {
  return <Card><CardHeader className="flex-row items-center justify-between"><div><CardTitle>Biblioteca de skills</CardTitle><CardDescription>As 12 categorias Autopilot permanecem não configuradas; importações exigem revisão.</CardDescription></div><div className="flex gap-2"><Button variant="outline" onClick={onImport}><Plus className="h-4 w-4 mr-2" />Importar</Button><Button onClick={onAdd}><Plus className="h-4 w-4 mr-2" />Cadastrar</Button></div></CardHeader><CardContent><div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">{skills.map((item: any) => <div key={item.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"><div className="flex items-start justify-between gap-3"><p className="font-semibold text-slate-800">{item.name || item.id}</p><StatusBadge value={item.status} /></div><p className="text-xs text-slate-500 line-clamp-3">{item.description || "Sem descrição declarada."}</p><p className="text-[10px] uppercase font-bold text-slate-400">{item.department || item.category || "Sem departamento declarado"}</p>{item.version && <p className="text-[10px] text-slate-400">Versão {item.version}</p>}</div>)}</div>{imports.length > 0 && <div className="mt-5 border-t pt-4"><p className="text-sm font-semibold text-slate-700 mb-2">Importações recentes</p><div className="space-y-2">{imports.slice(0, 5).map((item: any) => <div key={item.id} className="flex justify-between gap-2 rounded-lg border border-slate-100 p-3 text-xs"><span>{item.sourceName || item.id}</span><StatusBadge value={item.status} /></div>)}</div></div>}</CardContent></Card>
}

function ApprovalSection({ items, request, onComplete }: { items: any[]; request: (init?: RequestInit) => Promise<any>; onComplete: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null)
  async function decide(approvalId: string, decision: "APROVADA" | "REJEITADA") {
    setBusy(approvalId)
    try {
      await request({ method: "POST", body: JSON.stringify({ action: "decideApproval", approvalId, decision, justification: decision === "APROVADA" ? "Aprovada na Central de Automações." : "Rejeitada na Central de Automações." }) })
      toast({ title: "Decisão registrada", description: "A aprovação foi vinculada à ação no backend." })
      await onComplete()
    } catch (error) {
      toast({ title: "Decisão não registrada", description: error instanceof Error ? error.message : "Falha desconhecida.", variant: "destructive" })
    } finally { setBusy(null) }
  }
  return <Card><CardHeader><CardTitle>Central de aprovações</CardTitle><CardDescription>Decisões são validadas e auditadas no backend.</CardDescription></CardHeader><CardContent>{items.length === 0 ? <p className="text-sm text-slate-400 py-10 text-center">Nenhuma aprovação pendente.</p> : <div className="space-y-3">{items.map((item) => <div key={item.id} className="rounded-xl border border-slate-200 p-4 space-y-3"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-slate-800">{item.actionProposed || item.action || "Ação administrativa"}</p><p className="text-xs text-slate-500">Empresa: {item.companyId || "não especificada"}</p><p className="text-xs text-slate-500">Agente: {item.agentId || "não especificado"}</p></div><StatusBadge value={item.status} /></div>{item.status === "PENDENTE" && <div className="flex gap-2"><Button size="sm" onClick={() => void decide(item.id, "APROVADA")} disabled={busy === item.id}><ShieldCheck className="h-4 w-4 mr-1" />Aprovar</Button><Button size="sm" variant="outline" onClick={() => void decide(item.id, "REJEITADA")} disabled={busy === item.id}><XCircle className="h-4 w-4 mr-1" />Rejeitar</Button></div>}</div>)}</div>}</CardContent></Card>
}

function DeviceSection({ devices, executions, onPair, pairingCode, onAction }: { devices: any[]; executions: any[]; onPair: () => Promise<void>; pairingCode: { code: string; expiresAt: string } | null; onAction: (action: string, deviceId: string) => Promise<void> }) {
  return <div className="space-y-4">
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-4">
        <div><CardTitle className="flex items-center gap-2"><Laptop className="h-5 w-5 text-blue-600" />Agentes Windows</CardTitle><CardDescription>Dispositivos iniciam conexões de saída HTTPS; nenhuma porta pública é aberta.</CardDescription></div>
        <Button onClick={() => void onPair()}><Link2 className="h-4 w-4 mr-2" />Gerar pareamento</Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {pairingCode && <div className="rounded-xl border border-blue-200 bg-blue-50 p-4"><p className="text-xs font-bold uppercase text-blue-700">Código temporário de uso único</p><p className="text-3xl font-mono font-black tracking-[0.25em] text-blue-900 mt-1">{pairingCode.code}</p><p className="text-xs text-blue-700 mt-2">Expira em {new Date(pairingCode.expiresAt).toLocaleString("pt-BR")}. O dispositivo ainda exige aprovação administrativa.</p></div>}
        {devices.length === 0 ? <p className="text-sm text-slate-400 py-10 text-center">Nenhum dispositivo vinculado. Gere um código para iniciar o pareamento.</p> : <div className="grid lg:grid-cols-2 gap-3">{devices.map((device) => <div key={device.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-slate-800">{device.deviceName || device.id}</p><p className="text-xs font-mono text-slate-500">{device.id}</p></div><StatusBadge value={device.status} /></div><div className="grid grid-cols-2 gap-2 text-xs text-slate-600"><span>Versão: <strong>{device.agentVersion || "—"}</strong></span><span>SO: <strong>{device.operatingSystem || "—"}</strong></span><span>Status: <strong>{device.connectionStatus || "OFFLINE"}</strong></span><span>Última comunicação: <strong>{device.lastSeenAt ? new Date(device.lastSeenAt).toLocaleString("pt-BR") : "—"}</strong></span></div><p className="text-xs text-slate-500">Capacidades: {Object.entries(device.capabilities || {}).filter(([, value]) => value === true).map(([key]) => key).join(", ") || "diagnóstico básico"}</p><div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => void onAction("authorizeDevice", device.id)} disabled={device.status === "AUTHORIZED"}><ShieldCheck className="h-3.5 w-3.5 mr-1" />Autorizar</Button><Button size="sm" variant="outline" onClick={() => void onAction("queueDiagnostic", device.id)} disabled={device.status !== "AUTHORIZED"}><CheckCircle2 className="h-3.5 w-3.5 mr-1" />Diagnóstico</Button><Button size="sm" variant="outline" onClick={() => void onAction(device.status === "PAUSED" ? "authorizeDevice" : "pauseDevice", device.id)} disabled={device.status === "BLOCKED" || device.status === "REVOKED"}><Pause className="h-3.5 w-3.5 mr-1" />{device.status === "PAUSED" ? "Retomar" : "Pausar"}</Button><Button size="sm" variant="outline" onClick={() => void onAction("blockDevice", device.id)} disabled={device.status === "BLOCKED"}><Ban className="h-3.5 w-3.5 mr-1" />Bloquear</Button><Button size="sm" variant="ghost" onClick={() => void onAction("revokeDevice", device.id)} disabled={device.status === "REVOKED"}><Unplug className="h-3.5 w-3.5 mr-1" />Revogar</Button></div></div>)}</div>}
      </CardContent>
    </Card>
    <Card><CardHeader><CardTitle>Histórico de agentes Windows</CardTitle><CardDescription>Resultados técnicos registrados pelo backend, sem acesso a portais ou arquivos pessoais.</CardDescription></CardHeader><CardContent>{executions.length === 0 ? <p className="text-sm text-slate-400 py-8 text-center">Nenhuma execução de dispositivo registrada.</p> : <div className="space-y-2">{executions.map((item) => <div key={item.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3"><div><p className="text-sm font-medium text-slate-700">{item.operation || "Diagnóstico"}</p><p className="text-xs text-slate-400">{item.deviceId} · {item.finishedAt ? new Date(item.finishedAt).toLocaleString("pt-BR") : "em andamento"}</p></div><StatusBadge value={item.status} /></div>)}</div>}</CardContent></Card>
  </div>
}
