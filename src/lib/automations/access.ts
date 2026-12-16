import type { DecodedIdToken } from "firebase-admin/auth"
import { adminAuth, adminDb } from "@/lib/fiscal/firebase-admin"

export class AutomationAccessError extends Error {
  constructor(message: string, public status = 403) {
    super(message)
  }
}

export function isAutomationAdminProfile(profile: { status?: unknown; profile?: unknown; role?: unknown } | null | undefined) {
  const role = String(profile?.profile || profile?.role || "").toUpperCase()
  return String(profile?.status || "").toUpperCase() === "ATIVO" && ['ADMINISTRADOR', 'SÓCIO'].includes(role)
}

export async function requireAutomationAdmin(request: Request) {
  const header = request.headers.get("authorization") || ""
  if (!header.startsWith("Bearer ")) throw new AutomationAccessError("Autenticação obrigatória.", 401)

  let token: DecodedIdToken
  try {
    token = await adminAuth.verifyIdToken(header.slice(7), true)
  } catch {
    throw new AutomationAccessError("Sessão inválida ou expirada.", 401)
  }

  const user = await adminDb.collection("users").doc(token.uid).get()
  const profile = user.data()
  const role = String(profile?.profile || profile?.role || "").toUpperCase()
  if (!user.exists || String(profile?.status || "").toUpperCase() !== "ATIVO") {
    throw new AutomationAccessError("Usuário operacional inativo ou sem vínculo.")
  }
  if (!isAutomationAdminProfile(profile)) {
    throw new AutomationAccessError("Central restrita à administração.")
  }

  return {
    token,
    actor: {
      authUid: token.uid,
      operationalUserId: user.id,
      name: String(profile?.fullName || profile?.name || "Administrador"),
      role,
    },
  }
}
