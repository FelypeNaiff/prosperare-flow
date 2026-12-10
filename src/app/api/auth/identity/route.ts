import { AuthenticatedIdentityError, authenticateOperationalRequest } from "@/lib/auth/server-identity";

const privateHeaders = { "Cache-Control": "private, no-store, max-age=0" };

export async function GET(request: Request) {
  try {
    const { profile } = await authenticateOperationalRequest(request);
    return Response.json({ identity: profile }, { headers: privateHeaders });
  } catch (error) {
    if (error instanceof AuthenticatedIdentityError) {
      return Response.json({ error: error.message }, { status: error.status, headers: privateHeaders });
    }
    return Response.json({ error: "Não foi possível validar a identidade operacional." }, { status: 500, headers: privateHeaders });
  }
}
