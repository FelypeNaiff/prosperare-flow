import type { DecodedIdToken } from "firebase-admin/auth";
import { adminAuth, adminDb } from "./firebase-admin";
import { resolveFiscalDataMode } from "./data-mode";

export class FiscalAccessError extends Error {
  constructor(message: string, public status = 403) { super(message); }
}

export async function authenticateFiscalRequest(request: Request) {
  const header = request.headers.get("authorization") || "";
  if (!header.startsWith("Bearer ")) throw new FiscalAccessError("Autenticação obrigatória.", 401);
  let token: DecodedIdToken;
  try { token = await adminAuth.verifyIdToken(header.slice(7), true); }
  catch { throw new FiscalAccessError("Sessão inválida ou expirada.", 401); }
  const snap = await adminDb.collection("users").doc(token.uid).get();
  if (!snap.exists || String(snap.data()?.status || "ATIVO").toUpperCase() !== "ATIVO") {
    throw new FiscalAccessError("Usuário sem perfil ativo.");
  }
  return { token, profile: snap.data()! };
}

export function cleanCnpj(value: unknown) {
  const cnpj = String(value || "").replace(/\D/g, "");
  if (cnpj.length !== 14) throw new FiscalAccessError("CNPJ inválido.", 400);
  return cnpj;
}

export function canAccessCompany(profile: any, cnpj: string) {
  const role = String(profile.role || profile.profile || "").toUpperCase();
  if (role && role !== "CLIENTE") return true;
  const linked = [profile.cnpj, ...(profile.empresasVinculadas || []).map((item: any) => item.cnpj)]
    .map((value) => String(value || "").replace(/\D/g, ""));
  return linked.includes(cnpj);
}

export function canAdministerFiscalIntegration(role: string) {
  return ["ADMINISTRADOR", "SÓCIO", "CONTADOR/GESTOR"].includes(role.toUpperCase());
}

export async function authorizeCompany(request: Request, rawCnpj: unknown, write = false) {
  const actor = await authenticateFiscalRequest(request);
  const cnpj = cleanCnpj(rawCnpj);
  const role = String(actor.profile.role || actor.profile.profile || "").toUpperCase();
  const isStaff = role !== "CLIENTE";
  if (resolveFiscalDataMode() === "official" && !canAdministerFiscalIntegration(role)) {
    throw new FiscalAccessError("A operação fiscal no FLOW oficial está restrita aos administradores autorizados.");
  }
  if (!isStaff && !canAccessCompany(actor.profile, cnpj)) throw new FiscalAccessError("Acesso cruzado entre empresas bloqueado.");
  if (write && !["ADMINISTRADOR", "SÓCIO", "CONTADOR/GESTOR", "CLIENTE"].includes(role)) {
    throw new FiscalAccessError("Perfil sem permissão para operar NFS-e.");
  }
  const clients = await adminDb.collection("clients").where("cnpj", "in", [cnpj, formatCnpj(cnpj)]).limit(2).get();
  if (clients.empty) throw new FiscalAccessError("Empresa não cadastrada no FLOW.", 404);
  const client = clients.docs[0];
  return { ...actor, cnpj, clientId: client.id, client: client.data(), role };
}

function formatCnpj(value: string) {
  return value.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
}
