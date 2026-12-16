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

export type AssigneeResolution = {
  reference: string;
  canonicalId: string | null;
  name: string;
  safelyMatched: boolean;
};

export type OperationalAssigneeResolution = AssigneeResolution & {
  originalReference: string;
  routedToAdministrator: boolean;
  reason: "active-id" | "unique-legacy-name" | "administrator-fallback" | "unresolved";
};

type AssigneeReferenceInput = unknown | { id?: unknown; name?: unknown };

const HISTORICAL_OPERATIONAL_USER_IDS = new Set(["xbm3sap8h"]);
const RESERVED_REFERENCES = new Set(["", "GERAL", "NENHUM", "PADRAO"]);
const ADMINISTRATOR_NAME = "ADMINISTRADOR GERAL";
const ADMINISTRATOR_LEGACY_NAMES = new Set(["MARRYETH GIZELLE", "THALYSSON LUIZ"]);

export function normalizeAssigneeName(value: unknown) {
  return String(value || "").trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR");
}

function userName(user: DirectoryUser) {
  return String(user.fullName || user.name || user.email || "Usuário sem nome").trim();
}

function legacyIdentityName(user: DirectoryUser) {
  return String(user.fullName || user.name || "").trim();
}

function usersById(users: DirectoryUser[] | null | undefined) {
  const directory = new Map<string, DirectoryUser>();
  for (const user of users || []) {
    const id = String(user.id || "").trim();
    if (id && !directory.has(id)) directory.set(id, user);
  }
  return directory;
}

function allUsers(users: DirectoryUser[] | null | undefined) {
  return Array.from(usersById(users).values());
}

export function isAssignableUser(user: DirectoryUser) {
  const id = String(user.id || "").trim();
  const status = String(user.status || "ATIVO").trim().toUpperCase();
  const profile = String(user.profile || user.role || "").trim().toUpperCase();
  return Boolean(id && userName(user) && status === "ATIVO" && profile !== "CLIENTE" && !HISTORICAL_OPERATIONAL_USER_IDS.has(id));
}

export function buildAssignmentOptions(users: DirectoryUser[] | null | undefined) {
  const activeUsers = allUsers(users).filter(isAssignableUser);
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

export function resolveAssigneeReference(reference: unknown, users: DirectoryUser[] | null | undefined): AssigneeResolution {
  const value = String(reference || "").trim();
  if (!value) return { reference: value, canonicalId: null, name: "", safelyMatched: false };

  const directoryUsers = allUsers(users);
  const exactUser = directoryUsers.find((user) => String(user.id || "").trim() === value);
  if (exactUser) {
    const assignable = isAssignableUser(exactUser);
    return {
      reference: value,
      canonicalId: assignable ? value : null,
      name: userName(exactUser),
      safelyMatched: assignable,
    };
  }

  const normalized = normalizeAssigneeName(value);
  const nameMatches = directoryUsers.filter((user) => {
    const identityName = legacyIdentityName(user);
    return Boolean(identityName && normalizeAssigneeName(identityName) === normalized);
  });
  if (nameMatches.length === 1 && isAssignableUser(nameMatches[0])) {
    return {
      reference: value,
      canonicalId: String(nameMatches[0].id).trim(),
      name: userName(nameMatches[0]),
      safelyMatched: true,
    };
  }

  return { reference: value, canonicalId: null, name: value, safelyMatched: false };
}

function administratorUser(users: DirectoryUser[] | null | undefined) {
  const matches = allUsers(users).filter((user) => (
    isAssignableUser(user)
    && normalizeAssigneeName(legacyIdentityName(user)) === ADMINISTRATOR_NAME
  ));
  return matches.length === 1 ? matches[0] : null;
}

export function resolveOperationalAssignee(
  reference: unknown,
  users: DirectoryUser[] | null | undefined,
  options: { routeEmptyToAdministrator?: boolean; routeUnresolvedToAdministrator?: boolean } = {},
): OperationalAssigneeResolution {
  const originalReference = String(reference || "").trim();
  const normalized = normalizeAssigneeName(originalReference);
  const exactUser = usersById(users).get(originalReference);
  const direct = resolveAssigneeReference(originalReference, users);

  if (exactUser && direct.canonicalId) {
    return {
      ...direct,
      originalReference,
      routedToAdministrator: false,
      reason: "active-id",
    };
  }

  const shouldRouteEmpty = options.routeEmptyToAdministrator
    && (normalized === "" || normalized === "GERAL");
  const shouldRouteLegacy = ADMINISTRATOR_LEGACY_NAMES.has(normalized);
  const shouldRouteUnresolved = options.routeUnresolvedToAdministrator
    && normalized !== "NENHUM"
    && normalized !== "PADRAO";
  const administrator = administratorUser(users);

  if (administrator && (shouldRouteEmpty || shouldRouteLegacy)) {
    const administratorId = String(administrator.id).trim();
    return {
      reference: originalReference,
      originalReference,
      canonicalId: administratorId,
      name: userName(administrator),
      safelyMatched: shouldRouteEmpty || shouldRouteLegacy,
      routedToAdministrator: true,
      reason: "administrator-fallback",
    };
  }

  if (direct.canonicalId) {
    return {
      ...direct,
      originalReference,
      routedToAdministrator: false,
      reason: "unique-legacy-name",
    };
  }

  if (administrator && shouldRouteUnresolved) {
    const administratorId = String(administrator.id).trim();
    return {
      reference: originalReference,
      originalReference,
      canonicalId: administratorId,
      name: userName(administrator),
      safelyMatched: false,
      routedToAdministrator: true,
      reason: "administrator-fallback",
    };
  }

  return {
    ...direct,
    originalReference,
    routedToAdministrator: false,
    reason: "unresolved",
  };
}

export function matchesProcessAssignee(
  process: { responsavelId?: unknown; auxiliarId?: unknown },
  optionId: string,
  users: DirectoryUser[] | null | undefined,
) {
  if (optionId === "todas") return true;
  const responsible = resolveOperationalAssignee(process.responsavelId, users, {
    routeEmptyToAdministrator: true,
    routeUnresolvedToAdministrator: true,
  });
  const assistant = resolveOperationalAssignee(process.auxiliarId, users);
  return responsible.canonicalId === optionId || assistant.canonicalId === optionId;
}

export function resolveAssignableReference(reference: unknown, users: DirectoryUser[] | null | undefined) {
  const value = String(reference || "").trim();
  if (normalizeAssigneeName(value) === "GERAL") return "Geral";
  return resolveAssigneeReference(value, users).canonicalId;
}

export function assigneeSelectionValue(reference: unknown, users: DirectoryUser[] | null | undefined) {
  const value = String(reference || "").trim();
  return resolveAssigneeReference(value, users).canonicalId || value;
}

export function assigneeDisplayName(reference: unknown, users: DirectoryUser[] | null | undefined) {
  const value = String(reference || "").trim();
  if (!value) return "";
  const resolution = resolveAssigneeReference(value, users);
  return resolution.name || value;
}

export function historicalSelectionOption(reference: unknown, users: DirectoryUser[] | null | undefined) {
  const value = String(reference || "").trim();
  if (!value || RESERVED_REFERENCES.has(normalizeAssigneeName(value))) return null;
  const resolution = resolveAssigneeReference(value, users);
  if (resolution.canonicalId) return null;
  return { id: value, name: resolution.name, label: `${resolution.name} — histórico (somente leitura)`, historical: true } satisfies AssigneeOption;
}

function referenceParts(rawReference: AssigneeReferenceInput) {
  if (rawReference && typeof rawReference === "object" && !Array.isArray(rawReference)) {
    const referenceObject = rawReference as { id?: unknown; name?: unknown };
    return {
      reference: String(referenceObject.id || "").trim(),
      displayName: String(referenceObject.name || "").trim(),
    };
  }
  return { reference: String(rawReference || "").trim(), displayName: "" };
}

export function buildAssigneeFilterGroups(users: DirectoryUser[] | null | undefined, references: AssigneeReferenceInput[]) {
  const directory = usersById(users);
  const active = buildAssignmentOptions(users);
  const historical = new Map<string, AssigneeOption>();

  for (const rawReference of references || []) {
    const { reference, displayName } = referenceParts(rawReference);
    if (!reference || RESERVED_REFERENCES.has(normalizeAssigneeName(reference))) continue;

    const resolution = resolveAssigneeReference(reference, users);
    if (resolution.canonicalId) continue;

    const referencedUser = directory.get(reference);
    if (referencedUser) {
      if (!isAssignableUser(referencedUser)) {
        const name = userName(referencedUser);
        historical.set(reference, { id: reference, name, label: `${name} — histórico (${reference.slice(0, 8)})`, historical: true });
      }
      continue;
    }

    const normalized = normalizeAssigneeName(reference);
    const id = `legacy:${normalized}`;
    const name = displayName || reference;
    const label = displayName
      ? `${displayName} — histórico (${reference.slice(0, 8)})`
      : `${reference} — histórico sem UID`;
    if (!historical.has(id)) historical.set(id, { id, name, label, historical: true });
  }

  return {
    active,
    historical: Array.from(historical.values()).sort((a, b) => a.label.localeCompare(b.label, "pt-BR")),
  };
}

export function matchesAssigneeReference(reference: unknown, optionId: string, users?: DirectoryUser[] | null) {
  const value = String(reference || "").trim();
  if (optionId.startsWith("legacy:")) return normalizeAssigneeName(value) === optionId.slice("legacy:".length);
  if (value === optionId) return true;
  return users ? resolveAssigneeReference(value, users).canonicalId === optionId : false;
}
