import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST() {
  return NextResponse.json({ ok: false, error: "Upload pelo FLOW desabilitado nesta sprint. Cadastre o certificado somente no console Contora." }, { status: 403 });
}
