import { NextResponse } from "next/server";
import { authenticateFiscalRequest, FiscalAccessError } from "@/lib/fiscal/access";
import { lookupCep, lookupCnaes, lookupCnpj, lookupMunicipalities, RegistryLookupError } from "@/lib/registry/lookup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "private, no-store");
  return NextResponse.json(body, { ...init, headers });
}

export async function GET(request: Request) {
  try {
    await authenticateFiscalRequest(request);
    const url = new URL(request.url); const type = url.searchParams.get("type"); const value = url.searchParams.get("value") || "";
    if (type === "cnpj") return json({ ok: true, data: await lookupCnpj(value) });
    if (type === "cep") return json({ ok: true, data: await lookupCep(value) });
    if (type === "municipalities") return json({ ok: true, data: await lookupMunicipalities(value) });
    if (type === "cnae") return json({ ok: true, data: await lookupCnaes(value) });
    return json({ ok: false, error: "Tipo de consulta cadastral inválido." }, { status: 400 });
  } catch (error) {
    const status = error instanceof FiscalAccessError ? error.status : error instanceof RegistryLookupError ? error.status : 422;
    const message = error instanceof RegistryLookupError || error instanceof FiscalAccessError ? error.message : "Resposta cadastral inválida ou indisponível.";
    return json({ ok: false, error: message }, { status });
  }
}
