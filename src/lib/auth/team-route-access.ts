import { isAdministrativeProfile } from "./team-access";

export function canAccessTeamManagement(profile: Record<string, unknown> | null | undefined) {
  return Boolean(
    profile
    && String(profile.status || "").toUpperCase() === "ATIVO"
    && isAdministrativeProfile(profile.profile),
  );
}
