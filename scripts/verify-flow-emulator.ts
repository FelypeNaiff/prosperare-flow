import { createHash } from "node:crypto";

const baseUrl = process.env.FLOW_LOCAL_URL || "http://127.0.0.1:3002";
if (process.env.FIREBASE_USE_EMULATORS !== "true" || !process.env.FIREBASE_PROJECT_ID?.startsWith("demo-") || process.env.FISCAL_LOCAL_SIMULATION !== "true") throw new Error("Verificação recusada fora da simulação local demo-*.");

async function token(email: string) {
  const response = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "FlowLocal#2026", returnSecureToken: true }) });
  if (!response.ok) throw new Error(`Falha no Auth Emulator: ${response.status}`);
  return String((await response.json() as any).idToken);
}

async function api(authToken: string, path: string, init: RequestInit = {}) {
  return fetch(`${baseUrl}${path}`, { ...init, headers: { Authorization: `Bearer ${authToken}`, ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers } });
}

async function main() {
  const adminToken = await token("admin.local@prosperare.test");
  const clientToken = await token("cliente.local@prosperare.test");
  const own = await api(clientToken, "/api/fiscal?companyCnpj=00000000000191");
  if (own.status !== 200) throw new Error(`Cliente não acessou empresa vinculada: ${own.status}`);
  const cross = await api(clientToken, "/api/fiscal?companyCnpj=00000000000272");
  if (cross.status !== 403) throw new Error(`Isolamento entre empresas falhou: ${cross.status}`);

  const body = { action: "create-draft", companyCnpj: "00000000000191", idempotencyKey: "flow-local-concurrency-verification", environment: "homologacao", payload: { service: { description: "Teste concorrente exclusivo do emulador", competence: "2026-12-01", national_tax_code: "010701", total_tax_rate_sn: 8 }, taker: { name: "Tomador Local", document: "00000000000" }, amounts: { service_amount: 10 } } };
  const [first, second] = await Promise.all([api(adminToken, "/api/fiscal", { method: "POST", body: JSON.stringify(body) }), api(adminToken, "/api/fiscal", { method: "POST", body: JSON.stringify(body) })]);
  if (![200, 201].includes(first.status) || ![200, 201].includes(second.status)) throw new Error(`Idempotência concorrente falhou: ${first.status}/${second.status}`);
  const firstData: any = await first.json(); const secondData: any = await second.json();
  if (firstData.data.id !== secondData.data.id) throw new Error("Idempotência criou documentos distintos.");
  const documentId = firstData.data.id;

  const dispatch = await api(adminToken, "/api/fiscal", { method: "POST", body: JSON.stringify({ action: "dispatch", companyCnpj: "00000000000191", documentId }) });
  if (dispatch.status !== 200) throw new Error(`Transmissão simulada falhou: ${dispatch.status}`);
  for (const artifact of ["xml_authorized", "pdf_danfe"]) {
    const path = `/api/fiscal/artifact?companyCnpj=00000000000191&documentId=${encodeURIComponent(documentId)}&artifact=${artifact}`;
    const a = await api(adminToken, path); const b = await api(adminToken, path);
    if (a.status !== 200 || b.status !== 200) throw new Error(`Artefato ${artifact} indisponível: ${a.status}/${b.status}`);
    const one = Buffer.from(await a.arrayBuffer()); const two = Buffer.from(await b.arrayBuffer());
    if (createHash("sha256").update(one).digest("hex") !== createHash("sha256").update(two).digest("hex")) throw new Error(`Integridade do artefato ${artifact} falhou.`);
  }

  const production = await api(adminToken, "/api/fiscal", { method: "POST", body: JSON.stringify({ action: "configure", companyCnpj: "00000000000191", environment: "producao", enabledDocuments: ["nfse"] }) });
  if (production.status < 400) throw new Error("Produção não foi bloqueada.");
  console.log("FLOW local verificado: sessão, isolamento, idempotência concorrente, simulação, XML/PDF e bloqueio de produção.");
}

main().then(() => process.exit(0)).catch((error) => { console.error(error); process.exit(1); });
