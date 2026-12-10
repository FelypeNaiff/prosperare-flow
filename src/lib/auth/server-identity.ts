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

async function verifyRequestToken(request: Request) {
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
  const directSnapshot = await adminDb.collection("users").doc(token.uid).get();
  if (directSnapshot.exists) {
    candidates.push({ id: directSnapshot.id, data: directSnapshot.data() || {} });
  }

  const linkedSnapshot = await adminDb.collection("users").where("authUid", "==", token.uid).limit(2).get();
  for (const document of linkedSnapshot.docs) {
    candidates.push({ id: document.id, data: document.data() });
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
  const token = await verifyRequestToken(request);
  const profile = await resolveIdentityForToken(token);
  return { token, profile };
}
