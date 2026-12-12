"use client";

import { useEffect, useState } from "react";
import { useUser } from "@/firebase";
import type { DirectoryUser } from "@/lib/assignees";

export function useOperationalDirectory() {
  const { user, userLoaded } = useUser();
  const [data, setData] = useState<DirectoryUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (!userLoaded || !user) {
      if (userLoaded) setIsLoading(false);
      return () => { active = false; };
    }
    void user.getIdToken().then((token) => fetch("/api/auth/operational-directory", {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    })).then(async (response) => {
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Diretório indisponível.");
      if (active) setData(payload.users || []);
    }).catch(() => {
      if (active) setData([]);
    }).finally(() => {
      if (active) setIsLoading(false);
    });
    return () => { active = false; };
  }, [user, userLoaded]);

  return { data, isLoading };
}
