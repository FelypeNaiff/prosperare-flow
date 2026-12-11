'use client';

import { useEffect, useState } from "react"
import { 
  Plus, 
  Search, 
  Trash2, 
  Loader2,
  MoreHorizontal,
  UserPlus,
  Save,
  ShieldCheck,
  Edit2,
  UserCheck,
  Lock
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger,
  DropdownMenuSeparator
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Checkbox } from "@/components/ui/checkbox"
import { toast } from "@/hooks/use-toast"
import { 
  useFirestore, 
  useAuth,
  useCollection, 
  useMemoFirebase
} from "@/firebase"
import { collection, doc, setDoc, updateDoc } from "firebase/firestore"
import { useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import { resolveTeamAccessStatus } from "@/lib/auth/team-access"

const DEPARTMENTS_LIST = [
  "Fiscal", "Pessoal", "Contábil", "Financeiro", "Comercial", "Administrativo"
]

export default function EquipePage() {
  const firestore = useFirestore()
  const auth = useAuth()
  const router = useRouter()
  const [searchTerm, setSearchTerm] = useState("")
  const [isInviteOpen, setIsInviteOpen] = useState(false)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [selectedMember, setSelectedMember] = useState<any>(null)
  const [accessRequests, setAccessRequests] = useState<any[]>([])
  const [accessBusy, setAccessBusy] = useState<string | null>(null)
  
  const usersQuery = useMemoFirebase(() => collection(firestore, "users"), [firestore])
  const { data: team = [], isLoading } = useCollection(usersQuery)

  const profilesQuery = useMemoFirebase(() => collection(firestore, "accessProfiles"), [firestore])
  const { data: dbProfiles = [] } = useCollection(profilesQuery)

  const [newMember, setNewMember] = useState({
    fullName: "",
    loginEmail: "",
    profile: "ASSISTENTE",
    departmentIds: [] as string[],
    status: "ATIVO"
  })

  const [editFormData, setEditFormData] = useState({
    fullName: "",
    loginEmail: "",
    profile: "",
    departmentIds: [] as string[]
  })

  const accessApi = async (body?: Record<string, unknown>) => {
    const token = await auth.currentUser?.getIdToken()
    if (!token) throw new Error("Sessão administrativa expirada.")
    const response = await fetch("/api/auth/team-access", {
      method: body ? "POST" : "GET",
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(payload.error || "Operação de acesso recusada.")
    return payload
  }

  const refreshAccessRequests = async () => {
    const payload = await accessApi().catch(() => ({ requests: [] }))
    setAccessRequests(payload.requests || [])
  }

  useEffect(() => { if (auth.currentUser) void refreshAccessRequests() }, [auth.currentUser])

  const handleRegister = async () => {
    if (!newMember.fullName || !newMember.loginEmail || !newMember.profile) {
      toast({ title: "Erro", description: "Nome, e-mail e perfil são obrigatórios.", variant: "destructive" })
      return
    }

    if (!/^[^\s@]+@gmail\.com$/i.test(newMember.loginEmail)) {
      toast({ title: "Erro", description: "Informe o Gmail individual do colaborador.", variant: "destructive" })
      return
    }

    const userId = Math.random().toString(36).substr(2, 9)
    const userRef = doc(firestore, "users", userId)
    
    const userData = {
      fullName: newMember.fullName,
      profile: newMember.profile,
      departmentIds: newMember.departmentIds,
      status: newMember.status,
      id: userId,
      createdAt: new Date().toISOString()
    }
    try {
      await setDoc(userRef, userData, { merge: true })
      await accessApi({ action: "CONFIGURE_EMAIL", operationalUserId: userId, loginEmail: newMember.loginEmail })
      setIsInviteOpen(false)
      setNewMember({ fullName: "", loginEmail: "", profile: "ASSISTENTE", departmentIds: [], status: "ATIVO" })
      toast({ title: "Colaborador cadastrado", description: "Gmail aguardando autenticação e confirmação administrativa." })
    } catch (error) {
      toast({ title: "Cadastro incompleto", description: error instanceof Error ? error.message : "Falha ao configurar acesso.", variant: "destructive" })
    }
  }

  const handleOpenEdit = (member: any) => {
    setSelectedMember(member)
    setEditFormData({
      fullName: member.fullName || "",
      loginEmail: member.loginEmail || "",
      profile: member.profile || "ASSISTENTE",
      departmentIds: member.departmentIds || []
    })
    setIsEditOpen(true)
  }

  const handleUpdateMember = async () => {
    if (!selectedMember || !editFormData.loginEmail) return
    
    if (!/^[^\s@]+@gmail\.com$/i.test(editFormData.loginEmail)) {
      toast({ title: "Erro", description: "Informe o Gmail individual do colaborador.", variant: "destructive" })
      return
    }
    
    const userRef = doc(firestore, "users", selectedMember.id)
    try {
      await updateDoc(userRef, {
        fullName: editFormData.fullName,
        profile: editFormData.profile,
        departmentIds: editFormData.departmentIds,
        updatedAt: new Date().toISOString()
      })
      if (editFormData.loginEmail !== selectedMember.loginEmail) {
        await accessApi({ action: "CONFIGURE_EMAIL", operationalUserId: selectedMember.id, loginEmail: editFormData.loginEmail })
      }
      setIsEditOpen(false)
      toast({ title: "Perfil atualizado", description: "O ID operacional e os históricos foram preservados." })
    } catch (error) {
      toast({ title: "Alteração recusada", description: error instanceof Error ? error.message : "Falha ao atualizar.", variant: "destructive" })
    }
  }

  const handleDeactivateMember = async (member: any) => {
    if (!confirm("Inativar o funcionário preservando processos, demandas e auditorias?")) return
    try {
      setAccessBusy(member.id)
      if (member.authUid) await accessApi({ action: "BLOCK", operationalUserId: member.id, confirmedIdentity: true })
      await updateDoc(doc(firestore, "users", member.id), { status: "INATIVO", updatedAt: new Date().toISOString() })
      toast({ title: "Funcionário inativado", description: "Históricos preservados e novos acessos bloqueados." })
    } catch (error) {
      toast({ title: "Inativação recusada", description: error instanceof Error ? error.message : "Falha ao bloquear acesso.", variant: "destructive" })
    } finally { setAccessBusy(null) }
  }

  const activateMember = async (member: any) => {
    const request = accessRequests.find((item) => item.email === member.loginEmail)
    if (!request || !confirm(`Confirmar presencialmente a identidade de ${member.fullName} e ativar ${member.loginEmail}?`)) return
    try {
      setAccessBusy(member.id)
      await accessApi({ action: "ACTIVATE", operationalUserId: member.id, authUid: request.authUid, confirmedIdentity: true })
      await refreshAccessRequests()
      toast({ title: "Acesso individual ativado", description: "O vínculo foi criado com aprovação de uso único e auditoria." })
    } catch (error) {
      toast({ title: "Ativação recusada", description: error instanceof Error ? error.message : "Falha ao ativar.", variant: "destructive" })
    } finally { setAccessBusy(null) }
  }

  const toggleDept = (dept: string, isEdit: boolean) => {
    if (isEdit) {
      setEditFormData(prev => ({
        ...prev,
        departmentIds: prev.departmentIds.includes(dept)
          ? prev.departmentIds.filter(d => d !== dept)
          : [...prev.departmentIds, dept]
      }))
    } else {
      setNewMember(prev => ({
        ...prev,
        departmentIds: prev.departmentIds.includes(dept)
          ? prev.departmentIds.filter(d => d !== dept)
          : [...prev.departmentIds, dept]
      }))
    }
  }

  const filteredTeam = (team || []).filter(m => 
    m.fullName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    m.loginEmail?.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold text-[#2C4156] tracking-tight">Gestão da Equipe</h1>
          <p className="text-[#98A7AA] font-medium text-sm">Gerencie as identidades operacionais do escritório.</p>
        </div>
        <Button className="bg-[#2563EB] hover:bg-[#2563EB]/90 gap-2 font-bold shadow-lg h-11" onClick={() => setIsInviteOpen(true)}>
          <UserPlus className="h-4 w-4" /> Novo Colaborador
        </Button>
      </div>

      <Card className="border-[#D2D7DB] shadow-sm overflow-hidden">
        <CardHeader className="pb-3 border-b bg-[#F7F7F7]/50">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#98A7AA]" />
            <Input
              placeholder="Buscar identidade por nome..."
              className="pl-10 bg-white border-[#D2D7DB]"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader className="bg-slate-50 border-b border-slate-200">
              <TableRow className="hover:bg-transparent">
                <TableHead className="text-slate-500 font-medium text-sm">Identidade</TableHead>
                <TableHead className="text-slate-500 font-medium text-sm">E-mail</TableHead>
                <TableHead className="text-slate-500 font-medium text-sm">Departamentos</TableHead>
                <TableHead className="text-slate-500 font-medium text-sm">Perfil</TableHead>
                <TableHead className="text-slate-500 font-medium text-sm">Status</TableHead>
                <TableHead className="text-slate-500 font-medium text-sm text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-32 text-center">
                    <Loader2 className="h-8 w-8 animate-spin mx-auto text-[#2563EB]" />
                  </TableCell>
                </TableRow>
              ) : filteredTeam.length > 0 ? (
                filteredTeam.map((member) => (
                  <TableRow key={member.id} className="hover:bg-[#F7F7F7]/50 transition-colors group">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar className="h-9 w-9 border-2 border-white shadow-sm">
                          <AvatarFallback className="bg-[#2C4156] text-white text-xs font-black">
                            {member.fullName?.charAt(0)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex flex-col">
                          <span className="font-semibold text-sm text-[#2C4156]">{member.fullName}</span>
                          <span className="text-[9px] text-[#98A7AA] font-medium">
                            {member.authUid ? "Conta individual vinculada" : "Sem conta individual vinculada"}
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs font-semibold text-[#39586D] lowercase">
                      {member.loginEmail || "não configurado"}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {member.departmentIds?.map((dept: string) => (
                          <Badge key={dept} variant="secondary" className="text-[8px] font-medium bg-[#F7F7F7] border-[#D2D7DB] text-[#39586D]">
                            {dept}
                          </Badge>
                        ))}
                        {(!member.departmentIds || member.departmentIds.length === 0) && (
                          <span className="text-[9px] text-[#98A7AA] font-medium italic">Sem Alocação</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge className={cn(
                        "border-none text-[9px] font-medium",
                        member.profile === 'ADMINISTRADOR' ? "bg-amber-50 text-amber-700" : "bg-blue-50 text-blue-700"
                      )}>
                        {member.profile}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge className="bg-slate-100 text-slate-700 border-none text-[9px] font-medium">
                        {resolveTeamAccessStatus(member).replaceAll("_", " ")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="text-[#98A7AA]"><MoreHorizontal className="h-4 w-4" /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          <DropdownMenuItem className="gap-2 text-xs font-bold uppercase cursor-pointer" onClick={() => handleOpenEdit(member)}>
                            <Edit2 className="h-3.5 w-3.5 text-[#2563EB]" /> Editar Regras
                          </DropdownMenuItem>
                          {accessRequests.some((item) => item.email === member.loginEmail) && !member.authUid && (
                            <DropdownMenuItem className="gap-2 text-xs font-bold uppercase cursor-pointer" onClick={() => activateMember(member)} disabled={accessBusy === member.id}>
                              <UserCheck className="h-3.5 w-3.5 text-emerald-600" /> Confirmar e ativar Gmail
                            </DropdownMenuItem>
                          )}
                          {member.authUid && (
                            <DropdownMenuItem className="gap-2 text-xs font-bold uppercase cursor-pointer" onClick={() => accessApi({ action: "BLOCK", operationalUserId: member.id, confirmedIdentity: true }).then(() => toast({ title: "Acesso bloqueado" })).catch((error) => toast({ title: "Bloqueio recusado", description: error.message, variant: "destructive" }))}>
                              <Lock className="h-3.5 w-3.5 text-amber-600" /> Bloquear acesso
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem className="gap-2 text-xs font-bold uppercase cursor-pointer" onClick={() => router.push('/equipe/permissoes')}>
                            <ShieldCheck className="h-3.5 w-3.5 text-[#2574A9]" /> Permissões Avançadas
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem 
                            className="gap-2 text-xs font-bold text-[#E74C3C] cursor-pointer uppercase" 
                            onClick={() => handleDeactivateMember(member)}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Inativar funcionário
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="h-32 text-center text-[#98A7AA] font-bold uppercase text-xs">
                    Nenhuma identidade localizada.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={isInviteOpen} onOpenChange={setIsInviteOpen}>
        <DialogContent className="max-w-md p-0 overflow-hidden border-none shadow-2xl flex flex-col">
          <DialogHeader className="p-6 bg-[#2C4156] text-white shrink-0">
            <DialogTitle className="text-2xl font-black uppercase tracking-tight">Nova Identidade</DialogTitle>
            <DialogDescription className="text-white/60 font-bold uppercase text-[10px] tracking-widest">
              Crie o cadastro operacional sem conceder acesso Firebase automaticamente.
            </DialogDescription>
          </DialogHeader>
          
          <div className="modal-scroll-content">
            <div className="p-6 space-y-5 bg-white">
              <div className="space-y-2">
                <Label className="text-[10px] font-black uppercase text-[#98A7AA] tracking-widest">Nome Completo</Label>
                <Input 
                  placeholder="Ex: FELYPE NAIFF" 
                  value={newMember.fullName} 
                  onChange={(e) => setNewMember({...newMember, fullName: e.target.value.toUpperCase()})}
                  className="border-[#D2D7DB] font-bold uppercase h-11"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-[10px] font-black uppercase text-[#98A7AA] tracking-widest">E-mail de Login</Label>
                <Input 
                  type="email"
                  placeholder="colaborador@empresa.com" 
                  value={newMember.loginEmail}
                  onChange={(e) => setNewMember({...newMember, loginEmail: e.target.value.trim().toLowerCase()})}
                  className="border-[#D2D7DB] font-bold lowercase h-11"
                />
                <p className="text-[9px] font-bold text-[#98A7AA] uppercase">O e-mail não cria nem vincula uma conta Firebase automaticamente.</p>
              </div>

              <div className="space-y-2">
                <Label className="text-[10px] font-black uppercase text-[#98A7AA] tracking-widest">Perfil de Privilégios</Label>
                <Select value={newMember.profile} onValueChange={(v) => setNewMember({...newMember, profile: v})}>
                  <SelectTrigger className="border-[#D2D7DB] h-11">
                    <SelectValue placeholder="Nível de acesso" />
                  </SelectTrigger>
                  <SelectContent>
                    {(dbProfiles || []).length > 0 ? (
                      (dbProfiles || []).map((p) => (
                        <SelectItem key={p.id} value={p.name} className="text-xs font-bold">
                          {p.name}
                        </SelectItem>
                      ))
                    ) : (
                      <>
                        <SelectItem value="SÓCIO" className="text-xs font-bold">SÓCIO / PROPRIETÁRIO</SelectItem>
                        <SelectItem value="ADMINISTRADOR" className="text-xs font-bold">ADMINISTRADOR</SelectItem>
                        <SelectItem value="SUPERVISOR" className="text-xs font-bold">SUPERVISOR</SelectItem>
                        <SelectItem value="CONTADOR/GESTOR" className="text-xs font-bold">CONTADOR / GESTOR</SelectItem>
                        <SelectItem value="ASSISTENTE" className="text-xs font-bold">ASSISTENTE / ANALISTA</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-3">
                <Label className="text-[10px] font-black uppercase text-[#98A7AA] tracking-widest">Departamentos Atuantes</Label>
                <div className="grid grid-cols-2 gap-2 p-4 bg-[#F7F7F7] rounded-xl border border-[#D2D7DB]">
                  {DEPARTMENTS_LIST.map((dept) => (
                    <div key={dept} className="flex items-center space-x-2">
                      <Checkbox 
                        id={`dept-${dept}`} 
                        checked={newMember.departmentIds.includes(dept)}
                        onCheckedChange={() => toggleDept(dept, false)}
                      />
                      <label htmlFor={`dept-${dept}`} className="text-[10px] font-black uppercase cursor-pointer text-[#39586D]">
                        {dept}
                      </label>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="bg-[#F7F7F7] p-6 border-t shrink-0">
            <Button variant="outline" onClick={() => setIsInviteOpen(false)} className="font-bold text-xs uppercase h-11">Cancelar</Button>
            <Button className="bg-[#2563EB] hover:bg-[#2563EB]/90 font-black uppercase text-xs px-8 shadow-lg h-11" onClick={handleRegister}>
              <Save className="h-4 w-4 mr-2" /> Salvar Identidade
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="max-w-md p-0 overflow-hidden border-none shadow-2xl flex flex-col">
          <DialogHeader className="p-6 bg-[#39586D] text-white shrink-0">
            <DialogTitle className="text-2xl font-black uppercase tracking-tight">Ajustar Regras</DialogTitle>
            <DialogDescription className="text-white/60 font-bold uppercase text-[10px] tracking-widest">
              Alterando perfil de: {selectedMember?.fullName}
            </DialogDescription>
          </DialogHeader>
          
          <div className="modal-scroll-content">
            <div className="p-6 space-y-5 bg-white">
              <div className="space-y-2">
                <Label className="text-[10px] font-black uppercase text-[#98A7AA] tracking-widest">Nome Completo</Label>
                <Input 
                  value={editFormData.fullName} 
                  onChange={(e) => setEditFormData({...editFormData, fullName: e.target.value.toUpperCase()})}
                  className="border-[#D2D7DB] font-bold uppercase h-11"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-[10px] font-black uppercase text-[#98A7AA] tracking-widest">E-mail de Login</Label>
                <Input 
                  type="email"
                  value={editFormData.loginEmail}
                  onChange={(e) => setEditFormData({...editFormData, loginEmail: e.target.value.trim().toLowerCase()})}
                  className="border-[#D2D7DB] font-bold lowercase h-11"
                />
                <p className="text-[9px] font-bold text-[#98A7AA] uppercase">Alterar o e-mail não modifica o vínculo individual de autenticação.</p>
              </div>

              <div className="space-y-2">
                <Label className="text-[10px] font-black uppercase text-[#98A7AA] tracking-widest">Nível de Acesso</Label>
                <Select value={editFormData.profile} onValueChange={(v) => setEditFormData({...editFormData, profile: v})}>
                  <SelectTrigger className="border-[#D2D7DB] h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(dbProfiles || []).length > 0 ? (
                      (dbProfiles || []).map((p) => (
                        <SelectItem key={p.id} value={p.name} className="text-xs font-bold">
                          {p.name}
                        </SelectItem>
                      ))
                    ) : (
                      <>
                        <SelectItem value="SÓCIO" className="text-xs font-bold">SÓCIO / PROPRIETÁRIO</SelectItem>
                        <SelectItem value="ADMINISTRADOR" className="text-xs font-bold">ADMINISTRADOR</SelectItem>
                        <SelectItem value="SUPERVISOR" className="text-xs font-bold">SUPERVISOR</SelectItem>
                        <SelectItem value="CONTADOR/GESTOR" className="text-xs font-bold">CONTADOR / GESTOR</SelectItem>
                        <SelectItem value="ASSISTENTE" className="text-xs font-bold">ASSISTENTE / ANALISTA</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-3">
                <Label className="text-[10px] font-black uppercase text-[#98A7AA] tracking-widest">Departamentos Atuantes</Label>
                <div className="grid grid-cols-2 gap-2 p-4 bg-[#F7F7F7] rounded-xl border border-[#D2D7DB]">
                  {DEPARTMENTS_LIST.map((dept) => (
                    <div key={dept} className="flex items-center space-x-2">
                      <Checkbox 
                        id={`edit-dept-${dept}`} 
                        checked={editFormData.departmentIds.includes(dept)}
                        onCheckedChange={() => toggleDept(dept, true)}
                      />
                      <label htmlFor={`edit-dept-${dept}`} className="text-[10px] font-black uppercase cursor-pointer text-[#39586D]">
                        {dept}
                      </label>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="bg-[#F7F7F7] p-6 border-t shrink-0">
            <Button variant="outline" onClick={() => setIsEditOpen(false)} className="font-bold text-xs uppercase h-11">Cancelar</Button>
            <Button className="bg-[#2C4156] hover:bg-[#2C4156]/90 font-black uppercase text-xs px-8 shadow-lg h-11" onClick={handleUpdateMember}>
              <Save className="h-4 w-4 mr-2" /> Salvar Alterações
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
