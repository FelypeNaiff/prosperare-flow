"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { collection } from "firebase/firestore";
import { CheckCircle2, FileDown, FilePlus2, Loader2, RefreshCw, Search, Send, ShieldCheck, XCircle } from "lucide-react";
import { useAuth, useCollection, useFirestore, useMemoFirebase, useUser } from "@/firebase";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { CONFIRMED_AP_MUNICIPALITIES, formatCivilDatePtBr, todayInFiscalTimeZone } from "@/lib/fiscal/contracts";
import { buildFlowAutofillPreview, fiscalAutofillFields, mergeMissingAutofill, requiresResponsibleConfirmation, type FiscalAutofillField, type FiscalAutofillSource } from "@/lib/fiscal/autofill";

const labels: Record<string, string> = { draft: "Rascunho", queued: "Aguardando", processing: "Processando", authorized: "Autorizada", rejected: "Rejeitada", technical_error: "Erro técnico", unknown: "Resultado desconhecido", cancellation_requested: "Cancelamento solicitado", cancelled: "Cancelada", replaced: "Substituída" };
const colors: Record<string, string> = { authorized: "bg-emerald-100 text-emerald-700", cancelled: "bg-slate-200 text-slate-700", rejected: "bg-red-100 text-red-700", technical_error: "bg-red-100 text-red-700", unknown: "bg-amber-100 text-amber-800", processing: "bg-blue-100 text-blue-700", queued: "bg-blue-100 text-blue-700" };
const autofillLabels: Record<FiscalAutofillField, string> = { legalName: "Razão social", tradeName: "Nome fantasia", taxRegime: "Regime tributário", municipalRegistration: "Inscrição municipal", cnae: "CNAE principal", street: "Logradouro", number: "Número", complement: "Complemento", district: "Bairro", city: "Município", state: "UF", postalCode: "CEP", cityCode: "Código IBGE" };
const sourceLabels: Record<FiscalAutofillSource, string> = { configuracao_fiscal: "configuração fiscal validada", cadastro_flow: "cadastro de clientes do FLOW", contora_cnpj: "Contora — consulta por CNPJ", contora_cep: "Contora — consulta por CEP" };

function clean(value: string) { return value.replace(/\D/g, ""); }
function formatCnpj(value: string) { return clean(value).slice(0, 14).replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2"); }
function formatCep(value: string) { return clean(value).slice(0, 8).replace(/^(\d{5})(\d)/, "$1-$2"); }
function newKey() { return `flow-nfse-${crypto.randomUUID()}`; }

export function FiscalDashboard({ portal = false }: { portal?: boolean }) {
  const auth = useAuth(); const firestore = useFirestore(); const { selectedUser } = useUser();
  const clientsQuery = useMemoFirebase(() => portal ? null : collection(firestore, "clients"), [firestore, portal]);
  const { data: clientsData } = useCollection(clientsQuery as any); const clients = clientsData || [];
  const [cnpj, setCnpj] = useState(""); const [state, setState] = useState<any>(null); const [busy, setBusy] = useState(""); const [open, setOpen] = useState(false); const [pilotOpen, setPilotOpen] = useState(false);
  const [form, setForm] = useState({ takerName: "", takerDocument: "", takerEmail: "", description: "", competence: todayInFiscalTimeZone(), serviceCode: "", nationalCode: "", municipalCode: "", cnae: "", amount: "", issRate: "", totalTaxRateSn: "", taxFederal: "", taxState: "", taxMunicipal: "" });
  const [agreementCity, setAgreementCity] = useState("1600303"); const [agreement, setAgreement] = useState<any>(null);
  const [pilot, setPilot] = useState({ legalName: "", tradeName: "", cnpj: "", taxRegime: "", municipalRegistration: "", cnae: "", street: "", number: "", complement: "", district: "", city: "", state: "", postalCode: "", cityCode: "", responsibleConfirmed: false, remoteHomologationAuthorized: false });
  const [registryBusy, setRegistryBusy] = useState<"cnpj" | "cep" | "">("");
  const [autoFilled, setAutoFilled] = useState<Set<string>>(new Set());
  const [registryInfo, setRegistryInfo] = useState<{ status?: string; secondaryCnaes?: Array<{ code: string; description: string }>; message?: string }>({});
  const [autofillOrigins, setAutofillOrigins] = useState<Partial<Record<FiscalAutofillField, FiscalAutofillSource>>>({});
  const [autofillDivergences, setAutofillDivergences] = useState<Array<{ field: FiscalAutofillField; kept: string; candidate: string; keptSource: FiscalAutofillSource; candidateSource: FiscalAutofillSource }>>([]);
  const [autofillPending, setAutofillPending] = useState<FiscalAutofillField[]>([]);
  const [coverageInfo, setCoverageInfo] = useState<any>(null);
  const [municipalities, setMunicipalities] = useState<Array<{ code: string; name: string }>>([]);
  const [cnaeQuery, setCnaeQuery] = useState(""); const [cnaeResults, setCnaeResults] = useState<Array<{ code: string; description: string }>>([]);
  const [companySearch, setCompanySearch] = useState("");

  useEffect(() => {
    if (portal) {
      const container = document.getElementById("portal-context-container"); setCnpj(clean(container?.getAttribute("data-active-cnpj") || selectedUser?.cnpj || ""));
      const handler = (event: Event) => setCnpj(clean((event as CustomEvent).detail?.cnpj || ""));
      window.addEventListener("portalCompanyChanged", handler); return () => window.removeEventListener("portalCompanyChanged", handler);
    }
    if (!cnpj && clients[0]?.cnpj) setCnpj(clean(clients[0].cnpj));
  }, [portal, selectedUser, clients, cnpj]);

  const api = useCallback(async (method: "GET" | "POST", body?: any) => {
    const token = await auth.currentUser?.getIdToken(); if (!token) throw new Error("Sessão expirada.");
    const url = method === "GET" ? `/api/fiscal?companyCnpj=${encodeURIComponent(cnpj)}` : "/api/fiscal";
    const response = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, ...(method === "POST" ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify({ ...body, companyCnpj: cnpj }) : undefined });
    const result = await response.json(); if (!response.ok) throw new Error(result.error || "Falha fiscal."); return result.data;
  }, [auth, cnpj]);

  const load = useCallback(async () => {
    if (!cnpj) return; setBusy("load");
    try { setState(await api("GET")); } catch (error) { toast({ variant: "destructive", title: "Integração fiscal", description: error instanceof Error ? error.message : "Falha" }); }
    finally { setBusy(""); }
  }, [api, cnpj]);
  useEffect(() => { load(); }, [load]);

  async function action(name: string, extra: any = {}) {
    const remoteMutation = ["sync-company", "create-draft", "dispatch", "cancel"].includes(name);
    if (state?.operationMode !== "simulation" && remoteMutation && extra.confirmRemote !== true) {
      const confirmation = confirmRemote(`Confirmar a operação remota “${name}” em ${state?.environment}?`);
      if (!confirmation) return;
      extra = { ...extra, confirmRemote: true, ...confirmation };
    }
    setBusy(name);
    try { const result = await api("POST", { action: name, ...extra }); toast({ title: "Operação concluída" }); await load(); return result; }
    catch (error) { toast({ variant: "destructive", title: "Operação fiscal não concluída", description: error instanceof Error ? error.message : "Falha" }); }
    finally { setBusy(""); }
  }

  function confirmRemote(message: string) {
    if (state?.operationMode === "simulation") return {};
    if (state?.operationMode === "production") {
      const phrase = window.prompt(`${message}\n\nATENÇÃO: esta ação pode produzir efeito fiscal real. Digite exatamente:\nCONFIRMO EMISSÃO FISCAL EM PRODUÇÃO`);
      return phrase === "CONFIRMO EMISSÃO FISCAL EM PRODUÇÃO" ? { confirmProduction: true, productionConfirmation: phrase } : null;
    }
    return window.confirm(`${message}\n\nEsta ação utilizará a API real da Contora exclusivamente em homologação.`) ? {} : null;
  }

  async function savePilot() {
    if (!pilot.responsibleConfirmed || !pilot.remoteHomologationAuthorized) {
      toast({ variant: "destructive", title: "Confirmação obrigatória", description: "Confirme os dados reais e a autorização expressa de homologação." }); return;
    }
    setBusy("pilot");
    try {
      if (state?.dataMode === "official") {
        await api("POST", { action: "save-fiscal-profile", taxRegime: pilot.taxRegime, municipalRegistration: pilot.municipalRegistration, city: pilot.city, state: pilot.state, cityCode: clean(pilot.cityCode), cnae: clean(pilot.cnae), homologationAuthorized: true, responsibleConfirmed: true });
        setPilotOpen(false); toast({ title: "Configuração fiscal salva", description: "O cadastro principal do cliente não foi alterado. Emissão continua desabilitada." }); await load();
      } else {
        const saved = await api("POST", { action: "save-pilot-company", company: { ...pilot, cnpj: clean(pilot.cnpj), postalCode: clean(pilot.postalCode), cityCode: clean(pilot.cityCode), cnae: clean(pilot.cnae) } });
        setCnpj(clean(saved.cnpj)); setPilotOpen(false); toast({ title: "Empresa piloto salva no emulador" });
      }
    } catch (error) { toast({ variant: "destructive", title: "Cadastro não salvo", description: error instanceof Error ? error.message : "Falha" }); }
    finally { setBusy(""); }
  }

  function autoFillFromFlow() {
    const preview = buildFlowAutofillPreview(selectedClient, configuration);
    const merged = mergeMissingAutofill(pilot, preview.values, "cadastro_flow", preview.origins);
    setPilot(merged.next as typeof pilot); setAutoFilled(new Set(merged.applied)); setAutofillOrigins(preview.origins);
    setAutofillDivergences([...preview.divergences, ...merged.divergences]); setAutofillPending(fiscalAutofillFields.filter((field) => !String(merged.next[field] || "").trim()));
    setRegistryInfo({ message: "Cadastro existente do FLOW consultado. Nenhum valor previamente preenchido foi sobrescrito." });
  }

  async function saveFiscalDraft() {
    setBusy("fiscal-draft");
    try {
      await api("POST", { action: "save-fiscal-profile-draft", ...pilot, cnae: clean(pilot.cnae), postalCode: clean(pilot.postalCode), cityCode: clean(pilot.cityCode) });
      setPilotOpen(false); toast({
        title: "Rascunho fiscal salvo",
        description: fiscalProfileReady
          ? "O rascunho ficou pendente de revisão. A configuração fiscal anteriormente aprovada permanece ativa e não foi substituída."
          : "A empresa ainda não possui configuração fiscal confirmada. O vínculo com a Contora e a emissão de NFS-e permanecem bloqueados."
      }); await load();
    } catch (error) { toast({ variant: "destructive", title: "Rascunho não salvo", description: error instanceof Error ? error.message : "Falha" }); }
    finally { setBusy(""); }
  }

  async function contoraLookup(type: "cnpj" | "cep" | "coverage", value: string) {
    setRegistryBusy(type === "coverage" ? "cep" : type);
    try {
      const token = await auth.currentUser?.getIdToken(); if (!token) throw new Error("Sessão expirada.");
      const response = await fetch(`/api/fiscal/autofill?companyCnpj=${encodeURIComponent(cnpj)}&kind=${type}&value=${encodeURIComponent(clean(value))}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || "Consulta indisponível.");
      if (type === "coverage") { setCoverageInfo(result.data.coverage); setRegistryInfo({ message: "Cobertura municipal consultada na Contora. A resposta é informativa e não altera o formulário." }); return; }
      const source: FiscalAutofillSource = type === "cnpj" ? "contora_cnpj" : "contora_cep";
      const merged = mergeMissingAutofill(pilot, result.data.values || {}, source, autofillOrigins);
      setPilot(merged.next as typeof pilot); setAutoFilled((current) => new Set([...current, ...merged.applied]));
      setAutofillOrigins((current) => ({ ...current, ...Object.fromEntries(merged.applied.map((field) => [field, source])) }));
      setAutofillDivergences((current) => [...current, ...merged.divergences]); setAutofillPending(fiscalAutofillFields.filter((field) => !String(merged.next[field] || "").trim()));
      setRegistryInfo({ message: `Consulta ${type === "cnpj" ? "CNPJ" : "CEP"} concluída na Contora. Campos existentes foram preservados.` });
      toast({ title: "Consulta concluída", description: merged.applied.length ? `${merged.applied.length} campo(s) vazio(s) preenchido(s). Dados existentes foram preservados.` : "Nenhum campo existente foi sobrescrito." });
    } catch (error) { toast({ variant: "destructive", title: "Consulta cadastral indisponível", description: error instanceof Error ? error.message : "Use o preenchimento manual." }); }
    finally { setRegistryBusy(""); }
  }

  const directoryLookup = useCallback(async (type: "municipalities" | "cnae", value: string) => {
    const token = await auth.currentUser?.getIdToken(); if (!token) throw new Error("Sessão expirada.");
    const response = await fetch(`/api/registry?type=${type}&value=${encodeURIComponent(value)}`, { headers: { Authorization: `Bearer ${token}` } });
    const result = await response.json(); if (!response.ok) throw new Error(result.error || "Consulta indisponível."); return result.data;
  }, [auth]);

  useEffect(() => {
    if (!pilotOpen || !/^[A-Z]{2}$/.test(pilot.state)) { setMunicipalities([]); return; }
    directoryLookup("municipalities", pilot.state).then(setMunicipalities).catch(() => setMunicipalities([]));
  }, [directoryLookup, pilot.state, pilotOpen]);

  async function createDraft() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.competence)) { toast({ variant: "destructive", title: "Competência inválida", description: "Informe uma data de competência válida." }); return; }
    const confirmation = confirmRemote("Confirmar a criação de um rascunho remoto para a empresa piloto?"); if (!confirmation) return;
    const amount = Number(form.amount.replace(",", "."));
    await action("create-draft", { idempotencyKey: newKey(), environment: state?.environment || "homologacao", payload: {
      service: { description: form.description, competence: form.competence, service_code: form.serviceCode || undefined, national_tax_code: form.nationalCode || undefined, municipal_tax_code: form.municipalCode || undefined, cnae: clean(form.cnae) || undefined, iss_rate: form.issRate ? Number(form.issRate.replace(",", ".")) : undefined, total_tax_rate_sn: form.totalTaxRateSn ? Number(form.totalTaxRateSn.replace(",", ".")) : undefined, approximate_tax_percentages: form.taxFederal || form.taxState || form.taxMunicipal ? { federal: Number(form.taxFederal.replace(",", ".") || 0), state: Number(form.taxState.replace(",", ".") || 0), municipal: Number(form.taxMunicipal.replace(",", ".") || 0) } : undefined },
      taker: { name: form.takerName, document: clean(form.takerDocument), email: form.takerEmail || undefined }, amounts: { service_amount: amount },
    }, confirmRemote: state?.operationMode !== "simulation", ...confirmation}); setOpen(false);
  }

  async function download(documentId: string, artifact: string) {
    setBusy(`${documentId}:${artifact}`);
    try {
      const token = await auth.currentUser?.getIdToken(); const response = await fetch(`/api/fiscal/artifact?companyCnpj=${cnpj}&documentId=${documentId}&artifact=${artifact}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error((await response.json()).error); const blob = await response.blob(); const href = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = href; anchor.download = `${documentId}.${artifact === "pdf_danfe" ? "pdf" : "xml"}`; anchor.click(); URL.revokeObjectURL(href);
    } catch (error) { toast({ variant: "destructive", title: "Download indisponível", description: error instanceof Error ? error.message : "Falha" }); }
    finally { setBusy(""); }
  }

  const configuration = state?.configuration; const documents = state?.documents || [];
  const selectedClient: any = clients.find((client: any) => clean(client.cnpj || "") === cnpj);
  const fiscalProfileReady = ["taxRegime", "municipalRegistration", "city", "state", "cityCode", "cnae"].every((field) => String(configuration?.[field] || "").trim())
    && configuration?.responsibleConfirmed === true && configuration?.homologationAuthorized === true;
  const filteredClients = clients.filter((client: any) => {
    if (clean(client.cnpj || "").length !== 14) return false;
    const query = companySearch.trim().toLocaleLowerCase("pt-BR"); if (!query) return true;
    return `${client.razaoSocial || ""} ${client.nomeFantasia || ""} ${client.cnpj || ""}`.toLocaleLowerCase("pt-BR").includes(query) || clean(client.cnpj || "").includes(clean(query));
  });
  function openFiscalDialog() {
    const preview = buildFlowAutofillPreview(selectedClient, configuration);
    const draft = configuration?.fiscalProfileDraft || {};
    setPilot((current) => ({ ...current, legalName: draft.legalName || "", tradeName: draft.tradeName || "", cnpj: selectedClient?.cnpj || cnpj,
      taxRegime: configuration?.fiscalProfileDraft?.taxRegime || configuration?.taxRegime || "", municipalRegistration: configuration?.fiscalProfileDraft?.municipalRegistration || configuration?.municipalRegistration || "", cnae: configuration?.fiscalProfileDraft?.cnae || configuration?.cnae || "", street: configuration?.fiscalProfileDraft?.street || "", number: configuration?.fiscalProfileDraft?.number || "", complement: configuration?.fiscalProfileDraft?.complement || "", district: configuration?.fiscalProfileDraft?.district || "",
      city: draft.city || configuration?.city || "", state: draft.state || configuration?.state || "", postalCode: draft.postalCode || "", cityCode: draft.cityCode || configuration?.cityCode || "", responsibleConfirmed: false, remoteHomologationAuthorized: false }));
    setAutoFilled(new Set()); setAutofillOrigins(Object.fromEntries(Object.entries(preview.origins).filter(([, source]) => source === "configuracao_fiscal"))); setAutofillDivergences([]); setAutofillPending([]); setCoverageInfo(null); setRegistryInfo({});
    setPilotOpen(true);
  }
  const pilotFields = selectedClient ? [
    ["Razão social", selectedClient.corporateName || selectedClient.razaoSocial], ["CNPJ", selectedClient.cnpj], ["Regime tributário", selectedClient.taxRegime || selectedClient.regime],
    ["Inscrição municipal", selectedClient.cityRegistration || selectedClient.inscricaoMunicipal], ["Município", selectedClient.city || selectedClient.endereco?.cidade],
    ["Código IBGE", selectedClient.cityCode || selectedClient.codigoIbge || selectedClient.endereco?.codigoIbge], ["Endereço", (typeof selectedClient.address === "string" ? selectedClient.address : "") || selectedClient.endereco?.logradouro],
  ] : [];
  return <div className="space-y-6">
    <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div><h1 className="text-3xl font-semibold text-[#2C4156]">NFS-e</h1><p className="text-sm text-slate-500">Emissão fiscal pela Contora — ambiente {state?.environment || "homologacao"}.</p></div>
      {!portal && <div className="flex w-full flex-col gap-2 md:w-96"><Label>Empresa</Label><Input value={companySearch} onChange={(e) => setCompanySearch(e.target.value)} placeholder="Pesquisar razão social, fantasia ou CNPJ" /><Select value={cnpj} onValueChange={(value) => setCnpj(clean(value))}><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent>{filteredClients.map((client: any) => <SelectItem key={client.id} value={clean(client.cnpj)}>{client.nomeFantasia || client.razaoSocial} — {client.cnpj}</SelectItem>)}</SelectContent></Select><Button variant="outline" size="sm" onClick={openFiscalDialog}>{state?.dataMode === "official" ? "Configurar dados fiscais" : "Cadastrar empresa piloto"}</Button></div>}
    </div>
    <Alert className="border-amber-300 bg-amber-50"><ShieldCheck className="h-4 w-4" /><AlertTitle>Homologação</AlertTitle><AlertDescription>Produção permanece bloqueada. Nenhuma nota real é emitida sem configuração explícita posterior.</AlertDescription></Alert>
    {configuration?.hasPendingFiscalDraft && <Alert className="border-amber-300 bg-amber-50"><ShieldCheck className="h-4 w-4" /><AlertTitle>Rascunho fiscal incompleto</AlertTitle><AlertDescription>{fiscalProfileReady ? "Existe um rascunho fiscal pendente de revisão. A configuração fiscal anteriormente aprovada permanece ativa e não foi substituída. As operações continuam sujeitas às autorizações e bloqueios fiscais existentes." : "Rascunho fiscal pendente. A empresa ainda não possui configuração fiscal confirmada. O vínculo com a Contora e a emissão de NFS-e permanecem bloqueados."}</AlertDescription></Alert>}
    {state?.localSimulation && <Alert className="border-blue-300 bg-blue-50"><ShieldCheck className="h-4 w-4" /><AlertTitle>Simulação local protegida</AlertTitle><AlertDescription>Auth, Firestore e operações fiscais usam os emuladores. Vinculação, rascunho, transmissão e cancelamento são simulados e não chegam à Contora.</AlertDescription></Alert>}
    {state?.operationMode === "homologation" && <Alert className="border-emerald-400 bg-emerald-50"><ShieldCheck className="h-4 w-4" /><AlertTitle>HOMOLOGAÇÃO REAL CONTORA</AlertTitle><AlertDescription>Operações enviadas ao ambiente de testes. Produção bloqueada.</AlertDescription></Alert>}
    {state?.operationMode === "production" && <Alert className="border-red-500 bg-red-50"><ShieldCheck className="h-4 w-4" /><AlertTitle>PRODUÇÃO CONTORA — EFEITO FISCAL REAL</AlertTitle><AlertDescription>Restrita à empresa piloto. Toda transmissão exige confirmação nominal; o bloqueio emergencial prevalece no servidor.</AlertDescription></Alert>}
    {state?.dataMode === "official" && <Alert className="border-violet-400 bg-violet-50"><ShieldCheck className="h-4 w-4" /><AlertTitle>AMBIENTE OFICIAL FLOW — CONTORA EM HOMOLOGAÇÃO</AlertTitle><AlertDescription>Usuários e clientes são os já existentes no FLOW oficial. Dados fiscais ficam isolados por empresa e produção permanece bloqueada.</AlertDescription></Alert>}
    {!state?.competenceConfirmed && <Alert className="border-orange-300 bg-orange-50"><ShieldCheck className="h-4 w-4" /><AlertTitle>Validação final da competência pendente</AlertTitle><AlertDescription>O FLOW envia exclusivamente service.competence, conforme contrato confirmado pelo suporte. Habilite a transmissão somente após validar o campo em homologação.</AlertDescription></Alert>}
    {!portal && selectedClient && <Card><CardHeader><CardTitle className="text-base">Dados da empresa para homologação</CardTitle></CardHeader><CardContent><div className="grid gap-3 md:grid-cols-2">{pilotFields.map(([label, value]) => <div key={label}><p className="text-xs font-medium text-slate-500">{label}</p><p className={value ? "text-sm text-slate-800" : "text-sm font-medium text-amber-700"}>{value || "Pendente de preenchimento no cadastro da empresa"}</p></div>)}</div><p className="mt-4 text-xs text-slate-500">Confira estes dados antes de qualquer vinculação autorizada. O ambiente local nunca copia informações do banco produtivo.</p></CardContent></Card>}
    <div className="grid gap-4 md:grid-cols-4">
      <Card><CardHeader><CardTitle className="text-sm">Ambiente e modo</CardTitle></CardHeader><CardContent><p className="text-sm font-medium">{state?.environment === "producao" ? "Produção" : "Homologação"}</p><p className="text-xs text-slate-500">{state?.operationMode === "simulation" ? "Simulação local" : "API real Contora"}</p></CardContent></Card>
      <Card><CardHeader><CardTitle className="text-sm">Integração</CardTitle></CardHeader><CardContent><Badge className={configuration?.integrationStatus === "active" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-700"}>{configuration?.integrationStatus === "active" ? (configuration?.operationMode === "homologation" && !configuration?.localSimulation ? "Empresa vinculada na Contora" : "Vínculo simulado") : "Não vinculada"}</Badge></CardContent></Card>
      <Card><CardHeader><CardTitle className="text-sm">Certificado A1</CardTitle></CardHeader><CardContent><span className="text-sm">{configuration?.certificate?.status === "uploaded" ? "Certificado cadastrado" : configuration?.certificate?.status === "not_uploaded" ? "Certificado não cadastrado" : "Não consultado"}</span>{configuration?.certificate?.expiresAt && <p className="text-xs text-slate-500">Vence em {new Date(configuration.certificate.expiresAt).toLocaleDateString("pt-BR")}</p>}{configuration?.certificate?.document && <p className="text-xs text-slate-500">Titular: {configuration.certificate.document}</p>}</CardContent></Card>
      <Card><CardHeader><CardTitle className="text-sm">Documentos</CardTitle></CardHeader><CardContent><span className="text-2xl font-bold">{documents.length}</span></CardContent></Card>
    </div>
    <div className="flex flex-wrap gap-2">
      {!portal && <><Button variant="outline" onClick={() => action("configure", { environment: state?.environment || "homologacao", enabledDocuments: ["nfse"] })} disabled={!!busy}>Salvar configuração</Button><Button variant="outline" onClick={() => action("sync-company")} disabled={!!busy || !fiscalProfileReady} title={fiscalProfileReady ? undefined : "Confirme o perfil fiscal completo antes de vincular."}>Vincular empresa na Contora</Button><Button variant="outline" onClick={() => action("test-connection")} disabled={!!busy}>Testar conexão</Button></>}
      {!portal && configuration?.providerCompanyId && <Button variant="outline" onClick={() => action("refresh-certificate")} disabled={!!busy}>Atualizar situação do certificado</Button>}
      {!portal && configuration?.providerCompanyId && <><Select value={agreementCity} onValueChange={setAgreementCity}><SelectTrigger className="w-52"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(CONFIRMED_AP_MUNICIPALITIES).map(([code, name]) => <SelectItem key={code} value={code}>{name} — {code}</SelectItem>)}</SelectContent></Select><Button variant="outline" onClick={async () => setAgreement(await action("consult-municipal-agreement", { cityCode: agreementCity }))} disabled={!!busy}>Consultar convênio municipal</Button></>}
      <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button disabled={!configuration?.providerCompanyId || !fiscalProfileReady || !!busy}><FilePlus2 className="mr-2 h-4 w-4" />Nova NFS-e</Button></DialogTrigger><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>Criar rascunho NFS-e</DialogTitle></DialogHeader><div className="grid gap-4 md:grid-cols-2">
        <Field label="Tomador" value={form.takerName} onChange={(v) => setForm({ ...form, takerName: v })} /><Field label="CPF/CNPJ do tomador" value={form.takerDocument} onChange={(v) => setForm({ ...form, takerDocument: v })} /><Field label="E-mail" value={form.takerEmail} onChange={(v) => setForm({ ...form, takerEmail: v })} type="email" /><Field label="Data de competência" value={form.competence} onChange={(v) => setForm({ ...form, competence: v })} type="date" /><Field label="Código municipal do serviço" value={form.serviceCode} onChange={(v) => setForm({ ...form, serviceCode: v })} /><Field label="Código tributação nacional (6 dígitos)" value={form.nationalCode} onChange={(v) => setForm({ ...form, nationalCode: v })} /><Field label="cTribMun (quando exigido)" value={form.municipalCode} onChange={(v) => setForm({ ...form, municipalCode: v })} /><Field label="CNAE (7 dígitos)" value={form.cnae} onChange={(v) => setForm({ ...form, cnae: v })} /><Field label="Alíquota ISS (%)" value={form.issRate} onChange={(v) => setForm({ ...form, issRate: v })} /><Field label="Valor do serviço" value={form.amount} onChange={(v) => setForm({ ...form, amount: v })} />
        <Field label="Carga total Simples (%) — ME/EPP" value={form.totalTaxRateSn} onChange={(v) => setForm({ ...form, totalTaxRateSn: v })} /><Field label="Tributos aprox. federais (%) — não optante" value={form.taxFederal} onChange={(v) => setForm({ ...form, taxFederal: v })} /><Field label="Tributos aprox. estaduais (%) — não optante" value={form.taxState} onChange={(v) => setForm({ ...form, taxState: v })} /><Field label="Tributos aprox. municipais (%) — não optante" value={form.taxMunicipal} onChange={(v) => setForm({ ...form, taxMunicipal: v })} />
        <div className="md:col-span-2"><Label>Descrição do serviço</Label><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
        <div className="rounded-md border bg-slate-50 p-3 text-sm md:col-span-2"><p className="font-medium">Revisão fiscal</p><p>Competência: {formatCivilDatePtBr(form.competence)}</p><p>Valor: {form.amount || "—"}</p><p>Serviço: {form.description || "—"}</p></div>
        <p className="text-xs text-amber-700 md:col-span-2">Informe somente a carga do Simples para ME/EPP ou os três percentuais aproximados para não optante, conforme orientação contábil. A competência será enviada em service.competence sem conversão UTC.</p>
      </div><Button onClick={createDraft} disabled={!!busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Criar rascunho</Button></DialogContent></Dialog>
      <Button variant="ghost" onClick={load} disabled={!!busy}><RefreshCw className="mr-2 h-4 w-4" />Atualizar lista</Button>
    </div>
    {!portal && configuration?.providerCompanyId && <Card><CardHeader><CardTitle className="text-base">Certificado digital A1</CardTitle></CardHeader><CardContent className="space-y-2"><p className="text-sm text-slate-700">O upload pelo FLOW permanece desabilitado. Cadastre o certificado diretamente no console da Contora e use “Atualizar situação do certificado”. O FLOW não lê arquivos PFX nem solicita a senha.</p><p className="text-xs text-slate-600">Aceito: A1 da própria emitente ou da matriz/filial com a mesma raiz de CNPJ. A Contora não suporta emissão por procuração com certificado de CNPJ diferente. A autorização do funcionário no FLOW é independente da titularidade do certificado.</p>{configuration?.certificate?.ownership === "different_root" && <p className="text-sm font-medium text-red-700">Emissão bloqueada: certificado de raiz de CNPJ diferente.</p>}</CardContent></Card>}
    {agreement && <Card><CardHeader><CardTitle className="text-base">Consulta de convênio municipal</CardTitle></CardHeader><CardContent className="grid gap-2 text-sm md:grid-cols-2"><p><b>Município:</b> {agreement.municipality || "Não informado"}</p><p><b>Código IBGE:</b> {agreement.cityCode}</p><p><b>Situação:</b> {agreement.status ?? "Não informada"}</p><p><b>Disponibilidade:</b> {agreement.availability === null ? "Não informada" : String(agreement.availability)}</p><p><b>Ambiente:</b> {agreement.environment}</p><p><b>Última consulta:</b> {new Date(agreement.checkedAt).toLocaleString("pt-BR")}</p>{agreement.verified === false && <p className="text-amber-700 md:col-span-2">A API retornou verified:false. Isso não é tratado automaticamente como indisponibilidade municipal.</p>}{agreement.rejection && <RejectionDetails rejection={agreement.rejection} />}</CardContent></Card>}
    <Dialog open={pilotOpen} onOpenChange={setPilotOpen}><DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{state?.dataMode === "official" ? `Configuração fiscal — ${selectedClient?.nomeFantasia || selectedClient?.razaoSocial || "empresa selecionada"}` : "Empresa piloto — PROSPERARE SERVIÇOS CONTÁBEIS"}</DialogTitle></DialogHeader><p className="text-sm text-slate-600">{state?.dataMode === "official" ? "Os dados abaixo serão armazenados somente na configuração fiscal vinculada ao cliente existente. O cadastro principal não será sobrescrito." : "Consulte os dados públicos, confira e edite antes de salvar. O cadastro será salvo exclusivamente no Firebase Emulator."}</p><div className="grid gap-4 md:grid-cols-2">
      <div className="md:col-span-2"><Label>CNPJ</Label><div className="flex gap-2"><Input value={pilot.cnpj} placeholder="00.000.000/0000-00" onChange={(e) => setPilot({ ...pilot, cnpj: formatCnpj(e.target.value) })} /><Button type="button" variant="outline" onClick={autoFillFromFlow}><CheckCircle2 className="mr-2 h-4 w-4" />Preencher dados automaticamente</Button><Button type="button" variant="outline" onClick={() => contoraLookup("cnpj", pilot.cnpj)} disabled={registryBusy === "cnpj"}>{registryBusy === "cnpj" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}Consultar Contora</Button></div><p className="mt-1 text-xs text-slate-600">Primeiro reutiliza o cadastro do FLOW. A consulta externa é opcional e nunca sobrescreve valores existentes.</p></div>
      {registryInfo.message && <Alert className="border-emerald-200 bg-emerald-50 md:col-span-2"><CheckCircle2 className="h-4 w-4" /><AlertTitle>Dados cadastrais consultados</AlertTitle><AlertDescription>{registryInfo.message}{registryInfo.status ? ` Situação cadastral: ${registryInfo.status}.` : ""}</AlertDescription></Alert>}
      {(Object.keys(autofillOrigins).length > 0 || autofillDivergences.length > 0 || autofillPending.length > 0) && <div className="space-y-2 rounded-md border bg-slate-50 p-3 text-xs md:col-span-2"><p className="font-medium">Origem e revisão dos dados</p><div className="grid gap-1 md:grid-cols-2">{Object.entries(autofillOrigins).map(([field, source]) => <p key={field}><b>{autofillLabels[field as FiscalAutofillField]}:</b> {sourceLabels[source as FiscalAutofillSource]}{requiresResponsibleConfirmation(field as FiscalAutofillField) ? " — confirmação obrigatória" : ""}</p>)}</div>{autofillDivergences.length > 0 && <div className="rounded border border-amber-200 bg-amber-50 p-2 text-amber-900"><b>Divergências preservadas:</b>{autofillDivergences.map((item, index) => <p key={`${item.field}-${index}`}>{autofillLabels[item.field]}: mantido “{item.kept}”; alternativa “{item.candidate}”.</p>)}</div>}{autofillPending.length > 0 && <p className="text-amber-800"><b>Pendentes:</b> {autofillPending.map((field) => autofillLabels[field]).join(", ")}.</p>}</div>}
      <Field label="Razão social" value={pilot.legalName} onChange={(v) => setPilot({ ...pilot, legalName: v })} automatic={autoFilled.has("legalName")} /><Field label="Nome fantasia" value={pilot.tradeName} onChange={(v) => setPilot({ ...pilot, tradeName: v })} automatic={autoFilled.has("tradeName")} />
      <div><Label>Regime tributário</Label><Select value={pilot.taxRegime} onValueChange={(v) => setPilot({ ...pilot, taxRegime: v })}><SelectTrigger><SelectValue placeholder="Selecione após conferir" /></SelectTrigger><SelectContent><SelectItem value="MEI">MEI</SelectItem><SelectItem value="SIMPLES NACIONAL">Simples Nacional</SelectItem><SelectItem value="LUCRO PRESUMIDO">Lucro Presumido</SelectItem><SelectItem value="LUCRO REAL">Lucro Real</SelectItem></SelectContent></Select><p className="mt-1 text-xs text-amber-700">Confirme manualmente; a consulta não presume regime sem informação explícita.</p></div>
      <Field label="Inscrição municipal" value={pilot.municipalRegistration} onChange={(v) => setPilot({ ...pilot, municipalRegistration: v })} /><Field label="CNAE principal" value={pilot.cnae} onChange={(v) => setPilot({ ...pilot, cnae: clean(v).slice(0, 7) })} automatic={autoFilled.has("cnae")} />
      <div className="md:col-span-2"><Label>Pesquisar CNAE oficial por código ou descrição</Label><div className="flex gap-2"><Input value={cnaeQuery} onChange={(e) => setCnaeQuery(e.target.value)} placeholder="Ex.: contabilidade ou 6920601" /><Button type="button" variant="outline" onClick={async () => { try { setCnaeResults(await directoryLookup("cnae", cnaeQuery)); } catch (error) { toast({ variant: "destructive", title: "Pesquisa CNAE indisponível", description: error instanceof Error ? error.message : "Tente novamente." }); } }}><Search className="mr-2 h-4 w-4" />Pesquisar</Button></div>{cnaeResults.length > 0 && <div className="mt-2 max-h-32 overflow-y-auto rounded-md border bg-white">{cnaeResults.map((item) => <button type="button" className="block w-full border-b px-3 py-2 text-left text-xs hover:bg-slate-50" key={item.code} onClick={() => { setPilot({ ...pilot, cnae: item.code }); setCnaeResults([]); }}>{item.code} — {item.description}</button>)}</div>}</div>
      {registryInfo.secondaryCnaes?.length ? <div className="rounded-md border bg-slate-50 p-3 text-xs md:col-span-2"><p className="font-medium">CNAEs secundários encontrados</p><p className="mt-1 text-slate-600">{registryInfo.secondaryCnaes.slice(0, 8).map((item) => `${item.code} — ${item.description}`).join("; ")}</p></div> : null}
      <Field label="Logradouro" value={pilot.street} onChange={(v) => setPilot({ ...pilot, street: v })} automatic={autoFilled.has("street")} /><Field label="Número" value={pilot.number} onChange={(v) => setPilot({ ...pilot, number: v })} automatic={autoFilled.has("number")} />
      <Field label="Complemento" value={pilot.complement} onChange={(v) => setPilot({ ...pilot, complement: v })} automatic={autoFilled.has("complement")} /><Field label="Bairro" value={pilot.district} onChange={(v) => setPilot({ ...pilot, district: v })} automatic={autoFilled.has("district")} />
      <div><Label>Município</Label>{municipalities.length ? <Select value={pilot.cityCode} onValueChange={(code) => { const selected = municipalities.find((item) => item.code === code); setPilot({ ...pilot, cityCode: code, city: selected?.name || pilot.city }); }}><SelectTrigger><SelectValue placeholder="Selecione o município" /></SelectTrigger><SelectContent>{municipalities.map((item) => <SelectItem key={item.code} value={item.code}>{item.name}</SelectItem>)}</SelectContent></Select> : <Input value={pilot.city} onChange={(e) => setPilot({ ...pilot, city: e.target.value })} />}{autoFilled.has("city") && <p className="mt-1 text-[10px] font-medium text-emerald-700">Preenchido por API — selecione para alterar</p>}</div><Field label="UF" value={pilot.state} onChange={(v) => setPilot({ ...pilot, state: v.toUpperCase().slice(0, 2), city: "", cityCode: "" })} automatic={autoFilled.has("state")} />
      <div><Label>CEP</Label><div className="flex gap-2"><Input value={pilot.postalCode} placeholder="00000-000" onChange={(e) => setPilot({ ...pilot, postalCode: formatCep(e.target.value) })} /><Button type="button" variant="outline" onClick={() => contoraLookup("cep", pilot.postalCode)} disabled={registryBusy === "cep"}>{registryBusy === "cep" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}<span className="sr-only">Consultar CEP na Contora</span></Button></div></div><div><Field label="Código IBGE" value={pilot.cityCode} onChange={(v) => setPilot({ ...pilot, cityCode: clean(v).slice(0, 7) })} automatic={autoFilled.has("cityCode")} /><Button className="mt-2" type="button" size="sm" variant="outline" onClick={() => contoraLookup("coverage", pilot.cityCode)}>Verificar cobertura NFS-e</Button></div>
      {coverageInfo && <div className="rounded-md border bg-blue-50 p-3 text-xs md:col-span-2"><p className="font-medium">Resposta de cobertura Contora</p><pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap">{JSON.stringify(coverageInfo, null, 2)}</pre><p className="mt-1 text-slate-600">Informação somente leitura; nenhum campo foi alterado.</p></div>}
      <label className="flex items-start gap-2 text-sm md:col-span-2"><input type="checkbox" className="mt-1" checked={pilot.responsibleConfirmed} onChange={(e) => setPilot({ ...pilot, responsibleConfirmed: e.target.checked })} /><span>Confirmo que o CNPJ e os dados cadastrais acima são reais e foram conferidos pelo responsável.</span></label>
      <label className="flex items-start gap-2 text-sm md:col-span-2"><input type="checkbox" className="mt-1" checked={pilot.remoteHomologationAuthorized} onChange={(e) => setPilot({ ...pilot, remoteHomologationAuthorized: e.target.checked })} /><span>Autorizo expressamente esta empresa para operações na homologação real da Contora. Produção permanece bloqueada.</span></label>
    </div><div className="flex flex-wrap gap-2">{state?.dataMode === "official" && <Button type="button" variant="outline" onClick={saveFiscalDraft} disabled={!!busy}>{busy === "fiscal-draft" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Salvar rascunho incompleto</Button>}<Button onClick={savePilot} disabled={!!busy}>{busy === "pilot" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}{state?.dataMode === "official" ? "Confirmar configuração fiscal" : "Salvar empresa piloto no emulador"}</Button></div><p className="text-xs text-amber-700">{fiscalProfileReady ? "O rascunho ficará pendente de revisão. A configuração fiscal anteriormente aprovada permanecerá ativa e não será substituída." : "O rascunho não confirma dados fiscais. A empresa continuará sem configuração fiscal confirmada, e o vínculo com a Contora e a emissão de NFS-e permanecerão bloqueados."} Pendências de IM, IBGE, endereço, regime e códigos de serviço devem ser resolvidas antes da confirmação.</p></DialogContent></Dialog>
    <Card><CardHeader><CardTitle className="text-base">Histórico fiscal</CardTitle></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Competência</TableHead><TableHead>Número</TableHead><TableHead>Tomador</TableHead><TableHead>Valor</TableHead><TableHead>Situação</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader><TableBody>{documents.map((doc: any) => <TableRow key={doc.id}><TableCell>{new Date(doc.createdAt).toLocaleDateString("pt-BR")}</TableCell><TableCell>{formatCivilDatePtBr(doc.payload?.service?.competence)}</TableCell><TableCell>{doc.number || "—"}</TableCell><TableCell>{doc.payload?.taker?.name || "Não identificado"}</TableCell><TableCell>{Number(doc.payload?.amounts?.service_amount || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</TableCell><TableCell><Badge className={colors[doc.fiscalStatus] || "bg-slate-100 text-slate-700"}>{labels[doc.fiscalStatus] || doc.fiscalStatus}</Badge>{doc.lastErrorMessage && <p className="mt-1 max-w-xs text-xs text-red-600">{doc.lastErrorMessage}</p>}{doc.rejection && <RejectionDetails rejection={doc.rejection} />}</TableCell><TableCell><div className="flex justify-end gap-1">{doc.fiscalStatus === "draft" && <Button size="sm" variant="outline" title={`Transmitir competência ${formatCivilDatePtBr(doc.payload?.service?.competence)}`} onClick={() => window.confirm(`Revisão antes da transmissão\nCompetência: ${formatCivilDatePtBr(doc.payload?.service?.competence)}\nTomador: ${doc.payload?.taker?.name || "Não identificado"}\nValor: ${Number(doc.payload?.amounts?.service_amount || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`) && action("dispatch", { documentId: doc.id })}><Send className="h-4 w-4" /></Button>}<Button size="sm" variant="outline" onClick={() => action("status", { documentId: doc.id })}><RefreshCw className="h-4 w-4" /></Button>{doc.fiscalStatus === "authorized" && <><Button size="sm" variant="outline" onClick={() => download(doc.id, "xml_authorized")}><FileDown className="h-4 w-4" /> XML</Button><Button size="sm" variant="outline" onClick={() => download(doc.id, "pdf_danfe")}><FileDown className="h-4 w-4" /> DANFSe</Button><Button size="sm" variant="outline" onClick={() => { const reason = window.prompt("Justificativa do cancelamento (15 a 255 caracteres):"); if (reason) action("cancel", { documentId: doc.id, reason }); }}><XCircle className="h-4 w-4" /></Button></>}</div></TableCell></TableRow>)}{!documents.length && <TableRow><TableCell colSpan={7} className="py-12 text-center text-slate-500">Nenhum documento fiscal nesta empresa.</TableCell></TableRow>}</TableBody></Table></CardContent></Card>
  </div>;
}

function RejectionDetails({ rejection }: { rejection: any }) {
  return <div className="mt-2 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-800"><p><b>Código:</b> {rejection.code || "Não informado"}</p><p><b>Descrição:</b> {rejection.description || "Não informada"}</p><p><b>Ambiente:</b> {rejection.environment || "Não informado"}</p><p><b>Município:</b> {rejection.municipality || "Não informado"}</p><p><b>Operação:</b> {rejection.operationId || "Não informada"}</p><p>Revise os dados fiscais e, se necessário, contate o suporte Contora. Não há fallback automático para produção.</p></div>;
}

function Field({ label, value, onChange, type = "text", automatic = false }: { label: string; value: string; onChange: (value: string) => void; type?: string; automatic?: boolean }) {
  return <div><div className="flex items-center justify-between"><Label>{label}</Label>{automatic && <span className="text-[10px] font-medium text-emerald-700">Preenchido sem sobrescrever</span>}</div><Input type={type} value={value} onChange={(event) => onChange(event.target.value)} /></div>;
}
