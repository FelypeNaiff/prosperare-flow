import type { DecodedIdToken } from "firebase-admin/auth";
import { adminAuth, adminDb } from "@/lib/fiscal/firebase-admin";
import {
  OperationalIdentityError,
  resolveOperationalIdentity,
  sanitizeOperationalIdentity,
  type OperationalUserCandidate,
} from "./operational-identity";

export class AuthenticatedIdentityError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function verifyFirebaseRequestToken(request: Request) {
  const header = request.headers.get("authorization") || "";
  if (!header.startsWith("Bearer ")) {
    throw new AuthenticatedIdentityError("Autenticação obrigatória.", 401);
  }
  try {
    return await adminAuth.verifyIdToken(header.slice(7), true);
  } catch {
    throw new AuthenticatedIdentityError("Sessão inválida ou expirada.", 401);
  }
}

export async function resolveIdentityForToken(token: DecodedIdToken) {
  const candidates: OperationalUserCandidate[] = [];
  const linkSnapshot = await adminDb.collection("authIdentityLinks").doc(token.uid).get();
  if (linkSnapshot.exists) {
    const operationalUserId = String(linkSnapshot.data()?.operationalUserId || "").trim();
    if (operationalUserId) {
      const linkedUser = await adminDb.collection("users").doc(operationalUserId).get();
      if (linkedUser.exists) {
        candidates.push({ id: linkedUser.id, data: linkedUser.data() || {} });
      }
    }
  }

  try {
    return sanitizeOperationalIdentity(resolveOperationalIdentity(token.uid, candidates));
  } catch (error) {
    if (error instanceof OperationalIdentityError) {
      throw new AuthenticatedIdentityError(error.message, 403);
    }
    throw error;
  }
}

export async function authenticateOperationalRequest(request: Request) {
  const token = await verifyFirebaseRequestToken(request);
  const profile = await resolveIdentityForToken(token);
  return { token, profile };
}

export const OPERATIONAL_SESSION_COOKIE = "prosperare_operational_session";

export async function authenticateOperationalSession(sessionCookie: string | undefined) {
  if (!sessionCookie) throw new AuthenticatedIdentityError("Autenticação obrigatória.", 401);
  try {
    const token = await adminAuth.verifySessionCookie(sessionCookie, true);
    const profile = await resolveIdentityForToken(token);
    return { token, profile };
  } catch (error) {
    if (error instanceof AuthenticatedIdentityError) throw error;
    throw new AuthenticatedIdentityError("Sessão inválida ou expirada.", 401);
  }
}
