type Identity = { id?: unknown; operationalUserId?: unknown; profile?: unknown; role?: unknown; status?: unknown } | null | undefined;
type ProcessRecord = { responsavelId?: unknown } | null | undefined;

export function isProcessAdministrator(identity: Identity) {
  const profile = String(identity?.profile || identity?.role || "").trim().toUpperCase();
  return String(identity?.status || "").trim().toUpperCase() === "ATIVO"
    && (profile === "ADMINISTRADOR" || profile === "SÓCIO");
}

export function isCollectiveProcess(process: ProcessRecord) {
  const responsible = String(process?.responsavelId || "").trim();
  return !responsible || responsible === "Geral" || responsible === "Nenhum";
}

export function canEditProcess(process: ProcessRecord, identity: Identity) {
  if (isProcessAdministrator(identity)) return true;
  if (String(identity?.status || "").trim().toUpperCase() !== "ATIVO") return false;
  const profile = String(identity?.profile || identity?.role || "").trim().toUpperCase();
  if (profile === "CLIENTE") return false;
  const userId = String(identity?.operationalUserId || identity?.id || "").trim();
  return Boolean(userId && (isCollectiveProcess(process) || String(process?.responsavelId || "").trim() === userId));
}

export function canAssignProcessTo(targetUserId: string, identity: Identity) {
  if (isProcessAdministrator(identity)) return true;
  const userId = String(identity?.operationalUserId || identity?.id || "").trim();
  return targetUserId === "Geral" || targetUserId === "Nenhum" || targetUserId === "" || targetUserId === userId;
}
