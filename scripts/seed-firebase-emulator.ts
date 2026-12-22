import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

async function main() {
const projectId = process.env.FIREBASE_PROJECT_ID;
if (process.env.FIREBASE_USE_EMULATORS !== "true" || !projectId?.startsWith("demo-") || !process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error("Seed recusado: execute com .env.emulator e um projeto demo-*.");
}

const app = initializeApp({ projectId });
const auth = getAuth(app);
const db = getFirestore(app);

const users = [
  { uid: "local-admin", email: "admin.local@prosperare.test", password: "FlowLocal#2026", fullName: "ADMINISTRADOR LOCAL", profile: "ADMINISTRADOR" },
  { uid: "local-client", email: "cliente.local@prosperare.test", password: "FlowLocal#2026", fullName: "CLIENTE LOCAL", profile: "CLIENTE" },
];

for (const user of users) {
  try { await auth.updateUser(user.uid, { email: user.email, password: user.password, displayName: user.fullName }); }
  catch (error: any) {
    if (error?.code === "auth/user-not-found") await auth.createUser({ uid: user.uid, email: user.email, password: user.password, displayName: user.fullName, emailVerified: true });
    else throw error;
  }
}

const companies = [
  { id: "empresa-local-a", cnpj: "00000000000191", razaoSocial: "EMPRESA FICTÍCIA ALFA LTDA", nomeFantasia: "ALFA LOCAL", regime: "SIMPLES NACIONAL", inscricaoMunicipal: "LOCAL-A", uf: "AP", cidade: "Macapá", codigoIbge: "1600303", endereco: { logradouro: "Rua de Teste", numero: "100", bairro: "Centro", cidade: "Macapá", uf: "AP", cep: "68900000", codigoIbge: "1600303" }, localTestOnly: true },
  { id: "empresa-local-b", cnpj: "00000000000272", razaoSocial: "EMPRESA FICTÍCIA BETA LTDA", nomeFantasia: "BETA LOCAL", regime: "SIMPLES NACIONAL", inscricaoMunicipal: "LOCAL-B", uf: "AP", cidade: "Santana", codigoIbge: "1600600", endereco: { logradouro: "Avenida de Teste", numero: "200", bairro: "Centro", cidade: "Santana", uf: "AP", cep: "68925000", codigoIbge: "1600600" }, localTestOnly: true },
];

const batch = db.batch();
for (const company of companies) batch.set(db.collection("clients").doc(company.id), company, { merge: true });
batch.set(db.collection("users").doc("local-admin"), { id: "local-admin", email: users[0].email, fullName: users[0].fullName, profile: "ADMINISTRADOR", status: "ATIVO", localTestOnly: true }, { merge: true });
batch.set(db.collection("users").doc("local-client"), { id: "local-client", email: users[1].email, fullName: users[1].fullName, profile: "CLIENTE", status: "ATIVO", cnpj: companies[0].cnpj, companyName: companies[0].razaoSocial, empresasVinculadas: [{ cnpj: companies[0].cnpj, companyName: companies[0].razaoSocial }], localTestOnly: true }, { merge: true });
for (const company of companies) batch.set(db.collection("fiscalCompanyConfigs").doc(company.cnpj), { clientId: company.id, cnpj: company.cnpj, provider: "CONTORA", environment: "homologacao", providerCompanyId: `local-${company.id}`, integrationStatus: "active", enabledDocuments: ["nfse"], certificate: { status: "not_uploaded" }, localSimulation: true, updatedAt: new Date().toISOString() }, { merge: true });
await batch.commit();
console.log("Seed local concluído: 2 usuários, 2 empresas e configurações fiscais no emulador.");
console.log("Equipe: admin.local@prosperare.test | Cliente: cliente.local@prosperare.test | Senha: FlowLocal#2026");
}

main().then(() => process.exit(0)).catch((error) => { console.error(error); process.exit(1); });
