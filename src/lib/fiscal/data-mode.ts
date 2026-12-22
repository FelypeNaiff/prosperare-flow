export type FiscalDataMode = "emulator" | "official";

export function resolveFiscalDataMode(env: Record<string, string | undefined> = process.env): FiscalDataMode {
  const inferred = env.FIREBASE_USE_EMULATORS === "true" ? "emulator" : "official";
  const mode = env.FISCAL_DATA_MODE || inferred;
  if (mode !== "emulator" && mode !== "official") throw new Error("FISCAL_DATA_MODE inválido.");
  const projectId = env.FIREBASE_PROJECT_ID || "";
  if (mode === "emulator") {
    if (env.FIREBASE_USE_EMULATORS !== "true" || !projectId.startsWith("demo-")) throw new Error("Modo emulator exige Firebase Emulator e projeto demo-*.");
  } else {
    if (env.FIREBASE_USE_EMULATORS === "true") throw new Error("Modo official não pode conectar emuladores Firebase.");
    if (!projectId || projectId.startsWith("demo-")) throw new Error("Modo official exige o projeto Firebase oficial explícito.");
  }
  return mode;
}
