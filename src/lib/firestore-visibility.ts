import { collection, or, orderBy, query, where, type DocumentData, type Firestore, type Query } from "firebase/firestore";

type AuthProfile = {
  operationalUserId?: string;
  uid?: string;
  id?: string;
  profile?: string;
  role?: string;
  status?: string;
} | null | undefined;

function identity(profile: AuthProfile) {
  const uid = String(profile?.operationalUserId || profile?.id || "").trim();
  const role = String(profile?.profile || profile?.role || "").trim().toUpperCase();
  const active = String(profile?.status || "").trim().toUpperCase() === "ATIVO";
  return { uid, role, active, administrator: role === "ADMINISTRADOR" || role === "SÓCIO" };
}

export function visibleProcessesQuery(firestore: Firestore, profile: AuthProfile, ordered = false, constraints: any[] = []): Query<DocumentData> | null {
  const current = identity(profile);
  if (!current.active || !current.uid || current.role === "CLIENTE") return null;
  if (current.administrator) {
    return query(collection(firestore, "processes"), ...constraints, ...(ordered ? [orderBy("prazo", "asc")] : [])) as Query<DocumentData>;
  }
  return query(collection(firestore, "processes"), ...constraints, or(
    where("responsavelId", "==", current.uid),
    where("auxiliarId", "==", current.uid),
    where("responsavelId", "==", "Geral"),
  ) as any) as Query<DocumentData>;
}

export function visibleTasksQuery(firestore: Firestore, profile: AuthProfile, constraints: any[] = []): Query<DocumentData> | null {
  const current = identity(profile);
  if (!current.active || !current.uid || current.role === "CLIENTE") return null;
  if (current.administrator) return query(collection(firestore, "tasks"), ...constraints) as Query<DocumentData>;
  return query(collection(firestore, "tasks"), ...constraints, or(
    where("restrita", "==", false),
    where("criadorId", "==", current.uid),
    where("responsibleId", "==", current.uid),
  ) as any) as Query<DocumentData>;
}
