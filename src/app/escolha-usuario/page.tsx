'use client';

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth, useUser } from "@/firebase";
import { initiateLogout } from "@/firebase/non-blocking-login";
import { Loader2, LogOut, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function EscolhaUsuarioPage() {
  const { user, selectedUser, isUserLoading, userLoaded } = useUser();
  const auth = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!userLoaded || isUserLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (selectedUser) {
      const role = String(selectedUser.role || selectedUser.profile || "").toUpperCase();
      router.replace(role === "CLIENTE" ? "/portal/ferias" : "/dashboard");
    }
  }, [isUserLoading, router, selectedUser, user, userLoaded]);

  if (!userLoaded || isUserLoading || selectedUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#2C4156]">
        <Loader2 className="h-8 w-8 animate-spin text-[#2563EB]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#2C4156] p-6">
      <div className="w-full max-w-lg rounded-3xl bg-white p-8 text-center shadow-2xl space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-black uppercase text-[#2C4156]">Vínculo operacional necessário</h1>
          <p className="text-sm text-slate-600">
            A conta Firebase foi autenticada, mas não possui um vínculo individual ativo e autorizado no FLOW.
          </p>
        </div>
        <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
          <ShieldCheck className="h-4 w-4" />
          Nenhuma identidade pode ser escolhida por PIN ou pelo navegador.
        </div>
        <Button className="w-full" variant="outline" onClick={() => initiateLogout(auth)}>
          <LogOut className="mr-2 h-4 w-4" /> Encerrar sessão
        </Button>
      </div>
    </div>
  );
}
