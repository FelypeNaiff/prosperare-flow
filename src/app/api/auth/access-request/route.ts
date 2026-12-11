import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/fiscal/firebase-admin";
import { AuthenticatedIdentityError, verifyFirebaseRequestToken } from "@/lib/auth/server-identity";
import { normalizeLoginEmail } from "@/lib/auth/team-access";

const headers = { "Cache-Control": "private, no-store, max-age=0" };

export async function POST(request: Request) {
  try {
    const token = await verifyFirebaseRequestToken(request);
    if (!token.email || token.email_verified !== true) {
      return Response.json({ error: "A conta Google precisa possuir Gmail verificado." }, { status: 403, headers });
    }
    const email = normalizeLoginEmail(token.email);
    if (email === "pscsucesso@gmail.com") {
      return Response.json({ error: "A conta corporativa é reservada à contingência administrativa." }, { status: 403, headers });
    }
    const requestRef = adminDb.collection("identityAccessRequests").doc(token.uid);
    await adminDb.runTransaction(async (transaction) => {
      const existing = await transaction.get(requestRef);
      if (existing.exists && !["PENDING", "CANCELLED"].includes(String(existing.data()?.status || ""))) {
        throw new Error("Esta conta já possui uma solicitação finalizada ou bloqueada.");
      }
      transaction.set(requestRef, {
        authUid: token.uid,
        email,
        status: "PENDING",
        requestedAt: existing.data()?.requestedAt || FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    });
    return Response.json({ status: "PENDING" }, { status: 202, headers });
  } catch (error) {
    if (error instanceof AuthenticatedIdentityError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    return Response.json({ error: error instanceof Error ? error.message : "Solicitação inválida." }, { status: 400, headers });
  }
}
