export function toOperationalDirectoryEntry(id: string, data: Record<string, unknown>) {
  return {
    id,
    fullName: data.fullName || data.name || "",
    name: data.name || "",
    status: data.status || "",
    profile: data.profile || data.role || "",
    role: data.role || "",
  };
}
