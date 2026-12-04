import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

async function main() {
const projectId = process.env.FIREBASE_PROJECT_ID;
if (process.env.FIREBASE_USE_EMULATORS !== "true" || !projectId?.startsWith("demo-") || !process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Cadastro recusado fora do emulador demo-*.");
const inputPath = resolve(process.argv[2] || "scripts/pilot-company.json");
const input = JSON.parse(await readFile(inputPath, "utf8"));
const cnpj = String(input.cnpj || "").replace(/\D/g, "");
if (cnpj.length !== 14 || JSON.stringify(input).includes("PREENCHER")) throw new Error("Preencha todos os dados confirmados e informe um CNPJ com 14 dígitos.");
for (const field of ["razaoSocial", "regime", "inscricaoMunicipal", "uf", "cidade", "codigoIbge", "endereco"]) if (!input[field]) throw new Error(`Campo obrigatório ausente: ${field}`);
const db = getFirestore(initializeApp({ projectId }));
const ref = db.collection("clients").doc(`piloto-${cnpj}`);
await ref.set({ ...input, cnpj, manualPilot: true, localTestOnly: true, updatedAt: new Date().toISOString() }, { merge: true });
await db.collection("fiscalCompanyConfigs").doc(cnpj).set({ clientId: ref.id, cnpj, provider: "CONTORA", environment: "homologacao", integrationStatus: "configured", enabledDocuments: ["nfse"], localSimulation: true, updatedAt: new Date().toISOString() }, { merge: true });
console.log(`Empresa piloto cadastrada exclusivamente no emulador: ${ref.id}`);
}

main().then(() => process.exit(0)).catch((error) => { console.error(error); process.exit(1); });
