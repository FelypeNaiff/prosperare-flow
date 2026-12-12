import type { User } from "firebase/auth";

export async function fetchOperationalIdentity(user: User) {
  const token = await user.getIdToken();
  const response = await fetch("/api/auth/identity", {
    method: "GET",
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}` },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || "Conta sem vínculo operacional autorizado.");
  }
  const sessionResponse = await fetch("/api/auth/session", {
    method: "POST",
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!sessionResponse.ok) throw new Error("Não foi possível estabelecer a sessão protegida.");
  return payload.identity;
}

export async function clearOperationalSession() {
  await fetch("/api/auth/session", { method: "DELETE", cache: "no-store" }).catch(() => undefined);
}

export async function requestIndividualAccess(user: User) {
  const token = await user.getIdToken();
  const response = await fetch("/api/auth/access-request", {
    method: "POST",
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}` },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Não foi possível solicitar a ativação.");
  return payload;
}
