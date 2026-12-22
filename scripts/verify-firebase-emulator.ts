import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore } from "firebase/firestore";

async function main() {
const projectId = process.env.FIREBASE_PROJECT_ID;
if (process.env.FIREBASE_USE_EMULATORS !== "true" || !projectId?.startsWith("demo-")) throw new Error("Verificação recusada fora do emulador.");
const app = initializeApp({ projectId, apiKey: "demo-api-key", appId: "verify-emulator" }, `verify-${Date.now()}`);
const auth = getAuth(app); const db = getFirestore(app);
connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true }); connectFirestoreEmulator(db, "127.0.0.1", 8080);

await signInWithEmailAndPassword(auth, "admin.local@prosperare.test", "FlowLocal#2026");
const companies = await getDocs(collection(db, "clients"));
if (companies.size !== 2) throw new Error(`Esperadas 2 empresas; encontradas ${companies.size}.`);
const adminProfile = await getDoc(doc(db, "users", "local-admin"));
if (!adminProfile.exists()) throw new Error("Perfil administrativo não persistido.");
let fiscalBlocked = false;
try { await getDoc(doc(db, "fiscalCompanyConfigs", "00000000000191")); } catch { fiscalBlocked = true; }
if (!fiscalBlocked) throw new Error("Regras permitiram acesso direto à configuração fiscal.");
await signOut(auth);

await signInWithEmailAndPassword(auth, "cliente.local@prosperare.test", "FlowLocal#2026");
const ownProfile = await getDoc(doc(db, "users", "local-client"));
if (!ownProfile.exists() || ownProfile.data().cnpj !== "00000000000191") throw new Error("Vínculo da empresa do cliente inválido.");
let otherUserBlocked = false;
try { await getDoc(doc(db, "users", "local-admin")); } catch { otherUserBlocked = true; }
if (!otherUserBlocked) throw new Error("Cliente conseguiu consultar outro usuário.");
console.log("Emuladores verificados: Auth, persistência, vínculos e bloqueios de regras estão corretos.");
}

main().then(() => process.exit(0)).catch((error) => { console.error(error); process.exit(1); });
