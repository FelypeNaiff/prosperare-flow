import { NextResponse } from "next/server";
import { adminAuth } from "@/lib/fiscal/firebase-admin";
import {
  AuthenticatedIdentityError,
  OPERATIONAL_SESSION_COOKIE,
  authenticateOperationalRequest,
} from "@/lib/auth/server-identity";

const expiresIn = 60 * 60 * 1000;
const privateHeaders = { "Cache-Control": "private, no-store, max-age=0" };

export async function POST(request: Request) {
  try {
    await authenticateOperationalRequest(request);
    const bearer = request.headers.get("authorization")?.slice(7) || "";
    const sessionCookie = await adminAuth.createSessionCookie(bearer, { expiresIn });
    const response = NextResponse.json({ authenticated: true }, { headers: privateHeaders });
    response.cookies.set(OPERATIONAL_SESSION_COOKIE, sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: expiresIn / 1000,
    });
    return response;
  } catch (error) {
    const status = error instanceof AuthenticatedIdentityError ? error.status : 500;
    const message = error instanceof AuthenticatedIdentityError ? error.message : "Não foi possível estabelecer a sessão protegida.";
    return NextResponse.json({ error: message }, { status, headers: privateHeaders });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ authenticated: false }, { headers: privateHeaders });
  response.cookies.set(OPERATIONAL_SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}
