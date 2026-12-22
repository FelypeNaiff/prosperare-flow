import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const runningTests = Boolean(process.env.NODE_TEST_CONTEXT);
const collectingBuild = process.env.NEXT_PHASE === "phase-production-build";
const projectId = process.env.FIREBASE_PROJECT_ID || (runningTests ? "demo-prosperare-flow-tests" : collectingBuild ? "demo-prosperare-flow-build" : undefined);
const emulatorMode = process.env.FIREBASE_USE_EMULATORS === "true";

if (!projectId) throw new Error("FIREBASE_PROJECT_ID é obrigatório no servidor.");
if (emulatorMode) {
  if (!projectId.startsWith("demo-")) throw new Error("O modo emulador exige FIREBASE_PROJECT_ID demo-*.");
  if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error("Modo emulador ativo sem hosts de Firestore/Auth; acesso bloqueado por segurança.");
  }
}

function credential() {
  if (emulatorMode) return undefined;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return applicationDefault();
  try {
    return cert(JSON.parse(raw));
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON inválido.");
  }
}

const resolvedCredential = credential();
const app = getApps()[0] ?? initializeApp({
  ...(resolvedCredential ? { credential: resolvedCredential } : {}),
  projectId,
});

export const adminAuth = getAuth(app);
export const adminDb = getFirestore(app);
