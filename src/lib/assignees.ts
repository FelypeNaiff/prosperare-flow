export type DirectoryUser = {
  id?: unknown;
  fullName?: unknown;
  name?: unknown;
  email?: unknown;
  status?: unknown;
  profile?: unknown;
  role?: unknown;
};

export type AssigneeOption = {
  id: string;
  name: string;
  label: string;
  historical: boolean;
};

const HISTORICAL_OPERATIONAL_USER_IDS = new Set(["xbm3sap8h"]);
const RESERVED_REFERENCES = new Set(["", "GERAL", "NENHUM", "PADRAO"]);

export function normalizeAssigneeName(value: unknown) {
  return String(value || "").trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR");
}

function userName(user: DirectoryUser) {
  return String(user.fullName || user.name || user.email || "Usuário sem nome").trim();
}

function usersById(users: DirectoryUser[] | null | undefined) {
  const directory = new Map<string, DirectoryUser>();
  for (const user of users || []) {
    const id = String(user.id || "").trim();
    if (id && !directory.has(id)) directory.set(id, user);
  }
  return directory;
}

export function isAssignableUser(user: DirectoryUser) {
  const id = String(user.id || "").trim();
  const status = String(user.status || "ATIVO").trim().toUpperCase();
  const profile = String(user.profile || user.role || "").trim().toUpperCase();
  return Boolean(id && userName(user) && status === "ATIVO" && profile !== "CLIENTE" && !HISTORICAL_OPERATIONAL_USER_IDS.has(id));
}

export function buildAssignmentOptions(users: DirectoryUser[] | null | undefined) {
  const activeUsers = Array.from(usersById(users).values()).filter(isAssignableUser);
  const nameCounts = new Map<string, number>();
  for (const user of activeUsers) {
    const normalized = normalizeAssigneeName(userName(user));
    nameCounts.set(normalized, (nameCounts.get(normalized) || 0) + 1);
  }

  return activeUsers.map((user) => {
    const id = String(user.id).trim();
    const name = userName(user);
    const duplicateName = (nameCounts.get(normalizeAssigneeName(name)) || 0) > 1;
    return { id, name, label: duplicateName ? `${name} — ${id}` : name, historical: false };
  }).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

export function buildAssigneeFilterGroups(users: DirectoryUser[] | null | undefined, references: unknown[]) {
  const directory = usersById(users);
  const active = buildAssignmentOptions(users);
  const historical = new Map<string, AssigneeOption>();

  for (const rawReference of references || []) {
    const reference = String(rawReference || "").trim();
    if (!reference || RESERVED_REFERENCES.has(normalizeAssigneeName(reference))) continue;

    const referencedUser = directory.get(reference);
    if (referencedUser) {
      if (!isAssignableUser(referencedUser)) {
        const name = userName(referencedUser);
        historical.set(reference, { id: reference, name, label: `${name} — histórico`, historical: true });
      }
      continue;
    }

    const normalized = normalizeAssigneeName(reference);
    const id = `legacy:${normalized}`;
    if (!historical.has(id)) historical.set(id, { id, name: reference, label: `${reference} — histórico sem UID`, historical: true });
  }

  return {
    active,
    historical: Array.from(historical.values()).sort((a, b) => a.label.localeCompare(b.label, "pt-BR")),
  };
}

export function matchesAssigneeReference(reference: unknown, optionId: string) {
  const value = String(reference || "").trim();
  return optionId.startsWith("legacy:")
    ? normalizeAssigneeName(value) === optionId.slice("legacy:".length)
    : value === optionId;
}
