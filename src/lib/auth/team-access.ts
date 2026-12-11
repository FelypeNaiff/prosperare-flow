export type TeamAccessStatus = "NAO_VINCULADO" | "AGUARDANDO_ATIVACAO" | "ATIVO" | "BLOQUEADO" | "INATIVO";

export function normalizeLoginEmail(value: unknown) {
  const email = String(value || "").trim().toLowerCase();
  if (!/^[^\s@]+@gmail\.com$/i.test(email)) throw new Error("Informe um Gmail individual válido.");
  return email;
}

export function resolveTeamAccessStatus(user: Record<string, unknown>): TeamAccessStatus {
  if (String(user.status || "").toUpperCase() !== "ATIVO") return "INATIVO";
  const explicit = String(user.accessStatus || "").toUpperCase();
  if (explicit === "BLOQUEADO") return "BLOQUEADO";
  if (user.authUid && explicit !== "AGUARDANDO_ATIVACAO") return "ATIVO";
  if (user.loginEmail) return "AGUARDANDO_ATIVACAO";
  return "NAO_VINCULADO";
}

export function isAdministrativeProfile(profile: unknown) {
  return ["ADMINISTRADOR", "SÓCIO"].includes(String(profile || "").trim().toUpperCase());
}
