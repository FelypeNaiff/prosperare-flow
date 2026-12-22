import { NextResponse } from "next/server";
import { authorizeCompany, FiscalAccessError } from "@/lib/fiscal/access";
import { contoraClient, ContoraError } from "@/lib/fiscal/contora-client";
import { normalizeContoraCep, normalizeContoraCnpj } from "@/lib/fiscal/autofill";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status = 200) { return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } }); }

export async function GET(request: Request) {
  try {
    const url = new URL(request.url); const ctx = await authorizeCompany(request, url.searchParams.get("companyCnpj"));
    const kind = url.searchParams.get("kind");
    if (kind === "cnpj") return json({ ok: true, data: { source: "Contora CNPJ", values: normalizeContoraCnpj(await contoraClient.lookupCnpj(ctx.cnpj)) } });
    if (kind === "cep") {
      const cep = String(url.searchParams.get("value") || "").replace(/\D/g, "");
      if (cep.length !== 8) return json({ ok: false, error: "CEP inválido." }, 400);
      return json({ ok: true, data: { source: "Contora CEP", values: normalizeContoraCep(await contoraClient.lookupCep(cep)) } });
    }
    if (kind === "coverage") {
      const cityCode = String(url.searchParams.get("value") || "").replace(/\D/g, "");
      if (cityCode.length !== 7) return json({ ok: false, error: "Código IBGE inválido." }, 400);
      return json({ ok: true, data: { source: "Contora cobertura NFS-e", coverage: await contoraClient.lookupNfseCoverage(cityCode) } });
    }
    return json({ ok: false, error: "Consulta de autopreenchimento inválida." }, 400);
  } catch (error) {
    const status = error instanceof FiscalAccessError || error instanceof ContoraError ? error.status : 422;
    return json({ ok: false, error: error instanceof Error ? error.message : "Consulta indisponível." }, status);
  }
}
