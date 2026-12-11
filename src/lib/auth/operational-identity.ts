export type OperationalUserRecord = Record<string, unknown> & {
  id?: string;
  authUid?: string;
  status?: string;
  profile?: string;
  role?: string;
};

export type OperationalUserCandidate = {
  id: string;
  data: OperationalUserRecord;
};

export class OperationalIdentityError extends Error {
  constructor(message: string, public code: "NOT_LINKED" | "INACTIVE" | "CONFLICT") {
    super(message);
  }
}

export function resolveOperationalIdentity(authUid: string, candidates: OperationalUserCandidate[]): OperationalUserRecord & {
  id: string;
  operationalUserId: string;
  authUid: string;
} {
  const uniqueCandidates = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const eligible = [...uniqueCandidates.values()].filter((candidate) => {
    const linkedUid = String(candidate.data.authUid || "").trim();
    return linkedUid === authUid;
  });

  if (eligible.length === 0) {
    throw new OperationalIdentityError("Conta autenticada sem vínculo operacional autorizado.", "NOT_LINKED");
  }
  if (eligible.length > 1) {
    throw new OperationalIdentityError("A conta autenticada possui vínculos operacionais conflitantes.", "CONFLICT");
  }

  const candidate = eligible[0];
  if (String(candidate.data.status || "").trim().toUpperCase() !== "ATIVO") {
    throw new OperationalIdentityError("O vínculo operacional está inativo.", "INACTIVE");
  }
  if (String(candidate.data.accessStatus || "").trim().toUpperCase() === "BLOQUEADO") {
    throw new OperationalIdentityError("O acesso individual está bloqueado.", "INACTIVE");
  }

  return {
    ...candidate.data,
    id: candidate.id,
    operationalUserId: candidate.id,
    authUid,
  };
}

export function sanitizeOperationalIdentity(identity: OperationalUserRecord) {
  const allowedFields = [
    "id", "operationalUserId", "authUid", "fullName", "name", "email", "profile", "role", "status",
    "departmentIds", "accessProfileId", "cnpj", "companyName", "razaoSocial", "empresasVinculadas",
    "allowedCnpjs", "clientIds", "avatarUrl",
  ];
  return Object.fromEntries(allowedFields
    .filter((field) => identity[field] !== undefined)
    .map((field) => [field, identity[field]])) as OperationalUserRecord;
}
