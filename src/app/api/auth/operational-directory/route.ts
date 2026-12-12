import { AuthenticatedIdentityError, authenticateOperationalRequest } from "@/lib/auth/server-identity";
import { adminDb } from "@/lib/fiscal/firebase-admin";
import { toOperationalDirectoryEntry } from "@/lib/auth/operational-directory";

const privateHeaders = { "Cache-Control": "private, no-store, max-age=0" };

export async function GET(request: Request) {
  try {
    await authenticateOperationalRequest(request);
    const snapshot = await adminDb.collection("users").get();
    const users = snapshot.docs
      .map((item) => toOperationalDirectoryEntry(item.id, item.data()))
      .filter((item) => String(item.profile).toUpperCase() !== "CLIENTE");
    return Response.json({ users }, { headers: privateHeaders });
  } catch (error) {
    const status = error instanceof AuthenticatedIdentityError ? error.status : 500;
    const message = error instanceof AuthenticatedIdentityError ? error.message : "Não foi possível carregar o diretório operacional.";
    return Response.json({ error: message }, { status, headers: privateHeaders });
  }
}
