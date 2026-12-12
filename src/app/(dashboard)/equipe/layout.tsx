import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authenticateOperationalSession, OPERATIONAL_SESSION_COOKIE } from "@/lib/auth/server-identity";
import { canAccessTeamManagement } from "@/lib/auth/team-route-access";

export const dynamic = "force-dynamic";

export default async function TeamManagementLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const cookieStore = await cookies();
  try {
    const { profile } = await authenticateOperationalSession(cookieStore.get(OPERATIONAL_SESSION_COOKIE)?.value);
    if (!canAccessTeamManagement(profile)) redirect("/unauthorized");
  } catch {
    redirect("/unauthorized");
  }
  return children;
}
