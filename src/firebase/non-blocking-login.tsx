'use client';

import {
  Auth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut
} from 'firebase/auth';
import { clearOperationalSession, fetchOperationalIdentity } from '@/lib/auth/client-identity';

/** Initiate Google sign-in (non-blocking). */
export async function initiateGoogleSignIn(authInstance: Auth): Promise<void> {
  const provider = new GoogleAuthProvider();
  try {
    const result = await signInWithPopup(authInstance, provider);
    try {
      await fetchOperationalIdentity(result.user);
    } catch {
      await signOut(authInstance);
      throw new Error('Acesso restrito: conta sem vínculo operacional autorizado.');
    }
  } catch (error: any) {
    if (
      error.code === 'auth/popup-closed-by-user' ||
      error.code === 'auth/cancelled-popup-request'
    ) {
      return;
    }
    console.error('Erro de autenticacao Google:', error);
    throw error;
  }
}

/** Logout (non-blocking). */
export function initiateLogout(authInstance: Auth): void {
  void clearOperationalSession();
  signOut(authInstance);
}
