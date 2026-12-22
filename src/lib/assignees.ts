export type DirectoryUser = {
  id?: unknown;
  fullName?: unknown;
  name?: unknown;
  email?: unknown;
  status?: unknown;
  profile?: unknown;
  role?: unknown;
};

type ProcessAccessRecord = {
  responsavelId?: unknown;
  auxiliarId?: unknown;
};

export type AssigneeOption = {
  id: string;
  name: string;
  label: string;
  active: boolean;
  legacy: boolean;
};

const RESERVED_REFERENCES = new Set(["", "GERAL", "NENHUM", "PADRAO"]);

export function normalizeAssigneeName(value: unknown) {
  return String(value || "").trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR");
}

export function isAssignableUser(user: DirectoryUser) {
  const id = String(user?.id || "").trim();
  const name = String(user?.fullName || user?.name || user?.email || "").trim();
  const status = String(user?.status || "ATIVO").toUpperCase();
  const profile = String(user?.profile || user?.role || "").toUpperCase();
  return Boolean(id && name && status === "ATIVO" && profile !== "CLIENTE");
}

function directoryUsers(users: DirectoryUser[] | null | undefined) {
  const byId = new Map<string, DirectoryUser>();
  for (const user of users || []) {
    const id = String(user?.id || "").trim();
    if (id && !byId.has(id)) byId.set(id, user);
  }
  return byId;
}

function userName(user: DirectoryUser) {
  return String(user.fullName || user.name || user.email || "Usuário sem nome").trim();
}

function userOption(user: DirectoryUser, duplicateNames: Map<string, number>): AssigneeOption {
  const id = String(user.id);
  const name = userName(user);
  const duplicate = (duplicateNames.get(normalizeAssigneeName(name)) || 0) > 1;
  const suffix = String(user.email || id).trim();
  return { id, name, label: duplicate ? `${name} — ${suffix}` : name, active: isAssignableUser(user), legacy: false };
}

export function buildAssignmentOptions(users: DirectoryUser[] | null | undefined) {
  const active = Array.from(directoryUsers(users).values()).filter(isAssignableUser);
  const names = new Map<string, number>();
  active.forEach((user) => names.set(normalizeAssigneeName(userName(user)), (names.get(normalizeAssigneeName(userName(user))) || 0) + 1));
  return active.map((user) => userOption(user, names)).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

export function buildAssigneeFilterOptions(users: DirectoryUser[] | null | undefined, historicalReferences: unknown[]) {
  const byId = directoryUsers(users);
  const referenced = new Set((historicalReferences || []).map((value) => String(value || "").trim()).filter(Boolean));
  const visibleUsers = Array.from(byId.values()).filter((user) => isAssignableUser(user) || referenced.has(String(user.id)));
  const names = new Map<string, number>();
  visibleUsers.forEach((user) => names.set(normalizeAssigneeName(userName(user)), (names.get(normalizeAssigneeName(userName(user))) || 0) + 1));
  const options = visibleUsers.map((user) => {
    const option = userOption(user, names);
    return option.active ? option : { ...option, label: `${option.label} — inativo` };
  });
  const legacyNames = new Map<string, string>();
  for (const reference of referenced) {
    if (byId.has(reference) || RESERVED_REFERENCES.has(normalizeAssigneeName(reference))) continue;
    const normalized = normalizeAssigneeName(reference);
    if (normalized && !legacyNames.has(normalized)) legacyNames.set(normalized, reference.trim());
  }
  for (const [normalized, original] of legacyNames) {
    options.push({ id: `legacy:${normalized}`, name: original, label: `${original} — histórico sem UID`, active: false, legacy: true });
  }
  return options.sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

export function matchesAssigneeReference(reference: unknown, optionId: string) {
  const value = String(reference || "").trim();
  return optionId.startsWith("legacy:")
    ? normalizeAssigneeName(value) === optionId.slice("legacy:".length)
    : value === optionId;
}

export function resolveAssigneeName(reference: unknown, users: DirectoryUser[] | null | undefined) {
  const value = String(reference || "").trim();
  return userName(directoryUsers(users).get(value) || { fullName: value || "Não atribuído" });
}

export function canUserAccessProcess(process: ProcessAccessRecord, user: DirectoryUser | null | undefined) {
  if (!user) return false;

  const profile = String(user.profile || user.role || "").trim().toUpperCase();
  if (profile === "ADMINISTRADOR" || profile === "SÓCIO") return true;
  if (!isAssignableUser(user)) return false;

  const userId = String(user.id || "").trim();
  return process.responsavelId === "Geral"
    || String(process.responsavelId || "").trim() === userId
    || String(process.auxiliarId || "").trim() === userId;
}
