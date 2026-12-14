import { initializeApp as initializeAdminApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";
import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore } from "firebase/firestore";

async function main() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (
    process.env.FIREBASE_USE_EMULATORS !== "true"
    || !projectId?.startsWith("demo-")
    || !process.env.FIRESTORE_EMULATOR_HOST
    || !process.env.FIREBASE_AUTH_EMULATOR_HOST
  ) {
    throw new Error("Verificação recusada fora do emulador demo-*.");
  }

  const app = initializeApp({ projectId, apiKey: "demo-api-key", appId: "verify-emulator" }, `verify-${Date.now()}`);
  const auth = getAuth(app);
  const db = getFirestore(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);

  const adminApp = initializeAdminApp({ projectId }, `verify-admin-${Date.now()}`);
  const adminAuth = getAdminAuth(adminApp);
  const adminDb = getAdminFirestore(adminApp);
  const expectedUsers = [
    { uid: "local-admin", profile: "ADMINISTRADOR" },
    { uid: "local-assistant", profile: "ASSISTENTE" },
    { uid: "local-client", profile: "CLIENTE" },
  ];

  for (const expected of expectedUsers) {
    const [authUser, operationalUser, identityLink] = await Promise.all([
      adminAuth.getUser(expected.uid),
      adminDb.collection("users").doc(expected.uid).get(),
      adminDb.collection("authIdentityLinks").doc(expected.uid).get(),
    ]);
    if (authUser.disabled || authUser.customClaims?.identityLinkAdmin === true) {
      throw new Error(`Conta fictícia ${expected.uid} recebeu estado administrativo indevido.`);
    }
    if (!operationalUser.exists || operationalUser.data()?.authUid !== expected.uid || operationalUser.data()?.profile !== expected.profile) {
      throw new Error(`Cadastro operacional recíproco inválido para ${expected.uid}.`);
    }
    if (!identityLink.exists || identityLink.data()?.operationalUserId !== expected.uid) {
      throw new Error(`Ponteiro de identidade inválido para ${expected.uid}.`);
    }
  }
  if (!(await adminDb.collection("identityLinkAdminGrants").get()).empty) {
    throw new Error("Seed criou concessão administrativa temporária desnecessária.");
  }

  await signInWithEmailAndPassword(auth, "admin.local@prosperare.test", "FlowLocal#2026");
  const companies = await getDocs(collection(db, "clients"));
  if (companies.size !== 2) throw new Error(`Esperadas 2 empresas; encontradas ${companies.size}.`);
  const adminProfile = await getDoc(doc(db, "users", "local-admin"));
  if (!adminProfile.exists() || adminProfile.data().authUid !== "local-admin") throw new Error("Perfil administrativo não persistido.");
  let fiscalBlocked = false;
  try { await getDoc(doc(db, "fiscalCompanyConfigs", "00000000000191")); } catch { fiscalBlocked = true; }
  if (!fiscalBlocked) throw new Error("Regras permitiram acesso direto à configuração fiscal.");
  await signOut(auth);

  await signInWithEmailAndPassword(auth, "assistente.local@prosperare.test", "FlowLocal#2026");
  const assistantProfile = await getDoc(doc(db, "users", "local-assistant"));
  if (!assistantProfile.exists() || assistantProfile.data().profile !== "ASSISTENTE") throw new Error("Perfil assistente inválido.");
  await signOut(auth);

  await signInWithEmailAndPassword(auth, "cliente.local@prosperare.test", "FlowLocal#2026");
  const ownProfile = await getDoc(doc(db, "users", "local-client"));
  if (!ownProfile.exists() || ownProfile.data().cnpj !== "00000000000191") throw new Error("Vínculo da empresa do cliente inválido.");
  let otherUserBlocked = false;
  try { await getDoc(doc(db, "users", "local-admin")); } catch { otherUserBlocked = true; }
  if (!otherUserBlocked) throw new Error("Cliente conseguiu consultar outro usuário.");
  console.log("Emuladores verificados: Auth, vínculos recíprocos, perfis, isolamento e ausência de grants temporários.");
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error);
  process.exit(1);
});
